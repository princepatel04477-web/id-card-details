import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthUser } from '../../../src/shared/types';
import { requireAuth, requireRole } from '../_lib/auth';
import { execute, newId, nowIso, queryOne, stmt } from '../_lib/db';
import { getActiveSession, logActivity } from '../_lib/helpers';
import type { AppEnv, D1Database } from '../_lib/types';

export const photosRouter = new Hono<AppEnv>();

const UploadPhotoSchema = z.object({
  studentId: z.string().min(1),
  sessionId: z.string().optional(),
  role: z.enum(['student', 'father', 'mother', 'guardian']),
  dataUrl: z.string().min(20),
  width: z.number().int().min(0).default(0),
  height: z.number().int().min(0).default(0),
  qualityStatus: z.enum(['ok', 'warning', 'manual_override']).default('ok'),
  qualityWarnings: z.array(z.string()).default([]),
  confirmed: z.boolean().default(true),
});

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function parseDataUrl(dataUrl: string): { base64: string; byteLength: number; mimeType: string; ext: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image data format.');
  }
  const rawMime = match[1].toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[rawMime];
  if (!ext) {
    throw new Error(`Unsupported image type "${rawMime}". Allowed: JPEG, PNG, WebP.`);
  }
  const buf = Buffer.from(match[2], 'base64');
  if (buf.byteLength === 0) {
    throw new Error('Uploaded image is empty.');
  }
  if (buf.byteLength > 10 * 1024 * 1024) {
    throw new Error('Image exceeds maximum 10 MB limit.');
  }
  return {
    base64: match[2],
    byteLength: buf.byteLength,
    mimeType: ext === 'jpg' ? 'image/jpeg' : rawMime,
    ext,
  };
}

async function userCanAccessStudent(
  db: D1Database,
  user: AuthUser,
  studentId: string,
  sessionId: string
): Promise<boolean> {
  if (user.role === 'admin' || user.role === 'printer') {
    const row = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM students WHERE id = ? AND school_id = ? LIMIT 1`,
      studentId,
      user.schoolId
    );
    return Boolean(row);
  }
  const row = await queryOne<{ id: string }>(
    db,
    `SELECT se.id
     FROM student_enrollments se
     JOIN teacher_assignments ta ON ta.section_id = se.section_id
     WHERE se.student_id = ? AND se.session_id = ? AND ta.teacher_id = ?
     LIMIT 1`,
    studentId,
    sessionId,
    user.id
  );
  return Boolean(row);
}

photosRouter.post('/upload', requireAuth, requireRole('admin', 'teacher'), async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const parsed = UploadPhotoSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Invalid photo upload payload.' }, 400);
    }

    const db = c.env.DB;
    const user = c.get('authUser')!;
    const sessionId = parsed.data.sessionId || (await getActiveSession(db, user.schoolId)).id;

    if (!(await userCanAccessStudent(db, user, parsed.data.studentId, sessionId))) {
      return c.json({ error: 'You are not authorized to upload photos for this student.' }, 403);
    }

    const { base64, byteLength, mimeType, ext } = parseDataUrl(parsed.data.dataUrl);
    const existing = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM student_photos WHERE student_id = ? AND session_id = ? AND role = ? LIMIT 1`,
      parsed.data.studentId,
      sessionId,
      parsed.data.role
    );

    const photoId = existing?.id || newId();
    const storagePath = `${user.schoolId}/${parsed.data.studentId}/${photoId}.${ext}`;
    const now = nowIso();

    const metaStmt = existing
      ? stmt(
          db,
          `UPDATE student_photos
           SET storage_path = ?, mime_type = ?, file_size = ?, width = ?, height = ?,
               quality_status = ?, quality_warnings = ?, confirmed = ?, uploaded_by = ?, updated_at = ?
           WHERE id = ?`,
          storagePath,
          mimeType,
          byteLength,
          parsed.data.width,
          parsed.data.height,
          parsed.data.qualityStatus,
          JSON.stringify(parsed.data.qualityWarnings),
          parsed.data.confirmed ? 1 : 0,
          user.id,
          now,
          photoId
        )
      : stmt(
          db,
          `INSERT INTO student_photos
           (id, school_id, student_id, session_id, role, storage_path, mime_type, file_size,
            width, height, quality_status, quality_warnings, confirmed, uploaded_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          photoId,
          user.schoolId,
          parsed.data.studentId,
          sessionId,
          parsed.data.role,
          storagePath,
          mimeType,
          byteLength,
          parsed.data.width,
          parsed.data.height,
          parsed.data.qualityStatus,
          JSON.stringify(parsed.data.qualityWarnings),
          parsed.data.confirmed ? 1 : 0,
          user.id,
          now,
          now
        );

    const blobStmt = stmt(
      db,
      `INSERT INTO photo_blobs (storage_path, mime_type, data_base64, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(storage_path) DO UPDATE SET mime_type = excluded.mime_type, data_base64 = excluded.data_base64, updated_at = excluded.updated_at`,
      storagePath,
      mimeType,
      base64,
      now
    );

    await db.batch([metaStmt, blobStmt]);

    await logActivity(db, {
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      action: 'photo_uploaded',
      entityType: 'student_photo',
      entityId: photoId,
      metadata: { role: parsed.data.role, sizeBytes: byteLength },
    });

    return c.json({
      id: photoId,
      role: parsed.data.role,
      url: `/api/photos/${photoId}`,
      mimeType,
      fileSize: byteLength,
      width: parsed.data.width,
      height: parsed.data.height,
      qualityStatus: parsed.data.qualityStatus,
      qualityWarnings: parsed.data.qualityWarnings,
      confirmed: parsed.data.confirmed,
      updatedAt: now,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Photo upload failed: ${msg}` }, 400);
  }
});

photosRouter.get('/:id', requireAuth, async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const photo = await queryOne<{
    id: string;
    school_id: string;
    student_id: string;
    session_id: string;
    storage_path: string;
    mime_type: string;
  }>(
    db,
    `SELECT id, school_id, student_id, session_id, storage_path, mime_type
     FROM student_photos WHERE id = ? LIMIT 1`,
    String(c.req.param('id'))
  );

  if (!photo || photo.school_id !== user.schoolId) {
    return c.json({ error: 'Photograph not found.' }, 404);
  }

  if (!(await userCanAccessStudent(db, user, photo.student_id, photo.session_id))) {
    return c.json({ error: 'Access denied.' }, 403);
  }

  const blob = await queryOne<{ data_base64: string; mime_type: string }>(
    db,
    `SELECT data_base64, mime_type FROM photo_blobs WHERE storage_path = ? LIMIT 1`,
    photo.storage_path
  );

  if (!blob) {
    return c.json({ error: 'Photograph file missing from private storage.' }, 404);
  }

  const bytes = Buffer.from(blob.data_base64, 'base64');
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': blob.mime_type || photo.mime_type,
      'Cache-Control': 'private, max-age=3600',
    },
  });
});

photosRouter.delete('/:id', requireAuth, requireRole('admin', 'teacher'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const photo = await queryOne<{
    id: string;
    school_id: string;
    student_id: string;
    session_id: string;
    storage_path: string;
  }>(
    db,
    `SELECT id, school_id, student_id, session_id, storage_path FROM student_photos WHERE id = ? LIMIT 1`,
    String(c.req.param('id'))
  );

  if (!photo || photo.school_id !== user.schoolId) {
    return c.json({ error: 'Photograph not found.' }, 404);
  }

  if (!(await userCanAccessStudent(db, user, photo.student_id, photo.session_id))) {
    return c.json({ error: 'Access denied.' }, 403);
  }

  await db.batch([
    stmt(db, `DELETE FROM student_photos WHERE id = ?`, photo.id),
    stmt(db, `DELETE FROM photo_blobs WHERE storage_path = ?`, photo.storage_path),
  ]);
  return c.json({ success: true });
});
