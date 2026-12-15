import { Hono } from 'hono';
import { CreatePrintBatchSchema } from '../../../src/shared/validation';
import { requireAuth, requireRole } from '../_lib/auth';
import { newId, nowIso, queryAll, queryOne, stmt } from '../_lib/db';
import { getActiveSession, logActivity } from '../_lib/helpers';
import type { AppEnv, D1PreparedStatement } from '../_lib/types';

export const printRouter = new Hono<AppEnv>();

printRouter.get('/batches', requireAuth, requireRole('admin', 'printer'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const sessionId = c.req.query('sessionId') || (await getActiveSession(db, user.schoolId)).id;

  const batches = await queryAll<Record<string, unknown>>(
    db,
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
     ORDER BY pb.created_at DESC`,
    user.schoolId,
    sessionId
  );

  return c.json(batches);
});

printRouter.get('/batches/:id', requireAuth, requireRole('admin', 'printer'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const batchId = String(c.req.param('id'));
  const batch = await queryOne<Record<string, unknown>>(
    db,
    `SELECT pb.id, pb.batch_number AS batchNumber, pb.session_id AS sessionId,
            pb.print_mode AS printMode, pb.copies, pb.reprint_reason AS reprintReason,
            pb.status, pb.printed_at AS printedAt, pb.delivered_at AS deliveredAt,
            pb.created_at AS createdAt, p.full_name AS printedByName
     FROM print_batches pb
     LEFT JOIN profiles p ON p.id = pb.printed_by
     WHERE pb.id = ? AND pb.school_id = ? LIMIT 1`,
    batchId,
    user.schoolId
  );

  if (!batch) {
    return c.json({ error: 'Print batch not found.' }, 404);
  }

  const items = await queryAll<Record<string, unknown>>(
    db,
    `SELECT pbi.id, pbi.submission_id AS submissionId, pbi.student_id AS studentId,
            pbi.delivery_status AS deliveryStatus, st.full_name AS studentName,
            st.admission_number AS admissionNumber,
            COALESCE(c.name || '-' || sec.name, '') AS classSection
     FROM print_batch_items pbi
     JOIN students st ON st.id = pbi.student_id
     JOIN submissions sub ON sub.id = pbi.submission_id
     LEFT JOIN sections sec ON sec.id = sub.section_id
     LEFT JOIN classes c ON c.id = sec.class_id
     WHERE pbi.batch_id = ?`,
    batchId
  );

  return c.json({ ...batch, items });
});

printRouter.post('/batches', requireAuth, requireRole('admin', 'printer'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = CreatePrintBatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid print batch.' }, 400);
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const session = await getActiveSession(db, user.schoolId);
  const placeholders = parsed.data.submissionIds.map(() => '?').join(',');
  const subs = await queryAll<{ id: string; student_id: string; status: string }>(
    db,
    `SELECT id, student_id, status FROM submissions
     WHERE id IN (${placeholders}) AND school_id = ?`,
    ...parsed.data.submissionIds,
    user.schoolId
  );

  const unapproved = subs.filter(
    (s) => !['approved', 'ready_to_print', 'printed', 'delivered'].includes(s.status)
  );
  if (unapproved.length > 0) {
    return c.json(
      { error: `Cannot create print batch: ${unapproved.length} selected record(s) are not yet approved.` },
      422
    );
  }

  if (subs.length === 0) {
    return c.json({ error: 'No valid approved records found.' }, 400);
  }

  const alreadyPrintedCount = subs.filter((s) => s.status === 'printed' || s.status === 'delivered').length;
  const batchId = newId();
  const batchNumber = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
  const now = nowIso();

  const stmts: D1PreparedStatement[] = [
    stmt(
      db,
      `INSERT INTO print_batches (id, school_id, session_id, batch_number, print_mode, copies, reprint_reason, printed_by, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'created', ?)`,
      batchId,
      user.schoolId,
      session.id,
      batchNumber,
      parsed.data.printMode,
      parsed.data.copies,
      parsed.data.reprintReason,
      user.id,
      now
    ),
  ];

  for (const s of subs) {
    stmts.push(
      stmt(
        db,
        `INSERT INTO print_batch_items (id, batch_id, submission_id, student_id, copy_number, delivery_status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        newId(),
        batchId,
        s.id,
        s.student_id,
        parsed.data.copies
      )
    );
    if (s.status === 'approved') {
      stmts.push(stmt(db, `UPDATE submissions SET status = 'ready_to_print', updated_at = ? WHERE id = ?`, now, s.id));
    }
  }

  await db.batch(stmts);

  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'print_batch_created',
    entityType: 'print_batch',
    entityId: batchId,
    metadata: { batchNumber, count: subs.length, alreadyPrintedCount },
  });

  return c.json({ success: true, batchId, batchNumber, count: subs.length, alreadyPrintedCount });
});

printRouter.post('/batches/:id/mark-printed', requireAuth, requireRole('admin', 'printer'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const batchId = String(c.req.param('id'));
  const now = nowIso();

  await db.batch([
    stmt(
      db,
      `UPDATE print_batches SET status = 'printed', printed_by = ?, printed_at = ? WHERE id = ? AND school_id = ?`,
      user.id,
      now,
      batchId,
      user.schoolId
    ),
    stmt(db, `UPDATE print_batch_items SET delivery_status = 'printed' WHERE batch_id = ?`, batchId),
    stmt(
      db,
      `UPDATE submissions SET status = 'printed', updated_at = ?
       WHERE id IN (SELECT submission_id FROM print_batch_items WHERE batch_id = ?)
         AND status IN ('approved', 'ready_to_print')`,
      now,
      batchId
    ),
  ]);

  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'print_batch_printed',
    entityType: 'print_batch',
    entityId: batchId,
  });

  return c.json({ success: true });
});

printRouter.post('/batches/:id/mark-delivered', requireAuth, requireRole('admin', 'printer'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const batchId = String(c.req.param('id'));
  const now = nowIso();

  await db.batch([
    stmt(
      db,
      `UPDATE print_batches SET status = 'delivered', delivered_at = ? WHERE id = ? AND school_id = ?`,
      now,
      batchId,
      user.schoolId
    ),
    stmt(db, `UPDATE print_batch_items SET delivery_status = 'delivered', delivered_at = ? WHERE batch_id = ?`, now, batchId),
    stmt(
      db,
      `UPDATE submissions SET status = 'delivered', updated_at = ?
       WHERE id IN (SELECT submission_id FROM print_batch_items WHERE batch_id = ?)`,
      now,
      batchId
    ),
  ]);

  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'print_batch_delivered',
    entityType: 'print_batch',
    entityId: batchId,
  });

  return c.json({ success: true });
});
