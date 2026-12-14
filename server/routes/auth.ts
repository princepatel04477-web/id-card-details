import { Router } from 'express';
import { db, nowIso, withTransaction } from '../db';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  hashToken,
  loadAuthUserById,
  rateLimit,
  setSessionCookie,
  verifyPassword,
} from '../auth';
import { AcceptInviteSchema, LoginSchema } from '../../src/shared/validation';
import { logActivity } from '../helpers';
import type { UserRole } from '../../src/shared/types';

export const authRouter = Router();

authRouter.post('/login', rateLimit(25, 60_000), (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials format.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const row = db
    .prepare(
      `SELECT p.id, p.school_id, p.password_hash, p.is_active, ur.role
       FROM profiles p
       JOIN user_roles ur ON ur.profile_id = p.id
       WHERE lower(p.email) = ?
       LIMIT 1`
    )
    .get(email) as
    | { id: string; school_id: string; password_hash: string; is_active: number; role: UserRole }
    | undefined;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!row.is_active) {
    res.status(403).json({ error: 'Your account has been disabled. Please contact the school administrator.' });
    return;
  }

  db.prepare(`UPDATE profiles SET last_active_at = ? WHERE id = ?`).run(nowIso(), row.id);
  const token = createSessionToken(row.id, row.role);
  setSessionCookie(res, token);

  const user = loadAuthUserById(row.id);
  logActivity({
    schoolId: row.school_id,
    actorId: row.id,
    actorRole: row.role,
    action: 'user_login',
    entityType: 'profile',
    entityId: row.id,
  });

  res.json({ user, token });
});

authRouter.post('/logout', (req: AuthenticatedRequest, res) => {
  clearSessionCookie(res);
  res.json({ success: true });
});

authRouter.get('/me', (req: AuthenticatedRequest, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: req.authUser });
});

authRouter.get('/invite/:token', rateLimit(30, 60_000), (req, res) => {
  const token = String(req.params.token || '');
  if (!token || token.length < 16) {
    res.status(400).json({ error: 'Invalid invitation link.' });
    return;
  }

  const tokenHash = hashToken(token);
  const invite = db
    .prepare(
      `SELECT ti.id, ti.teacher_id, ti.expires_at, ti.revoked_at, ti.accepted_at,
              p.full_name, p.email, s.name AS school_name
       FROM teacher_invitations ti
       JOIN profiles p ON p.id = ti.teacher_id
       JOIN schools s ON s.id = ti.school_id
       WHERE ti.token_hash = ?
       LIMIT 1`
    )
    .get(tokenHash) as
    | {
        id: string;
        teacher_id: string;
        expires_at: string;
        revoked_at: string | null;
        accepted_at: string | null;
        full_name: string;
        email: string;
        school_name: string;
      }
    | undefined;

  if (!invite) {
    res.status(404).json({ error: 'Invitation not found.' });
    return;
  }
  if (invite.revoked_at) {
    res.status(410).json({ error: 'This invitation link has been revoked by the administrator.' });
    return;
  }
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    res.status(410).json({ error: 'This invitation link has expired. Please request a new link.' });
    return;
  }

  const sections = db
    .prepare(
      `SELECT c.name || '-' || sec.name AS classSection
       FROM teacher_assignments ta
       JOIN sections sec ON sec.id = ta.section_id
       JOIN classes c ON c.id = sec.class_id
       WHERE ta.teacher_id = ?`
    )
    .all(invite.teacher_id) as Array<{ classSection: string }>;

  res.json({
    valid: true,
    teacherName: invite.full_name,
    email: invite.email,
    schoolName: invite.school_name,
    assignedClasses: sections.map((s) => s.classSection),
    alreadyAccepted: Boolean(invite.accepted_at),
  });
});

authRouter.post('/accept-invite', rateLimit(15, 60_000), (req, res) => {
  const parsed = AcceptInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request.' });
    return;
  }

  const tokenHash = hashToken(parsed.data.token);
  const invite = db
    .prepare(
      `SELECT ti.id, ti.school_id, ti.teacher_id, ti.expires_at, ti.revoked_at
       FROM teacher_invitations ti
       WHERE ti.token_hash = ?
       LIMIT 1`
    )
    .get(tokenHash) as
    | { id: string; school_id: string; teacher_id: string; expires_at: string; revoked_at: string | null }
    | undefined;

  if (!invite || invite.revoked_at || new Date(invite.expires_at).getTime() < Date.now()) {
    res.status(410).json({ error: 'Invitation is invalid, revoked, or expired.' });
    return;
  }

  const now = nowIso();
  withTransaction(() => {
    db.prepare(
      `UPDATE profiles
       SET password_hash = ?,
           full_name = COALESCE(?, full_name),
           mobile = COALESCE(?, mobile),
           is_active = 1,
           last_active_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      hashPassword(parsed.data.password),
      parsed.data.fullName || null,
      parsed.data.mobile || null,
      now,
      now,
      invite.teacher_id
    );

    db.prepare(`UPDATE teacher_invitations SET accepted_at = ? WHERE id = ?`).run(now, invite.id);
  });

  const token = createSessionToken(invite.teacher_id, 'teacher');
  setSessionCookie(res, token);
  const user = loadAuthUserById(invite.teacher_id);

  logActivity({
    schoolId: invite.school_id,
    actorId: invite.teacher_id,
    actorRole: 'teacher',
    action: 'teacher_invite_accepted',
    entityType: 'profile',
    entityId: invite.teacher_id,
  });

  res.json({ user, token });
});
