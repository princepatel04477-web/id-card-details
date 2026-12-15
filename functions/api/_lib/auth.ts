import crypto from 'node:crypto';
import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AuthUser, UserRole } from '../../../src/shared/types';
import type { AppEnv, D1Database, Env } from './types';
import { queryAll, queryOne } from './db';

const SESSION_COOKIE_NAME = 'bb_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days
const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;

function getSessionSecret(env: Env): string {
  return env.SESSION_SECRET || 'dev-bal-bhavan-session-secret-change-me';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

interface SessionPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

export function createSessionToken(env: Env, userId: string, role: UserRole): string {
  const payload: SessionPayload = {
    uid: userId,
    role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret(env))
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(env: Env, token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret(env))
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || !payload.role || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function setSessionCookie(c: Context<AppEnv>, token: string) {
  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    maxAge: SESSION_TTL_SEC,
    path: '/',
  });
}

export function clearSessionCookie(c: Context<AppEnv>) {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}

export async function loadAuthUserById(db: D1Database, profileId: string): Promise<AuthUser | null> {
  const row = await queryOne<{
    id: string;
    school_id: string;
    full_name: string;
    email: string;
    mobile: string;
    is_active: number;
    role: UserRole;
  }>(
    db,
    `SELECT p.id, p.school_id, p.full_name, p.email, p.mobile, p.is_active, ur.role
     FROM profiles p
     JOIN user_roles ur ON ur.profile_id = p.id
     WHERE p.id = ?
     LIMIT 1`,
    profileId
  );

  if (!row || !row.is_active) return null;

  const sections = await queryAll<AuthUser['assignedSections'][number]>(
    db,
    `SELECT s.id AS sectionId, c.id AS classId, c.name AS className, s.name AS sectionName,
            ase.id AS sessionId, ase.name AS sessionName
     FROM teacher_assignments ta
     JOIN sections s ON s.id = ta.section_id
     JOIN classes c ON c.id = s.class_id
     JOIN academic_sessions ase ON ase.id = s.session_id
     WHERE ta.teacher_id = ?
     ORDER BY c.display_order ASC, s.name ASC`,
    row.id
  );

  return {
    id: row.id,
    schoolId: row.school_id,
    fullName: row.full_name,
    email: row.email,
    mobile: row.mobile,
    role: row.role,
    isActive: Boolean(row.is_active),
    assignedSections: sections,
  };
}

export async function attachAuthMiddleware(c: Context<AppEnv>, next: Next) {
  let token: string | undefined;
  const authHeader = c.req.header('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    token = getCookie(c, SESSION_COOKIE_NAME);
  }

  let authUser: AuthUser | null = null;
  if (token) {
    const payload = verifySessionToken(c.env, token);
    if (payload) {
      authUser = await loadAuthUserById(c.env.DB, payload.uid);
    }
  }
  c.set('authUser', authUser);
  await next();
}

export async function requireAuth(c: Context<AppEnv>, next: Next) {
  if (!c.get('authUser')) {
    return c.json({ error: 'Authentication required. Please sign in.' }, 401);
  }
  await next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (c: Context<AppEnv>, next: Next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'Authentication required.' }, 401);
    }
    if (!allowedRoles.includes(user.role)) {
      return c.json({ error: 'You do not have permission to perform this action.' }, 403);
    }
    await next();
  };
}
