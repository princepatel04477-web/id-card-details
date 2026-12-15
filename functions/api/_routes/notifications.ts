import { Hono } from 'hono';
import { requireAuth } from '../_lib/auth';
import { execute, queryAll } from '../_lib/db';
import type { AppEnv } from '../_lib/types';

export const notificationsRouter = new Hono<AppEnv>();

notificationsRouter.get('/', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const rows = await queryAll<Record<string, unknown>>(
    c.env.DB,
    `SELECT id, title, message, category, link_path AS linkPath, is_read AS isRead, created_at AS createdAt
     FROM notifications
     WHERE school_id = ?
       AND (recipient_profile_id = ? OR (recipient_profile_id IS NULL AND recipient_role = ?))
     ORDER BY created_at DESC
     LIMIT 50`,
    user.schoolId,
    user.id,
    user.role
  );

  return c.json(
    rows.map((r) => ({
      ...r,
      isRead: Boolean(r.isRead),
    }))
  );
});

notificationsRouter.post('/:id/read', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  await execute(
    c.env.DB,
    `UPDATE notifications SET is_read = 1 WHERE id = ? AND school_id = ?`,
    String(c.req.param('id')),
    user.schoolId
  );
  return c.json({ success: true });
});

notificationsRouter.post('/read-all', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  await execute(
    c.env.DB,
    `UPDATE notifications SET is_read = 1
     WHERE school_id = ?
       AND (recipient_profile_id = ? OR (recipient_profile_id IS NULL AND recipient_role = ?))`,
    user.schoolId,
    user.id,
    user.role
  );
  return c.json({ success: true });
});
