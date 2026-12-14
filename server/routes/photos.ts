import { Router } from 'express';
import { z } from 'zod';
import { db, newId, nowIso, withTransaction } from '../db';
import { AuthenticatedRequest, rateLimit, requireAuth, requireRole } from '../auth';
import { parseDataUrlToBuffer, readPrivatePhotoFile, savePrivatePhotoFile } from '../storage';
import { getActiveSession, logActivity } from '../helpers';

export const photosRouter = Router();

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

function userCanAccessStudent(user: NonNullable<AuthenticatedRequest['authUser']>, studentId: string, sessionId: string): boolean {
  if (user.role === 'admin' || user.role === 'printer') {
    const row = db
      .prepare(`SELECT id FROM students WHERE id = ? AND school_id = ? LIMIT 1`)
      .get(studentId, user.schoolId);
    return Boolean(row);
  }
  // Teacher: must be assigned to the student's enrolled section
  const row = db
    .prepare(
      `SELECT se.id
       FROM student_enrollments se
       JOIN teacher_assignments ta ON ta.section_id = se.section_id
       WHERE se.student_id = ? AND se.session_id = ? AND ta.teacher_id = ?
       LIMIT 1`
    )
    .get(studentId, sessionId, user.id);
  return Boolean(row);
}

photosRouter.post(
  '/upload',
  requireAuth,
  requireRole('admin', 'teacher'),
  rateLimit(60, 60_000),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = UploadPhotoSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid photo upload payload.' });
        return;
      }

      const user = req.authUser!;
      const sessionId = parsed.data.sessionId || getActiveSession(user.schoolId).id;

      if (!userCanAccessStudent(user, parsed.data.studentId, sessionId)) {
        res.status(403).json({ error: 'You are not authorized to upload photos for this student.' });
        return;
      }

      const { buffer, mimeType, ext } = parseDataUrlToBuffer(parsed.data.dataUrl);
      const existing = db
        .prepare(
          `SELECT id FROM student_photos WHERE student_id = ? AND session_id = ? AND role = ? LIMIT 1`
        )
        .get(parsed.data.studentId, sessionId, parsed.data.role) as { id: string } | undefined;

      const photoId = existing?.id || newId();
      const storagePath = await savePrivatePhotoFile({
        schoolId: user.schoolId,
        studentId: parsed.data.studentId,
        photoId,
        buffer,
        mimeType,
        ext,
      });

      const now = nowIso();
      withTransaction(() => {
        if (existing) {
          db.prepare(
            `UPDATE student_photos
             SET storage_path = ?, mime_type = ?, file_size = ?, width = ?, height = ?,
                 quality_status = ?, quality_warnings = ?, confirmed = ?, uploaded_by = ?, updated_at = ?
             WHERE id = ?`
          ).run(
            storagePath,
            mimeType,
            buffer.byteLength,
            parsed.data.width,
            parsed.data.height,
            parsed.data.qualityStatus,
            JSON.stringify(parsed.data.qualityWarnings),
            parsed.data.confirmed ? 1 : 0,
            user.id,
            now,
            photoId
          );
        } else {
          db.prepare(
            `INSERT INTO student_photos
             (id, school_id, student_id, session_id, role, storage_path, mime_type, file_size,
              width, height, quality_status, quality_warnings, confirmed, uploaded_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            photoId,
            user.schoolId,
            parsed.data.studentId,
            sessionId,
            parsed.data.role,
            storagePath,
            mimeType,
            buffer.byteLength,
            parsed.data.width,
            parsed.data.height,
            parsed.data.qualityStatus,
            JSON.stringify(parsed.data.qualityWarnings),
            parsed.data.confirmed ? 1 : 0,
            user.id,
            now,
            now
          );
        }
      });

      logActivity({
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: user.role,
        action: 'photo_uploaded',
        entityType: 'student_photo',
        entityId: photoId,
        metadata: { role: parsed.data.role, sizeBytes: buffer.byteLength },
      });

      res.json({
        id: photoId,
        role: parsed.data.role,
        url: `/api/photos/${photoId}`,
        mimeType,
        fileSize: buffer.byteLength,
        width: parsed.data.width,
        height: parsed.data.height,
        qualityStatus: parsed.data.qualityStatus,
        qualityWarnings: parsed.data.qualityWarnings,
        confirmed: parsed.data.confirmed,
        updatedAt: now,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(400).json({ error: `Photo upload failed: ${msg}` });
    }
  }
);

photosRouter.get('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const photo = db
    .prepare(
      `SELECT id, school_id, student_id, session_id, storage_path, mime_type
       FROM student_photos WHERE id = ? LIMIT 1`
    )
    .get(String(req.params.id)) as
    | {
        id: string;
        school_id: string;
        student_id: string;
        session_id: string;
        storage_path: string;
        mime_type: string;
      }
    | undefined;

  if (!photo || photo.school_id !== user.schoolId) {
    res.status(404).json({ error: 'Photograph not found.' });
    return;
  }

  if (!userCanAccessStudent(user, photo.student_id, photo.session_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const buffer = await readPrivatePhotoFile(photo.storage_path);
  if (!buffer) {
    res.status(404).json({ error: 'Photograph file missing from private storage.' });
    return;
  }

  res.setHeader('Content-Type', photo.mime_type);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(buffer);
});

photosRouter.delete('/:id', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const photo = db
    .prepare(`SELECT id, school_id, student_id, session_id FROM student_photos WHERE id = ? LIMIT 1`)
    .get(String(req.params.id)) as
    | { id: string; school_id: string; student_id: string; session_id: string }
    | undefined;

  if (!photo || photo.school_id !== user.schoolId) {
    res.status(404).json({ error: 'Photograph not found.' });
    return;
  }

  if (!userCanAccessStudent(user, photo.student_id, photo.session_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  db.prepare(`DELETE FROM student_photos WHERE id = ?`).run(photo.id);
  res.json({ success: true });
});
