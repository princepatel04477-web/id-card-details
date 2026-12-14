import { Router } from 'express';
import { db, newId, nowIso, withTransaction } from '../db';
import { AuthenticatedRequest, requireAuth, requireRole } from '../auth';
import {
  createNotification,
  getActiveSession,
  getSubmissionViewById,
  logActivity,
} from '../helpers';
import {
  CorrectionRequestInputSchema,
  StudentSubmissionPayloadSchema,
  validateSubmissionForSubmit,
} from '../../src/shared/validation';
import type { SubmissionStatus } from '../../src/shared/types';

export const submissionsRouter = Router();

function generateReceiptNumber(admissionNumber: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const cleanAdm = admissionNumber.replace(/[^A-Za-z0-9]/g, '').slice(-6) || '0000';
  return `BB-${new Date().getFullYear()}-${cleanAdm}-${rand}`;
}

submissionsRouter.post('/', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const parsed = StudentSubmissionPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Validation failed.',
      issues: parsed.error.issues,
    });
    return;
  }

  const user = req.authUser!;
  const data = parsed.data;
  const sessionId = data.sessionId || getActiveSession(user.schoolId).id;

  // Idempotency check: if clientSubmissionId was already processed, return the existing record cleanly!
  if (data.clientSubmissionId) {
    const existingByClient = db
      .prepare(`SELECT id FROM submissions WHERE client_submission_id = ? AND school_id = ? LIMIT 1`)
      .get(data.clientSubmissionId, user.schoolId) as { id: string } | undefined;
    if (existingByClient) {
      const view = getSubmissionViewById(existingByClient.id);
      res.json({ success: true, duplicatePrevented: true, submission: view });
      return;
    }
  }

  // Determine section access for teachers
  let targetSectionId = data.sectionId || null;
  if (user.role === 'teacher') {
    if (!targetSectionId && user.assignedSections.length > 0) {
      targetSectionId = user.assignedSections[0].sectionId;
    }
    const isAssigned = user.assignedSections.some((s) => s.sectionId === targetSectionId);
    if (!targetSectionId || !isAssigned) {
      res.status(403).json({ error: 'You are not assigned to this class/section.' });
      return;
    }
  }

  // Server-side required fields check on submit/resubmit
  if (data.action === 'submit' || data.action === 'resubmit') {
    const settingsRow = db
      .prepare(`SELECT required_fields FROM school_settings WHERE school_id = ? LIMIT 1`)
      .get(user.schoolId) as { required_fields: string } | undefined;
    const requiredFields: string[] = settingsRow
      ? JSON.parse(settingsRow.required_fields)
      : ['studentName', 'admissionNumber', 'dateOfBirth', 'fatherMobile', 'studentPhoto'];

    let hasStudentPhoto = false;
    if (data.studentId) {
      const photoRow = db
        .prepare(`SELECT id FROM student_photos WHERE student_id = ? AND session_id = ? AND role = 'student' LIMIT 1`)
        .get(data.studentId, sessionId);
      hasStudentPhoto = Boolean(photoRow);
    }

    const submitErrors = validateSubmissionForSubmit(data, requiredFields, hasStudentPhoto);
    if (submitErrors.length > 0) {
      res.status(422).json({ error: submitErrors[0], errors: submitErrors });
      return;
    }
  }

  const now = nowIso();
  let resultingSubId = data.id || '';

  try {
    withTransaction(() => {
      // Find existing student by id or admission_number
      let studentRow = data.studentId
        ? (db.prepare(`SELECT id FROM students WHERE id = ? AND school_id = ? LIMIT 1`).get(data.studentId, user.schoolId) as { id: string } | undefined)
        : (db.prepare(`SELECT id FROM students WHERE admission_number = ? AND school_id = ? LIMIT 1`).get(data.admissionNumber, user.schoolId) as { id: string } | undefined);

      const studentId = studentRow?.id || newId();
      if (studentRow) {
        db.prepare(
          `UPDATE students SET admission_number = ?, full_name = ?, date_of_birth = ?, blood_group = ?, updated_at = ? WHERE id = ?`
        ).run(data.admissionNumber, data.studentName, data.dateOfBirth, data.bloodGroup, now, studentId);
      } else {
        db.prepare(
          `INSERT INTO students (id, school_id, admission_number, full_name, date_of_birth, blood_group, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(studentId, user.schoolId, data.admissionNumber, data.studentName, data.dateOfBirth, data.bloodGroup, now, now);
      }

      // Upsert Guardians
      const upsertGuardian = (relation: 'father' | 'mother' | 'guardian' | 'emergency', fullName: string, mobile: string, relLabel = '') => {
        if (!fullName && !mobile) return;
        const existingG = db
          .prepare(`SELECT id FROM guardians WHERE student_id = ? AND relation = ? LIMIT 1`)
          .get(studentId, relation) as { id: string } | undefined;
        if (existingG) {
          db.prepare(
            `UPDATE guardians SET full_name = ?, mobile = ?, relationship_label = ?, updated_at = ? WHERE id = ?`
          ).run(fullName, mobile, relLabel, now, existingG.id);
        } else {
          db.prepare(
            `INSERT INTO guardians (id, student_id, relation, full_name, mobile, relationship_label, is_primary, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), studentId, relation, fullName, mobile, relLabel, relation === 'father' ? 1 : 0, now, now);
        }
      };

      upsertGuardian('father', data.fatherName, data.fatherMobile);
      upsertGuardian('mother', data.motherName, data.motherMobile);
      upsertGuardian('guardian', data.guardianName, data.guardianMobile, data.guardianRelationship);
      upsertGuardian('emergency', 'Emergency Contact', data.emergencyContact);

      // Upsert Enrollment
      const enrRow = db
        .prepare(`SELECT id FROM student_enrollments WHERE student_id = ? AND session_id = ? LIMIT 1`)
        .get(studentId, sessionId) as { id: string } | undefined;
      const enrollmentId = enrRow?.id || newId();

      if (enrRow) {
        db.prepare(
          `UPDATE student_enrollments
           SET section_id = COALESCE(?, section_id), roll_number = ?, mode_of_transport = ?,
               address_line1 = ?, address_line2 = ?, city = ?, state = ?, pincode = ?, updated_at = ?
           WHERE id = ?`
        ).run(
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
        );
      } else {
        db.prepare(
          `INSERT INTO student_enrollments
           (id, school_id, student_id, session_id, section_id, roll_number, mode_of_transport,
            address_line1, address_line2, city, state, pincode, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        ).run(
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
        );
      }

      // Upsert Submission
      const existingSub = db
        .prepare(`SELECT id, status, receipt_number FROM submissions WHERE enrollment_id = ? LIMIT 1`)
        .get(enrollmentId) as { id: string; status: SubmissionStatus; receipt_number: string | null } | undefined;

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
        // If approved record is modified, require re-approval before printing!
        if (prevStatus && ['approved', 'ready_to_print', 'printed', 'delivered'].includes(prevStatus)) {
          nextStatus = 'under_review';
          needsReapproval = 1;
        }
      }

      const receiptNumber =
        existingSub?.receipt_number ||
        (nextStatus !== 'draft' ? generateReceiptNumber(data.admissionNumber) : null);

      if (existingSub) {
        resultingSubId = existingSub.id;
        db.prepare(
          `UPDATE submissions
           SET section_id = COALESCE(?, section_id),
               submitted_by = COALESCE(submitted_by, ?),
               client_submission_id = COALESCE(?, client_submission_id),
               receipt_number = COALESCE(receipt_number, ?),
               status = ?,
               needs_reapproval = ?,
               submitted_at = COALESCE(submitted_at, ?),
               updated_at = ?
           WHERE id = ?`
        ).run(
          targetSectionId,
          user.id,
          data.clientSubmissionId || null,
          receiptNumber,
          nextStatus,
          needsReapproval,
          nextStatus !== 'draft' ? now : null,
          now,
          resultingSubId
        );
      } else {
        resultingSubId = newId();
        db.prepare(
          `INSERT INTO submissions
           (id, school_id, student_id, enrollment_id, session_id, section_id, submitted_by,
            client_submission_id, receipt_number, status, needs_reapproval, submitted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
        );
      }

      // Resolve open corrections if teacher resubmitted
      if (nextStatus === 'resubmitted') {
        db.prepare(
          `UPDATE correction_requests SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE submission_id = ? AND status = 'open'`
        ).run(user.id, now, resultingSubId);
      }

      // Record revision
      db.prepare(
        `INSERT INTO submission_revisions (id, submission_id, changed_by, previous_status, new_status, snapshot, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId(),
        resultingSubId,
        user.id,
        prevStatus,
        nextStatus,
        JSON.stringify({ action: data.action, admissionNumber: data.admissionNumber }),
        data.action,
        now
      );

      // Notify admins on submit/resubmit
      if (nextStatus === 'submitted' || nextStatus === 'resubmitted') {
        createNotification({
          schoolId: user.schoolId,
          recipientRole: 'admin',
          title: nextStatus === 'resubmitted' ? 'Correction Resubmitted' : 'New Student Submission',
          message: `Submission ${receiptNumber} (${data.admissionNumber}) is ready for review.`,
          category: 'info',
          linkPath: `/submissions/${resultingSubId}`,
        });
      }
    });

    const view = getSubmissionViewById(resultingSubId);
    logActivity({
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      action: `submission_${data.action}`,
      entityType: 'submission',
      entityId: resultingSubId,
    });

    res.json({ success: true, submission: view });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: `Failed to save submission: ${msg}` });
  }
});

submissionsRouter.get('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const view = getSubmissionViewById(String(req.params.id));
  if (!view) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }

  if (user.role === 'teacher') {
    const allowed = user.assignedSections.some((s) => s.sectionId === view.sectionId);
    if (!allowed) {
      res.status(403).json({ error: 'You do not have access to this student.' });
      return;
    }
  } else if (user.role === 'printer') {
    if (!['approved', 'ready_to_print', 'printed', 'delivered'].includes(view.status)) {
      res.status(403).json({ error: 'Printing operators can only view approved records.' });
      return;
    }
  }

  const revisions = db
    .prepare(
      `SELECT sr.id, sr.previous_status AS previousStatus, sr.new_status AS newStatus,
              sr.note, sr.created_at AS createdAt, COALESCE(p.full_name, 'System') AS changedByName
       FROM submission_revisions sr
       LEFT JOIN profiles p ON p.id = sr.changed_by
       WHERE sr.submission_id = ?
       ORDER BY sr.created_at DESC`
    )
    .all(view.id);

  res.json({ submission: view, revisions });
});

submissionsRouter.post('/:id/approve', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const subId = String(req.params.id);
  const sub = db
    .prepare(`SELECT id, school_id, status, section_id, submitted_by FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(subId, user.schoolId) as
    | { id: string; school_id: string; status: string; section_id: string | null; submitted_by: string | null }
    | undefined;

  if (!sub) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }

  const now = nowIso();
  withTransaction(() => {
    db.prepare(
      `UPDATE submissions
       SET status = 'approved', needs_reapproval = 0, reviewed_by = ?, reviewed_at = ?, approved_by = ?, approved_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(user.id, now, user.id, now, now, subId);

    db.prepare(
      `UPDATE correction_requests SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE submission_id = ? AND status = 'open'`
    ).run(user.id, now, subId);

    db.prepare(
      `INSERT INTO submission_revisions (id, submission_id, changed_by, previous_status, new_status, snapshot, note, created_at)
       VALUES (?, ?, ?, ?, 'approved', '{}', 'Approved by administrator', ?)`
    ).run(newId(), subId, user.id, sub.status, now);

    if (sub.submitted_by) {
      createNotification({
        schoolId: user.schoolId,
        recipientProfileId: sub.submitted_by,
        recipientRole: 'teacher',
        title: 'Submission Approved',
        message: 'A student ID card submission has been approved for printing.',
        category: 'success',
      });
    }
  });

  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'submission_approved',
    entityType: 'submission',
    entityId: subId,
  });

  res.json({ success: true, submission: getSubmissionViewById(subId) });
});

submissionsRouter.post(
  '/:id/request-correction',
  requireAuth,
  requireRole('admin'),
  (req: AuthenticatedRequest, res) => {
    const parsed = CorrectionRequestInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid correction request.' });
      return;
    }

    const user = req.authUser!;
    const subId = String(req.params.id);
    const sub = db
      .prepare(`SELECT id, school_id, status, section_id FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`)
      .get(subId, user.schoolId) as
      | { id: string; school_id: string; status: string; section_id: string | null }
      | undefined;

    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const now = nowIso();
    withTransaction(() => {
      db.prepare(
        `UPDATE submissions SET status = 'correction_required', reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`
      ).run(user.id, now, now, subId);

      for (const item of parsed.data.items) {
        db.prepare(
          `INSERT INTO correction_requests (id, submission_id, requested_by, field_key, reason, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?)`
        ).run(newId(), subId, user.id, item.fieldKey, item.reason, now);
      }

      db.prepare(
        `INSERT INTO submission_revisions (id, submission_id, changed_by, previous_status, new_status, snapshot, note, created_at)
         VALUES (?, ?, ?, ?, 'correction_required', ?, 'Correction requested', ?)`
      ).run(newId(), subId, user.id, sub.status, JSON.stringify(parsed.data.items), now);

      // Notify assigned teachers of this section
      if (sub.section_id) {
        const teachers = db
          .prepare(`SELECT teacher_id FROM teacher_assignments WHERE section_id = ?`)
          .all(sub.section_id) as Array<{ teacher_id: string }>;
        for (const t of teachers) {
          createNotification({
            schoolId: user.schoolId,
            recipientProfileId: t.teacher_id,
            recipientRole: 'teacher',
            title: 'Correction Requested',
            message: `${parsed.data.items.length} field(s) flagged for correction: ${parsed.data.items[0].reason}`,
            category: 'warning',
          });
        }
      }
    });

    logActivity({
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      action: 'correction_requested',
      entityType: 'submission',
      entityId: subId,
      metadata: { count: parsed.data.items.length },
    });

    res.json({ success: true, submission: getSubmissionViewById(subId) });
  }
);

submissionsRouter.delete('/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const subId = String(req.params.id);
  const sub = db
    .prepare(`SELECT id, student_id FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(subId, user.schoolId) as { id: string; student_id: string } | undefined;

  if (!sub) {
    res.status(404).json({ error: 'Submission not found.' });
    return;
  }

  db.prepare(`DELETE FROM submissions WHERE id = ?`).run(subId);
  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'submission_deleted',
    entityType: 'submission',
    entityId: subId,
  });
  res.json({ success: true });
});
