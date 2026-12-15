import { Hono } from 'hono';
import {
  CorrectionRequestInputSchema,
  StudentSubmissionPayloadSchema,
  validateSubmissionForSubmit,
} from '../../../src/shared/validation';
import type { SubmissionStatus } from '../../../src/shared/types';
import { requireAuth, requireRole } from '../_lib/auth';
import { execute, newId, nowIso, queryAll, queryOne, stmt } from '../_lib/db';
import { createNotification, getActiveSession, getSubmissionViewById, logActivity } from '../_lib/helpers';
import type { AppEnv, D1PreparedStatement } from '../_lib/types';

export const submissionsRouter = new Hono<AppEnv>();

function generateReceiptNumber(admissionNumber: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const cleanAdm = admissionNumber.replace(/[^A-Za-z0-9]/g, '').slice(-6) || '0000';
  return `BB-${new Date().getFullYear()}-${cleanAdm}-${rand}`;
}

submissionsRouter.post('/', requireAuth, requireRole('admin', 'teacher'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = StudentSubmissionPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message || 'Validation failed.',
        issues: parsed.error.issues,
      },
      400
    );
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const data = parsed.data;
  const sessionId = data.sessionId || (await getActiveSession(db, user.schoolId)).id;

  if (data.clientSubmissionId) {
    const existingByClient = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM submissions WHERE client_submission_id = ? AND school_id = ? LIMIT 1`,
      data.clientSubmissionId,
      user.schoolId
    );
    if (existingByClient) {
      const view = await getSubmissionViewById(db, existingByClient.id);
      return c.json({ success: true, duplicatePrevented: true, submission: view });
    }
  }

  let targetSectionId = data.sectionId || null;
  if (user.role === 'teacher') {
    if (!targetSectionId && user.assignedSections.length > 0) {
      targetSectionId = user.assignedSections[0].sectionId;
    }
    const isAssigned = user.assignedSections.some((s) => s.sectionId === targetSectionId);
    if (!targetSectionId || !isAssigned) {
      return c.json({ error: 'You are not assigned to this class/section.' }, 403);
    }
  }

  if (data.action === 'submit' || data.action === 'resubmit') {
    const settingsRow = await queryOne<{ required_fields: string }>(
      db,
      `SELECT required_fields FROM school_settings WHERE school_id = ? LIMIT 1`,
      user.schoolId
    );
    const requiredFields: string[] = settingsRow
      ? JSON.parse(settingsRow.required_fields)
      : ['studentName', 'admissionNumber', 'dateOfBirth', 'fatherMobile', 'studentPhoto'];

    let hasStudentPhoto = false;
    if (data.studentId) {
      const photoRow = await queryOne<{ id: string }>(
        db,
        `SELECT id FROM student_photos WHERE student_id = ? AND session_id = ? AND role = 'student' LIMIT 1`,
        data.studentId,
        sessionId
      );
      hasStudentPhoto = Boolean(photoRow);
    }

    const submitErrors = validateSubmissionForSubmit(data, requiredFields, hasStudentPhoto);
    if (submitErrors.length > 0) {
      return c.json({ error: submitErrors[0], errors: submitErrors }, 422);
    }
  }

  const now = nowIso();

  try {
    const studentRow = data.studentId
      ? await queryOne<{ id: string }>(
          db,
          `SELECT id FROM students WHERE id = ? AND school_id = ? LIMIT 1`,
          data.studentId,
          user.schoolId
        )
      : await queryOne<{ id: string }>(
          db,
          `SELECT id FROM students WHERE admission_number = ? AND school_id = ? LIMIT 1`,
          data.admissionNumber,
          user.schoolId
        );

    const studentId = studentRow?.id || newId();
    const stmts: D1PreparedStatement[] = [];

    if (studentRow) {
      stmts.push(
        stmt(
          db,
          `UPDATE students SET admission_number = ?, full_name = ?, date_of_birth = ?, blood_group = ?, updated_at = ? WHERE id = ?`,
          data.admissionNumber,
          data.studentName,
          data.dateOfBirth,
          data.bloodGroup,
          now,
          studentId
        )
      );
    } else {
      stmts.push(
        stmt(
          db,
          `INSERT INTO students (id, school_id, admission_number, full_name, date_of_birth, blood_group, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          studentId,
          user.schoolId,
          data.admissionNumber,
          data.studentName,
          data.dateOfBirth,
          data.bloodGroup,
          now,
          now
        )
      );
    }

    const guardianInputs: Array<{
      relation: 'father' | 'mother' | 'guardian' | 'emergency';
      fullName: string;
      mobile: string;
      relLabel: string;
    }> = [
      { relation: 'father', fullName: data.fatherName, mobile: data.fatherMobile, relLabel: '' },
      { relation: 'mother', fullName: data.motherName, mobile: data.motherMobile, relLabel: '' },
      { relation: 'guardian', fullName: data.guardianName, mobile: data.guardianMobile, relLabel: data.guardianRelationship },
      { relation: 'emergency', fullName: 'Emergency Contact', mobile: data.emergencyContact, relLabel: '' },
    ];

    for (const g of guardianInputs) {
      if (!g.fullName && !g.mobile) continue;
      stmts.push(
        stmt(
          db,
          `INSERT INTO guardians (id, student_id, relation, full_name, mobile, relationship_label, is_primary, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(student_id, relation) DO UPDATE SET
             full_name = excluded.full_name,
             mobile = excluded.mobile,
             relationship_label = excluded.relationship_label,
             updated_at = excluded.updated_at`,
          newId(),
          studentId,
          g.relation,
          g.fullName,
          g.mobile,
          g.relLabel,
          g.relation === 'father' ? 1 : 0,
          now,
          now
        )
      );
    }

    const enrRow = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM student_enrollments WHERE student_id = ? AND session_id = ? LIMIT 1`,
      studentId,
      sessionId
    );
    const enrollmentId = enrRow?.id || newId();

    if (enrRow) {
      stmts.push(
        stmt(
          db,
          `UPDATE student_enrollments
           SET section_id = COALESCE(?, section_id), roll_number = ?, mode_of_transport = ?,
               address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ?, updated_at = ?
           WHERE id = ?`,
          targetSectionId,
          data.rollNumber,
          data.modeOfTransport,
          data.addressLine1,
          data.addressLine2,
          data.city,
          data.state,
          data.pincode,
          now,
          enrollmentId
        )
      );
    } else {
      stmts.push(
        stmt(
          db,
          `INSERT INTO student_enrollments
           (id, school_id, student_id, session_id, section_id, roll_number, mode_of_transport,
            address_line1, address_line2, city, state, pincode, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          enrollmentId,
          user.schoolId,
          studentId,
          sessionId,
          targetSectionId,
          data.rollNumber,
          data.modeOfTransport,
          data.addressLine1,
          data.addressLine2,
          data.city,
          data.state,
          data.pincode,
          now,
          now
        )
      );
    }

    const existingSub = await queryOne<{ id: string; status: SubmissionStatus; receipt_number: string | null }>(
      db,
      `SELECT id, status, receipt_number FROM submissions WHERE enrollment_id = ? LIMIT 1`,
      enrollmentId
    );

    const prevStatus = existingSub?.status || null;
    let nextStatus: SubmissionStatus = existingSub?.status || 'draft';
    let needsReapproval = 0;

    if (data.action === 'save_draft') {
      if (!existingSub || existingSub.status === 'draft') {
        nextStatus = 'draft';
      }
    } else if (data.action === 'submit') {
      nextStatus = prevStatus === 'correction_required' ? 'resubmitted' : 'submitted';
    } else if (data.action === 'resubmit') {
      nextStatus = 'resubmitted';
    } else if (data.action === 'admin_save') {
      if (prevStatus && ['approved', 'ready_to_print', 'printed', 'delivered'].includes(prevStatus)) {
        nextStatus = 'under_review';
        needsReapproval = 1;
      }
    }

    const receiptNumber =
      existingSub?.receipt_number || (nextStatus !== 'draft' ? generateReceiptNumber(data.admissionNumber) : null);

    let resultingSubId = data.id || '';
    if (existingSub) {
      resultingSubId = existingSub.id;
      stmts.push(
        stmt(
          db,
          `UPDATE submissions
           SET section_id = COALESCE(?, section_id),
               submitted_by = COALESCE(submitted_by, ?),
               client_submission_id = COALESCE(?, client_submission_id),
               receipt_number = COALESCE(receipt_number, ?),
               status = ?,
               needs_reapproval = ?,
               submitted_at = COALESCE(submitted_at, ?),
               updated_at = ?
           WHERE id = ?`,
          targetSectionId,
          user.id,
          data.clientSubmissionId || null,
          receiptNumber,
          nextStatus,
          needsReapproval,
          nextStatus !== 'draft' ? now : null,
          now,
          resultingSubId
        )
      );
    } else {
      resultingSubId = newId();
      stmts.push(
        stmt(
          db,
          `INSERT INTO submissions
           (id, school_id, student_id, enrollment_id, session_id, section_id, submitted_by,
            client_submission_id, receipt_number, status, needs_reapproval, submitted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          resultingSubId,
          user.schoolId,
          studentId,
          enrollmentId,
          sessionId,
          targetSectionId,
          user.id,
          data.clientSubmissionId || null,
          receiptNumber,
          nextStatus,
          needsReapproval,
          nextStatus !== 'draft' ? now : null,
          now,
          now
        )
      );
    }

    if (nextStatus === 'resubmitted') {
      stmts.push(
        stmt(
          db,
          `UPDATE correction_requests SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE submission_id = ? AND status = 'open'`,
          user.id,
          now,
          resultingSubId
        )
      );
    }

    stmts.push(
      stmt(
        db,
        `INSERT INTO submission_revisions (id, submission_id, changed_by, previous_status, new_status, snapshot, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(),
        resultingSubId,
        user.id,
        prevStatus,
        nextStatus,
        JSON.stringify({ action: data.action, admissionNumber: data.admissionNumber }),
        data.action,
        now
      )
    );

    if (nextStatus === 'submitted' || nextStatus === 'resubmitted') {
      stmts.push(
        stmt(
          db,
          `INSERT INTO notifications (id, school_id, recipient_profile_id, recipient_role, title, message, category, link_path, is_read, created_at)
           VALUES (?, ?, NULL, 'admin', ?, ?, 'info', ?, 0, ?)`,
          newId(),
          user.schoolId,
          nextStatus === 'resubmitted' ? 'Correction Resubmitted' : 'New Student Submission',
          `Submission ${receiptNumber} (${data.admissionNumber}) is ready for review.`,
          `/submissions/${resultingSubId}`,
          now
        )
      );
    }

    await db.batch(stmts);

    const view = await getSubmissionViewById(db, resultingSubId);
    await logActivity(db, {
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      action: `submission_${data.action}`,
      entityType: 'submission',
      entityId: resultingSubId,
    });

    return c.json({ success: true, submission: view });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to save submission: ${msg}` }, 500);
  }
});

submissionsRouter.get('/:id', requireAuth, async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const view = await getSubmissionViewById(db, String(c.req.param('id')));
  if (!view) {
    return c.json({ error: 'Submission not found.' }, 404);
  }

  if (user.role === 'teacher') {
    const allowed = user.assignedSections.some((s) => s.sectionId === view.sectionId);
    if (!allowed) {
      return c.json({ error: 'You do not have access to this student.' }, 403);
    }
  } else if (user.role === 'printer') {
    if (!['approved', 'ready_to_print', 'printed', 'delivered'].includes(view.status)) {
      return c.json({ error: 'Printing operators can only view approved records.' }, 403);
    }
  }

  const revisions = await queryAll<Record<string, unknown>>(
    db,
    `SELECT sr.id, sr.previous_status AS previousStatus, sr.new_status AS newStatus,
            sr.note, sr.created_at AS createdAt, COALESCE(p.full_name, 'System') AS changedByName
     FROM submission_revisions sr
     LEFT JOIN profiles p ON p.id = sr.changed_by
     WHERE sr.submission_id = ?
     ORDER BY sr.created_at DESC`,
    view.id
  );

  return c.json({ submission: view, revisions });
});

submissionsRouter.post('/:id/approve', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const subId = String(c.req.param('id'));
  const sub = await queryOne<{
    id: string;
    school_id: string;
    status: string;
    section_id: string | null;
    submitted_by: string | null;
  }>(
    db,
    `SELECT id, school_id, status, section_id, submitted_by FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`,
    subId,
    user.schoolId
  );

  if (!sub) {
    return c.json({ error: 'Submission not found.' }, 404);
  }

  const now = nowIso();
  const stmts: D1PreparedStatement[] = [
    stmt(
      db,
      `UPDATE submissions
       SET status = 'approved', needs_reapproval = 0, reviewed_by = ?, reviewed_at = ?, approved_by = ?, approved_at = ?, updated_at = ?
       WHERE id = ?`,
      user.id,
      now,
      user.id,
      now,
      now,
      subId
    ),
    stmt(
      db,
      `UPDATE correction_requests SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE submission_id = ? AND status = 'open'`,
      user.id,
      now,
      subId
    ),
    stmt(
      db,
      `INSERT INTO submission_revisions (id, submission_id, changed_by, previous_status, new_status, snapshot, note, created_at)
       VALUES (?, ?, ?, ?, 'approved', '{}', 'Approved by administrator', ?)`,
      newId(),
      subId,
      user.id,
      sub.status,
      now
    ),
  ];

  if (sub.submitted_by) {
    stmts.push(
      stmt(
        db,
        `INSERT INTO notifications (id, school_id, recipient_profile_id, recipient_role, title, message, category, link_path, is_read, created_at)
         VALUES (?, ?, ?, 'teacher', 'Submission Approved', 'A student ID card submission has been approved for printing.', 'success', '', 0, ?)`,
        newId(),
        user.schoolId,
        sub.submitted_by,
        now
      )
    );
  }

  await db.batch(stmts);
  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'submission_approved',
    entityType: 'submission',
    entityId: subId,
  });

  return c.json({ success: true, submission: await getSubmissionViewById(db, subId) });
});

submissionsRouter.post('/:id/request-correction', requireAuth, requireRole('admin'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = CorrectionRequestInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid correction request.' }, 400);
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const subId = String(c.req.param('id'));
  const sub = await queryOne<{ id: string; school_id: string; status: string; section_id: string | null }>(
    db,
    `SELECT id, school_id, status, section_id FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`,
    subId,
    user.schoolId
  );

  if (!sub) {
    return c.json({ error: 'Submission not found.' }, 404);
  }

  const now = nowIso();
  const stmts: D1PreparedStatement[] = [
    stmt(
      db,
      `UPDATE submissions SET status = 'correction_required', reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`,
      user.id,
      now,
      now,
      subId
    ),
    ...parsed.data.items.map((item) =>
      stmt(
        db,
        `INSERT INTO correction_requests (id, submission_id, requested_by, field_key, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?)`,
        newId(),
        subId,
        user.id,
        item.fieldKey,
        item.reason,
        now
      )
    ),
    stmt(
      db,
      `INSERT INTO submission_revisions (id, submission_id, changed_by, previous_status, new_status, snapshot, note, created_at)
       VALUES (?, ?, ?, ?, 'correction_required', ?, 'Correction requested', ?)`,
      newId(),
      subId,
      user.id,
      sub.status,
      JSON.stringify(parsed.data.items),
      now
    ),
  ];

  if (sub.section_id) {
    const teachers = await queryAll<{ teacher_id: string }>(
      db,
      `SELECT teacher_id FROM teacher_assignments WHERE section_id = ?`,
      sub.section_id
    );
    for (const t of teachers) {
      stmts.push(
        stmt(
          db,
          `INSERT INTO notifications (id, school_id, recipient_profile_id, recipient_role, title, message, category, link_path, is_read, created_at)
           VALUES (?, ?, ?, 'teacher', 'Correction Requested', ?, 'warning', '', 0, ?)`,
          newId(),
          user.schoolId,
          t.teacher_id,
          `${parsed.data.items.length} field(s) flagged for correction: ${parsed.data.items[0].reason}`,
          now
        )
      );
    }
  }

  await db.batch(stmts);

  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'correction_requested',
    entityType: 'submission',
    entityId: subId,
    metadata: { count: parsed.data.items.length },
  });

  return c.json({ success: true, submission: await getSubmissionViewById(db, subId) });
});

submissionsRouter.delete('/:id', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const subId = String(c.req.param('id'));
  const sub = await queryOne<{ id: string }>(
    db,
    `SELECT id FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`,
    subId,
    user.schoolId
  );

  if (!sub) {
    return c.json({ error: 'Submission not found.' }, 404);
  }

  await execute(db, `DELETE FROM submissions WHERE id = ?`, subId);
  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'submission_deleted',
    entityType: 'submission',
    entityId: subId,
  });
  return c.json({ success: true });
});
