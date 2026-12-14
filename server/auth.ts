import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db';
import type { AuthUser, UserRole } from '../src/shared/types';

const SESSION_COOKIE_NAME = 'bb_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || 'dev-bal-bhavan-session-secret-change-me';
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

export function createSessionToken(userId: string, role: UserRole): string {
  const payload: SessionPayload = {
    uid: userId,
    role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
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

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

export function setSessionCookie(res: Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function loadAuthUserById(profileId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT p.id, p.school_id, p.full_name, p.email, p.mobile, p.is_active, ur.role
       FROM profiles p
       JOIN user_roles ur ON ur.profile_id = p.id
       WHERE p.id = ?
       LIMIT 1`
    )
    .get(profileId) as
    | {
        id: string;
        school_id: string;
        full_name: string;
        email: string;
        mobile: string;
        is_active: number;
        role: UserRole;
      }
    | undefined;

  if (!row || !row.is_active) return null;

  const sections = db
    .prepare(
      `SELECT s.id AS sectionId, c.id AS classId, c.name AS className, s.name AS sectionName,
              ase.id AS sessionId, ase.name AS sessionName
       FROM teacher_assignments ta
       JOIN sections s ON s.id = ta.section_id
       JOIN classes c ON c.id = s.class_id
       JOIN academic_sessions ase ON ase.id = s.session_id
       WHERE ta.teacher_id = ?
       ORDER BY c.display_order ASC, s.name ASC`
    )
    .all(row.id) as AuthUser['assignedSections'];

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

export type AuthenticatedRequest = Request & { authUser?: AuthUser };

export function attachAuthMiddleware(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[SESSION_COOKIE_NAME];
  }

  if (token) {
    const payload = verifySessionToken(token);
    if (payload) {
      const user = loadAuthUserById(payload.uid);
      if (user) {
        req.authUser = user;
      }
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

// Simple in-memory sliding-window rate limiter for auth & sensitive endpoints
const rateBuckets = new Map<string, number[]>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}
