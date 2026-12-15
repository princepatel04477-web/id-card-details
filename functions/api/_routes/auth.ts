import { Hono } from 'hono';
import { AcceptInviteSchema, LoginSchema } from '../../../src/shared/validation';
import type { UserRole } from '../../../src/shared/types';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  hashToken,
  loadAuthUserById,
  setSessionCookie,
  verifyPassword,
} from '../_lib/auth';
import { execute, nowIso, queryAll, queryOne, stmt } from '../_lib/db';
import { logActivity } from '../_lib/helpers';
import type { AppEnv } from '../_lib/types';

export const authRouter = new Hono<AppEnv>();

authRouter.post('/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid credentials format.' }, 400);
  }

  const db = c.env.DB;
  const email = parsed.data.email.toLowerCase();
  const row = await queryOne<{
    id: string;
    school_id: string;
    password_hash: string;
    is_active: number;
    role: UserRole;
  }>(
    db,
    `SELECT p.id, p.school_id, p.password_hash, p.is_active, ur.role
     FROM profiles p
     JOIN user_roles ur ON ur.profile_id = p.id
     WHERE lower(p.email) = ?
     LIMIT 1`,
    email
  );

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    return c.json({ error: 'Invalid email or password.' }, 401);
  }

  if (!row.is_active) {
    return c.json({ error: 'Your account has been disabled. Please contact the school administrator.' }, 403);
  }

  await execute(db, `UPDATE profiles SET last_active_at = ? WHERE id = ?`, nowIso(), row.id);
  const token = createSessionToken(c.env, row.id, row.role);
  setSessionCookie(c, token);

  const user = await loadAuthUserById(db, row.id);
  await logActivity(db, {
    schoolId: row.school_id,
    actorId: row.id,
    actorRole: row.role,
    action: 'user_login',
    entityType: 'profile',
    entityId: row.id,
  });

  return c.json({ user, token });
});

authRouter.post('/logout', (c) => {
  clearSessionCookie(c);
  return c.json({ success: true });
});

authRouter.get('/me', (c) => {
  const user = c.get('authUser');
  if (!user) {
    return c.json({ error: 'Not authenticated' }, 401);
  }
  return c.json({ user });
});

authRouter.get('/invite/:token', async (c) => {
  const token = String(c.req.param('token') || '');
  if (!token || token.length < 16) {
    return c.json({ error: 'Invalid invitation link.' }, 400);
  }

  const db = c.env.DB;
  const tokenHash = hashToken(token);
  const invite = await queryOne<{
    id: string;
    teacher_id: string;
    expires_at: string;
    revoked_at: string | null;
    accepted_at: string | null;
    full_name: string;
    email: string;
    school_name: string;
  }>(
    db,
    `SELECT ti.id, ti.teacher_id, ti.expires_at, ti.revoked_at, ti.accepted_at,
            p.full_name, p.email, s.name AS school_name
     FROM teacher_invitations ti
     JOIN profiles p ON p.id = ti.teacher_id
     JOIN schools s ON s.id = ti.school_id
     WHERE ti.token_hash = ?
     LIMIT 1`,
    tokenHash
  );

  if (!invite) {
    return c.json({ error: 'Invitation not found.' }, 404);
  }
  if (invite.revoked_at) {
    return c.json({ error: 'This invitation link has been revoked by the administrator.' }, 410);
  }
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    return c.json({ error: 'This invitation link has expired. Please request a new link.' }, 410);
  }

  const sections = await queryAll<{ classSection: string }>(
    db,
    `SELECT c.name || '-' || sec.name AS classSection
     FROM teacher_assignments ta
     JOIN sections sec ON sec.id = ta.section_id
     JOIN classes c ON c.id = sec.class_id
     WHERE ta.teacher_id = ?`,
    invite.teacher_id
  );

  return c.json({
    valid: true,
    teacherName: invite.full_name,
    email: invite.email,
    schoolName: invite.school_name,
    assignedClasses: sections.map((s) => s.classSection),
    alreadyAccepted: Boolean(invite.accepted_at),
  });
});

authRouter.post('/accept-invite', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = AcceptInviteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid request.' }, 400);
  }

  const db = c.env.DB;
  const tokenHash = hashToken(parsed.data.token);
  const invite = await queryOne<{
    id: string;
    school_id: string;
    teacher_id: string;
    expires_at: string;
    revoked_at: string | null;
  }>(
    db,
    `SELECT ti.id, ti.school_id, ti.teacher_id, ti.expires_at, ti.revoked_at
     FROM teacher_invitations ti
     WHERE ti.token_hash = ?
     LIMIT 1`,
    tokenHash
  );

  if (!invite || invite.revoked_at || new Date(invite.expires_at).getTime() < Date.now()) {
    return c.json({ error: 'Invitation is invalid, revoked, or expired.' }, 410);
  }

  const now = nowIso();
  await db.batch([
    stmt(
      db,
      `UPDATE profiles
       SET password_hash = ?,
           full_name = COALESCE(?, full_name),
           mobile = COALESCE(?, mobile),
           is_active = 1,
           last_active_at = ?,
           updated_at = ?
       WHERE id = ?`,
      hashPassword(parsed.data.password),
      parsed.data.fullName || null,
      parsed.data.mobile || null,
      now,
      now,
      invite.teacher_id
    ),
    stmt(db, `UPDATE teacher_invitations SET accepted_at = ? WHERE id = ?`, now, invite.id),
  ]);

  const token = createSessionToken(c.env, invite.teacher_id, 'teacher');
  setSessionCookie(c, token);
  const user = await loadAuthUserById(db, invite.teacher_id);

  await logActivity(db, {
    schoolId: invite.school_id,
    actorId: invite.teacher_id,
    actorRole: 'teacher',
    action: 'teacher_invite_accepted',
    entityType: 'profile',
    entityId: invite.teacher_id,
  });

  return c.json({ user, token });
});
