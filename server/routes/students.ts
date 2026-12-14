import { Router } from 'express';
import { z } from 'zod';
import { db, newId, nowIso, withTransaction } from '../db';
import { AuthenticatedRequest, requireAuth, requireRole } from '../auth';
import { getActiveSession, hydrateSubmissionViews, logActivity } from '../helpers';
import { ExcelImportRowSchema } from '../../src/shared/validation';

export const studentsRouter = Router();

studentsRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const sessionId =
    (typeof req.query.sessionId === 'string' && req.query.sessionId) ||
    getActiveSession(user.schoolId).id;

  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(String(req.query.pageSize || '25'), 10) || 25));
  const offset = (page - 1) * pageSize;

  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const sectionId = typeof req.query.sectionId === 'string' ? req.query.sectionId.trim() : '';
  const missingPhoto = req.query.missingPhoto === 'true';

  const whereClauses: string[] = ['sub.school_id = ?', 'sub.session_id = ?'];
  const params: (string | number)[] = [user.schoolId, sessionId];

  if (user.role === 'teacher') {
    whereClauses.push(
      `EXISTS (SELECT 1 FROM teacher_assignments ta WHERE ta.section_id = sub.section_id AND ta.teacher_id = ?)`
    );
    params.push(user.id);
  } else if (user.role === 'printer') {
    whereClauses.push(`sub.status IN ('approved', 'ready_to_print', 'printed', 'delivered')`);
  }

  if (sectionId) {
    whereClauses.push('sub.section_id = ?');
    params.push(sectionId);
  }

  if (statusFilter) {
    const statuses = statusFilter.split(',').map((s) => s.trim()).filter(Boolean);
    if (statuses.length > 0) {
      whereClauses.push(`sub.status IN (${statuses.map(() => '?').join(',')})`);
      params.push(...statuses);
    }
  }

  if (missingPhoto) {
    whereClauses.push(
      `NOT EXISTS (SELECT 1 FROM student_photos sp WHERE sp.student_id = st.id AND sp.session_id = sub.session_id AND sp.role = 'student')`
    );
  }

  if (search) {
    whereClauses.push(
      `(lower(st.full_name) LIKE ? OR lower(st.admission_number) LIKE ? OR lower(se.roll_number) LIKE ? OR lower(COALESCE(c.name, '') || '-' || COALESCE(sec.name, '')) LIKE ?)`
    );
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const whereSql = whereClauses.join(' AND ');

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM submissions sub
       JOIN students st ON st.id = sub.student_id
       JOIN student_enrollments se ON se.id = sub.enrollment_id
       LEFT JOIN sections sec ON sec.id = sub.section_id
       LEFT JOIN classes c ON c.id = sec.class_id
       WHERE ${whereSql}`
    )
    .get(...params) as { total: number };

  const sortBy = String(req.query.sortBy || 'updated_at');
  const sortDir = req.query.sortDir === 'asc' ? 'ASC' : 'DESC';
  const sortMap: Record<string, string> = {
    studentName: 'st.full_name',
    admissionNumber: 'st.admission_number',
    rollNumber: 'se.roll_number',
    status: 'sub.status',
    updated_at: 'sub.updated_at',
  };
  const orderCol = sortMap[sortBy] || 'sub.updated_at';

  const rows = db
    .prepare(
      `SELECT sub.id AS submission_id, sub.student_id, sub.enrollment_id, sub.session_id,
              ase.name AS session_name, sub.section_id, c.name AS class_name, sec.name AS section_name,
              st.admission_number, se.roll_number, st.full_name AS student_name,
              st.date_of_birth, st.blood_group, se.mode_of_transport,
              se.address_line1, se.address_line2, se.city, se.state, se.pincode,
              sub.status, sub.needs_reapproval, sub.receipt_number, sub.client_submission_id,
              sub.submitted_at, sub.reviewed_at, sub.approved_at, sub.updated_at
       FROM submissions sub
       JOIN students st ON st.id = sub.student_id
       JOIN student_enrollments se ON se.id = sub.enrollment_id
       JOIN academic_sessions ase ON ase.id = sub.session_id
       LEFT JOIN sections sec ON sec.id = sub.section_id
       LEFT JOIN classes c ON c.id = sec.class_id
       WHERE ${whereSql}
       ORDER BY ${orderCol} ${sortDir}
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset) as Parameters<typeof hydrateSubmissionViews>[0];

  const items = hydrateSubmissionViews(rows);

  res.json({
    items,
    total: countRow.total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(countRow.total / pageSize)),
  });
});

const ImportPayloadSchema = z.object({
  sessionId: z.string().optional(),
  updateExisting: z.boolean().default(false),
  rows: z.array(ExcelImportRowSchema).min(1).max(2500),
});

studentsRouter.post('/import', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const parsed = ImportPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid import payload.' });
    return;
  }

  const user = req.authUser!;
  const sessionId = parsed.data.sessionId || getActiveSession(user.schoolId).id;
  const now = nowIso();

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const errors: Array<{ rowNumber: number; admissionNumber: string; error: string }> = [];

  withTransaction(() => {
    for (let i = 0; i < parsed.data.rows.length; i++) {
      const row = parsed.data.rows[i];
      try {
        // Resolve or create class + section
        let cls = db
          .prepare(`SELECT id FROM classes WHERE school_id = ? AND lower(name) = lower(?) LIMIT 1`)
          .get(user.schoolId, row.className) as { id: string } | undefined;
        if (!cls) {
          const cid = newId();
          db.prepare(
            `INSERT INTO classes (id, school_id, name, display_order, created_at) VALUES (?, ?, ?, 50, ?)`
          ).run(cid, user.schoolId, row.className, now);
          cls = { id: cid };
        }

        const secName = (row.sectionName || 'A').toUpperCase();
        let sec = db
          .prepare(
            `SELECT id FROM sections WHERE class_id = ? AND session_id = ? AND lower(name) = lower(?) LIMIT 1`
          )
          .get(cls.id, sessionId, secName) as { id: string } | undefined;
        if (!sec) {
          const sid = newId();
          db.prepare(
            `INSERT INTO sections (id, school_id, class_id, session_id, name, expected_count, submissions_open, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 40, 1, ?, ?)`
          ).run(sid, user.schoolId, cls.id, sessionId, secName, now, now);
          sec = { id: sid };
        }

        const existingStudent = db
          .prepare(`SELECT id FROM students WHERE school_id = ? AND admission_number = ? LIMIT 1`)
          .get(user.schoolId, row.admissionNumber) as { id: string } | undefined;

        if (existingStudent) {
          if (!parsed.data.updateExisting) {
            skippedCount++;
            continue;
          }

          db.prepare(
            `UPDATE students SET full_name = ?, date_of_birth = COALESCE(NULLIF(?, ''), date_of_birth), updated_at = ? WHERE id = ?`
          ).run(row.studentName, row.dateOfBirth, now, existingStudent.id);

          const existingEnr = db
            .prepare(`SELECT id FROM student_enrollments WHERE student_id = ? AND session_id = ? LIMIT 1`)
            .get(existingStudent.id, sessionId) as { id: string } | undefined;

          if (existingEnr) {
            db.prepare(
              `UPDATE student_enrollments SET section_id = ?, roll_number = COALESCE(NULLIF(?, ''), roll_number), updated_at = ? WHERE id = ?`
            ).run(sec.id, row.rollNumber, now, existingEnr.id);
            db.prepare(`UPDATE submissions SET section_id = ?, updated_at = ? WHERE enrollment_id = ?`).run(
              sec.id,
              now,
              existingEnr.id
            );
          } else {
            const enrId = newId();
            db.prepare(
              `INSERT INTO student_enrollments (id, school_id, student_id, session_id, section_id, roll_number, status, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
            ).run(enrId, user.schoolId, existingStudent.id, sessionId, sec.id, row.rollNumber, now, now);
            db.prepare(
              `INSERT INTO submissions (id, school_id, student_id, enrollment_id, session_id, section_id, status, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
            ).run(newId(), user.schoolId, existingStudent.id, enrId, sessionId, sec.id, now, now);
          }
          updatedCount++;
        } else {
          const studentId = newId();
          const enrId = newId();
          const subId = newId();

          db.prepare(
            `INSERT INTO students (id, school_id, admission_number, full_name, date_of_birth, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
          ).run(studentId, user.schoolId, row.admissionNumber, row.studentName, row.dateOfBirth, now, now);

          db.prepare(
            `INSERT INTO student_enrollments (id, school_id, student_id, session_id, section_id, roll_number, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
          ).run(enrId, user.schoolId, studentId, sessionId, sec.id, row.rollNumber, now, now);

          if (row.parentName || row.contactNumber) {
            db.prepare(
              `INSERT INTO guardians (id, student_id, relation, full_name, mobile, is_primary, created_at, updated_at)
               VALUES (?, ?, 'father', ?, ?, 1, ?, ?)`
            ).run(newId(), studentId, row.parentName, row.contactNumber, now, now);
          }

          db.prepare(
            `INSERT INTO submissions (id, school_id, student_id, enrollment_id, session_id, section_id, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
          ).run(subId, user.schoolId, studentId, enrId, sessionId, sec.id, now, now);

          createdCount++;
        }
      } catch (err: unknown) {
        errors.push({
          rowNumber: i + 1,
          admissionNumber: row.admissionNumber,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  });

  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'excel_import',
    entityType: 'student_register',
    metadata: { createdCount, updatedCount, skippedCount, errorCount: errors.length },
  });

  res.json({ createdCount, updatedCount, skippedCount, errors });
});

const BulkActionSchema = z.object({
  submissionIds: z.array(z.string()).min(1),
  action: z.enum(['approve', 'mark_ready_to_print', 'mark_delivered']),
});

studentsRouter.post('/bulk', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const parsed = BulkActionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk request.' });
    return;
  }

  const user = req.authUser!;
  const now = nowIso();
  let affected = 0;

  withTransaction(() => {
    for (const subId of parsed.data.submissionIds) {
      const sub = db
        .prepare(`SELECT id, status FROM submissions WHERE id = ? AND school_id = ? LIMIT 1`)
        .get(subId, user.schoolId) as { id: string; status: string } | undefined;
      if (!sub) continue;

      if (parsed.data.action === 'approve' && ['submitted', 'under_review', 'resubmitted'].includes(sub.status)) {
        db.prepare(
          `UPDATE submissions SET status = 'approved', needs_reapproval = 0, approved_by = ?, approved_at = ?, updated_at = ? WHERE id = ?`
        ).run(user.id, now, now, subId);
        affected++;
      } else if (parsed.data.action === 'mark_ready_to_print' && sub.status === 'approved') {
        db.prepare(`UPDATE submissions SET status = 'ready_to_print', updated_at = ? WHERE id = ?`).run(now, subId);
        affected++;
      } else if (parsed.data.action === 'mark_delivered' && ['printed', 'ready_to_print', 'approved'].includes(sub.status)) {
        db.prepare(`UPDATE submissions SET status = 'delivered', updated_at = ? WHERE id = ?`).run(now, subId);
        affected++;
      }
    }
  });

  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: `bulk_${parsed.data.action}`,
    entityType: 'submission',
    metadata: { affected },
  });

  res.json({ success: true, affected });
});
