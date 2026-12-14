import { Router } from 'express';
import { db, newId, nowIso, withTransaction } from '../db';
import { AuthenticatedRequest, requireAuth, requireRole } from '../auth';
import { getActiveSession, logActivity } from '../helpers';
import { CreatePrintBatchSchema } from '../../src/shared/validation';

export const printRouter = Router();

printRouter.get('/batches', requireAuth, requireRole('admin', 'printer'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const sessionId =
    (typeof req.query.sessionId === 'string' && req.query.sessionId) ||
    getActiveSession(user.schoolId).id;

  const batches = db
    .prepare(
      `SELECT pb.id, pb.batch_number AS batchNumber, pb.session_id AS sessionId,
              pb.print_mode AS printMode, pb.copies, pb.reprint_reason AS reprintReason,
              pb.status, pb.printed_at AS printedAt, pb.delivered_at AS deliveredAt,
              pb.created_at AS createdAt, p.full_name AS printedByName,
              COUNT(pbi.id) AS itemCount
       FROM print_batches pb
       LEFT JOIN profiles p ON p.id = pb.printed_by
       LEFT JOIN print_batch_items pbi ON pbi.batch_id = pb.id
       WHERE pb.school_id = ? AND pb.session_id = ?
       GROUP BY pb.id
       ORDER BY pb.created_at DESC`
    )
    .all(user.schoolId, sessionId);

  res.json(batches);
});

printRouter.get('/batches/:id', requireAuth, requireRole('admin', 'printer'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const batch = db
    .prepare(
      `SELECT pb.id, pb.batch_number AS batchNumber, pb.session_id AS sessionId,
              pb.print_mode AS printMode, pb.copies, pb.reprint_reason AS reprintReason,
              pb.status, pb.printed_at AS printedAt, pb.delivered_at AS deliveredAt,
              pb.created_at AS createdAt, p.full_name AS printedByName
       FROM print_batches pb
       LEFT JOIN profiles p ON p.id = pb.printed_by
       WHERE pb.id = ? AND pb.school_id = ? LIMIT 1`
    )
    .get(String(req.params.id), user.schoolId);

  if (!batch) {
    res.status(404).json({ error: 'Print batch not found.' });
    return;
  }

  const items = db
    .prepare(
      `SELECT pbi.id, pbi.submission_id AS submissionId, pbi.student_id AS studentId,
              pbi.delivery_status AS deliveryStatus, st.full_name AS studentName,
              st.admission_number AS admissionNumber,
              COALESCE(c.name || '-' || sec.name, '') AS classSection
       FROM print_batch_items pbi
       JOIN students st ON st.id = pbi.student_id
       JOIN submissions sub ON sub.id = pbi.submission_id
       LEFT JOIN sections sec ON sec.id = sub.section_id
       LEFT JOIN classes c ON c.id = sec.class_id
       WHERE pbi.batch_id = ?`
    )
    .all(String(req.params.id));

  res.json({ ...batch, items });
});

printRouter.post('/batches', requireAuth, requireRole('admin', 'printer'), (req: AuthenticatedRequest, res) => {
  const parsed = CreatePrintBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid print batch.' });
    return;
  }

  const user = req.authUser!;
  const session = getActiveSession(user.schoolId);
  const placeholders = parsed.data.submissionIds.map(() => '?').join(',');
  const subs = db
    .prepare(
      `SELECT id, student_id, status FROM submissions
       WHERE id IN (${placeholders}) AND school_id = ?`
    )
    .all(...parsed.data.submissionIds, user.schoolId) as Array<{
    id: string;
    student_id: string;
    status: string;
  }>;

  const unapproved = subs.filter(
    (s) => !['approved', 'ready_to_print', 'printed', 'delivered'].includes(s.status)
  );
  if (unapproved.length > 0) {
    res.status(422).json({
      error: `Cannot create print batch: ${unapproved.length} selected record(s) are not yet approved.`,
    });
    return;
  }

  if (subs.length === 0) {
    res.status(400).json({ error: 'No valid approved records found.' });
    return;
  }

  const alreadyPrintedCount = subs.filter((s) => s.status === 'printed' || s.status === 'delivered').length;
  const batchId = newId();
  const batchNumber = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
  const now = nowIso();

  withTransaction(() => {
    db.prepare(
      `INSERT INTO print_batches (id, school_id, session_id, batch_number, print_mode, copies, reprint_reason, printed_by, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'created', ?)`
    ).run(
      batchId,
      user.schoolId,
      session.id,
      batchNumber,
      parsed.data.printMode,
      parsed.data.copies,
      parsed.data.reprintReason,
      user.id,
      now
    );

    for (const s of subs) {
      db.prepare(
        `INSERT INTO print_batch_items (id, batch_id, submission_id, student_id, copy_number, delivery_status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      ).run(newId(), batchId, s.id, s.student_id, parsed.data.copies);

      if (s.status === 'approved') {
        db.prepare(`UPDATE submissions SET status = 'ready_to_print', updated_at = ? WHERE id = ?`).run(now, s.id);
      }
    }
  });

  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'print_batch_created',
    entityType: 'print_batch',
    entityId: batchId,
    metadata: { batchNumber, count: subs.length, alreadyPrintedCount },
  });

  res.json({ success: true, batchId, batchNumber, count: subs.length, alreadyPrintedCount });
});

printRouter.post('/batches/:id/mark-printed', requireAuth, requireRole('admin', 'printer'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const batchId = String(req.params.id);
  const now = nowIso();

  withTransaction(() => {
    db.prepare(
      `UPDATE print_batches SET status = 'printed', printed_by = ?, printed_at = ? WHERE id = ? AND school_id = ?`
    ).run(user.id, now, batchId, user.schoolId);

    db.prepare(
      `UPDATE print_batch_items SET delivery_status = 'printed' WHERE batch_id = ?`
    ).run(batchId);

    db.prepare(
      `UPDATE submissions SET status = 'printed', updated_at = ?
       WHERE id IN (SELECT submission_id FROM print_batch_items WHERE batch_id = ?)
         AND status IN ('approved', 'ready_to_print')`
    ).run(now, batchId);
  });

  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'print_batch_printed',
    entityType: 'print_batch',
    entityId: batchId,
  });

  res.json({ success: true });
});

printRouter.post('/batches/:id/mark-delivered', requireAuth, requireRole('admin', 'printer'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const batchId = String(req.params.id);
  const now = nowIso();

  withTransaction(() => {
    db.prepare(
      `UPDATE print_batches SET status = 'delivered', delivered_at = ? WHERE id = ? AND school_id = ?`
    ).run(now, batchId, user.schoolId);

    db.prepare(
      `UPDATE print_batch_items SET delivery_status = 'delivered', delivered_at = ? WHERE batch_id = ?`
    ).run(now, batchId);

    db.prepare(
      `UPDATE submissions SET status = 'delivered', updated_at = ?
       WHERE id IN (SELECT submission_id FROM print_batch_items WHERE batch_id = ?)`
    ).run(now, batchId);
  });

  logActivity({
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'print_batch_delivered',
    entityType: 'print_batch',
    entityId: batchId,
  });

  res.json({ success: true });
});
