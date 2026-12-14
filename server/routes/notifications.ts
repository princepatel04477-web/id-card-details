import { Router } from 'express';
import { db } from '../db';
import { AuthenticatedRequest, requireAuth } from '../auth';

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const rows = db
    .prepare(
      `SELECT id, title, message, category, link_path AS linkPath, is_read AS isRead, created_at AS createdAt
       FROM notifications
       WHERE school_id = ?
         AND (recipient_profile_id = ? OR (recipient_profile_id IS NULL AND recipient_role = ?))
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(user.schoolId, user.id, user.role) as Array<Record<string, unknown>>;

  res.json(
    rows.map((r) => ({
      ...r,
      isRead: Boolean(r.isRead),
    }))
  );
});

notificationsRouter.post('/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND school_id = ?`).run(
    String(req.params.id),
    user.schoolId
  );
  res.json({ success: true });
});

notificationsRouter.post('/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  db.prepare(
    `UPDATE notifications SET is_read = 1
     WHERE school_id = ?
       AND (recipient_profile_id = ? OR (recipient_profile_id IS NULL AND recipient_role = ?))`
  ).run(user.schoolId, user.id, user.role);
  res.json({ success: true });
});
