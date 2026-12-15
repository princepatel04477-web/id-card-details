import crypto from 'node:crypto';
import { Hono } from 'hono';
import QRCode from 'qrcode';
import { z } from 'zod';
import { CreateClassSectionSchema, CreateTeacherSchema } from '../../../src/shared/validation';
import type { DashboardStats, SchoolClassSection, TeacherSummary } from '../../../src/shared/types';
import { hashPassword, hashToken, requireAuth, requireRole } from '../_lib/auth';
import { execute, newId, nowIso, queryAll, queryOne, stmt } from '../_lib/db';
import { getActiveSession, hydrateSubmissionViews, logActivity, type RawSubmissionRow } from '../_lib/helpers';
import type { AppEnv, D1Database, D1PreparedStatement } from '../_lib/types';

export const adminRouter = new Hono<AppEnv>();

async function getPublicBaseUrl(
  db: D1Database,
  requestUrl: string,
  envAppUrl: string | undefined,
  schoolId: string
): Promise<{ url: string; isLocalhost: boolean }> {
  const settings = await queryOne<{ public_app_url: string }>(
    db,
    `SELECT public_app_url FROM school_settings WHERE school_id = ? LIMIT 1`,
    schoolId
  );

  const origin = new URL(requestUrl).origin;
  const rawUrl = (settings?.public_app_url || envAppUrl || origin).replace(/\/+$/, '');
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(rawUrl);
  return { url: rawUrl, isLocalhost };
}

async function generateQrDataUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, { type: 'svg', width: 220, margin: 2 });
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

adminRouter.get('/dashboard', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const active = await getActiveSession(db, user.schoolId);
  const sessionId = c.req.query('sessionId') || active.id;
  const sessionRow = await queryOne<{ id: string; name: string }>(
    db,
    `SELECT id, name FROM academic_sessions WHERE id = ? AND school_id = ? LIMIT 1`,
    sessionId,
    user.schoolId
  );
  const targetSession = sessionRow || active;

  const counts =
    (await queryOne<Record<string, number>>(
      db,
      `SELECT
         COUNT(*) AS totalStudents,
         SUM(CASE WHEN status IN ('submitted','under_review','correction_required','resubmitted','approved','ready_to_print','printed','delivered') THEN 1 ELSE 0 END) AS submittedForms,
         SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS incompleteDrafts,
         SUM(CASE WHEN status IN ('submitted','under_review','resubmitted') THEN 1 ELSE 0 END) AS awaitingApproval,
         SUM(CASE WHEN status IN ('approved','ready_to_print','printed','delivered') THEN 1 ELSE 0 END) AS approvedStudents,
         SUM(CASE WHEN status = 'correction_required' THEN 1 ELSE 0 END) AS correctionRequests,
         SUM(CASE WHEN status IN ('approved','ready_to_print') THEN 1 ELSE 0 END) AS readyToPrint,
         SUM(CASE WHEN status = 'printed' THEN 1 ELSE 0 END) AS printedCards,
         SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS deliveredCards
       FROM submissions
       WHERE school_id = ? AND session_id = ?`,
      user.schoolId,
      targetSession.id
    )) || {};

  const teacherRow = await queryOne<{ cnt: number }>(
    db,
    `SELECT COUNT(*) AS cnt FROM user_roles ur JOIN profiles p ON p.id = ur.profile_id
     WHERE ur.school_id = ? AND ur.role = 'teacher' AND p.is_active = 1`,
    user.schoolId
  );
  const teacherCount = teacherRow?.cnt || 0;

  const missingPhotosRow = await queryOne<{ cnt: number }>(
    db,
    `SELECT COUNT(*) AS cnt FROM submissions sub
     WHERE sub.school_id = ? AND sub.session_id = ?
       AND NOT EXISTS (
         SELECT 1 FROM student_photos sp
         WHERE sp.student_id = sub.student_id AND sp.session_id = sub.session_id AND sp.role = 'student'
       )`,
    user.schoolId,
    targetSession.id
  );
  const missingPhotos = missingPhotosRow?.cnt || 0;

  const totalStudents = counts.totalStudents || 0;
  const approvedStudents = counts.approvedStudents || 0;
  const pendingForms = counts.incompleteDrafts || 0;
  const completionPercentage = totalStudents > 0 ? Math.round((approvedStudents / totalStudents) * 100) : 0;

  const classRows = await queryAll<{
    sectionId: string;
    classSection: string;
    expected: number;
    total: number;
    submitted: number;
    approved: number;
    corrections: number;
    pending: number;
  }>(
    db,
    `SELECT sec.id AS sectionId, (c.name || '-' || sec.name) AS classSection, sec.expected_count AS expected,
            COUNT(sub.id) AS total,
            SUM(CASE WHEN sub.status IN ('submitted','under_review','resubmitted','approved','ready_to_print','printed','delivered') THEN 1 ELSE 0 END) AS submitted,
            SUM(CASE WHEN sub.status IN ('approved','ready_to_print','printed','delivered') THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN sub.status = 'correction_required' THEN 1 ELSE 0 END) AS corrections,
            SUM(CASE WHEN sub.status = 'draft' THEN 1 ELSE 0 END) AS pending
     FROM sections sec
     JOIN classes c ON c.id = sec.class_id
     LEFT JOIN submissions sub ON sub.section_id = sec.id AND sub.session_id = sec.session_id
     WHERE sec.school_id = ? AND sec.session_id = ?
     GROUP BY sec.id
     ORDER BY c.display_order ASC, sec.name ASC`,
    user.schoolId,
    targetSession.id
  );

  const classProgress = classRows.map((r) => ({
    ...r,
    percentage: r.total > 0 ? Math.round(((r.approved || 0) / r.total) * 100) : 0,
  }));

  const recentRows = await queryAll<RawSubmissionRow>(
    db,
    `SELECT sub.id AS submission_id, sub.student_id, sub.enrollment_id, sub.session_id,
            ase.name AS session_name, sub.section_id, c.name AS class_name, sec.name AS section_name,
            st.admission_number, se.roll_number, st.full_name AS student_name,
            st.date_of_birth, st.blood_group, se.mode_of_transport,
            se.address_line1, se.address_line2, se.city, se.state, se.pincode,
            sub.status, sub.needs_reapproval, sub.receipt_number, sub.client_submission_id,
            sub.submitted_at, sub.reviewed_at, sub.approved_at, sub.updated_at
     FROM submissions sub
     JOIN students st ON st.id = sub.student_id
     JOIN student_enrollments se ON se.id = sub.enrollment_id
     JOIN academic_sessions ase ON ase.id = sub.session_id
     LEFT JOIN sections sec ON sec.id = sub.section_id
     LEFT JOIN classes c ON c.id = sec.class_id
     WHERE sub.school_id = ? AND sub.session_id = ? AND sub.status != 'draft'
     ORDER BY sub.updated_at DESC
     LIMIT 6`,
    user.schoolId,
    targetSession.id
  );

  const queueRows = await queryAll<RawSubmissionRow>(
    db,
    `SELECT sub.id AS submission_id, sub.student_id, sub.enrollment_id, sub.session_id,
            ase.name AS session_name, sub.section_id, c.name AS class_name, sec.name AS section_name,
            st.admission_number, se.roll_number, st.full_name AS student_name,
            st.date_of_birth, st.blood_group, se.mode_of_transport,
            se.address_line1, se.address_line2, se.city, se.state, se.pincode,
            sub.status, sub.needs_reapproval, sub.receipt_number, sub.client_submission_id,
            sub.submitted_at, sub.reviewed_at, sub.approved_at, sub.updated_at
     FROM submissions sub
     JOIN students st ON st.id = sub.student_id
     JOIN student_enrollments se ON se.id = sub.enrollment_id
     JOIN academic_sessions ase ON ase.id = sub.session_id
     LEFT JOIN sections sec ON sec.id = sub.section_id
     LEFT JOIN classes c ON c.id = sec.class_id
     WHERE sub.school_id = ? AND sub.session_id = ? AND sub.status IN ('submitted', 'under_review', 'resubmitted')
     ORDER BY sub.submitted_at ASC
     LIMIT 8`,
    user.schoolId,
    targetSession.id
  );

  const activityRows = await queryAll<{
    id: string;
    actorRole: string | null;
    actorName: string | null;
    action: string;
    entityType: string;
    entityId: string;
    metadata: string;
    createdAt: string;
  }>(
    db,
    `SELECT al.id, al.actor_role AS actorRole, p.full_name AS actorName, al.action,
            al.entity_type AS entityType, al.entity_id AS entityId, al.metadata, al.created_at AS createdAt
     FROM activity_logs al
     LEFT JOIN profiles p ON p.id = al.actor_id
     WHERE al.school_id = ?
     ORDER BY al.created_at DESC
     LIMIT 10`,
    user.schoolId
  );

  const missingDataAlerts: DashboardStats['missingDataAlerts'] = [];
  if (missingPhotos > 0) {
    missingDataAlerts.push({
      type: 'missing_photos',
      count: missingPhotos,
      message: `${missingPhotos} student(s) are missing their passport photograph.`,
      filterKey: 'missingPhoto=true',
    });
  }
  if ((counts.correctionRequests || 0) > 0) {
    missingDataAlerts.push({
      type: 'corrections',
      count: counts.correctionRequests || 0,
      message: `${counts.correctionRequests} submission(s) have open correction requests.`,
      filterKey: 'status=correction_required',
    });
  }

  const stats: DashboardStats = {
    sessionId: targetSession.id,
    sessionName: targetSession.name,
    totalStudents,
    totalTeachers: teacherCount,
    submittedForms: counts.submittedForms || 0,
    pendingForms,
    incompleteDrafts: counts.incompleteDrafts || 0,
    awaitingApproval: counts.awaitingApproval || 0,
    approvedStudents,
    correctionRequests: counts.correctionRequests || 0,
    missingPhotographs: missingPhotos,
    readyToPrint: counts.readyToPrint || 0,
    printedCards: counts.printedCards || 0,
    deliveredCards: counts.deliveredCards || 0,
    completionPercentage,
    classProgress,
    recentSubmissions: await hydrateSubmissionViews(db, recentRows),
    pendingApprovalQueue: await hydrateSubmissionViews(db, queueRows),
    recentActivity: activityRows.map((a) => ({
      ...a,
      metadata: JSON.parse(a.metadata || '{}'),
    })),
    missingDataAlerts,
  };

  return c.json(stats);
});

adminRouter.get('/sessions', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const rows = await queryAll<Record<string, unknown>>(
    c.env.DB,
    `SELECT id, school_id AS schoolId, name, start_date AS startDate, end_date AS endDate,
            is_active AS isActive, is_archived AS isArchived, created_at AS createdAt
     FROM academic_sessions WHERE school_id = ? ORDER BY name DESC`,
    user.schoolId
  );

  return c.json(
    rows.map((r) => ({
      ...r,
      isActive: Boolean(r.isActive),
      isArchived: Boolean(r.isArchived),
    }))
  );
});

adminRouter.post('/sessions', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  const body = await c.req.json().catch(() => ({}));
  const schema = z.object({
    name: z.string().trim().min(4).max(20),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    setActive: z.boolean().default(false),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid session data.' }, 400);
  }

  const db = c.env.DB;
  const id = newId();
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  if (parsed.data.setActive) {
    stmts.push(stmt(db, `UPDATE academic_sessions SET is_active = 0 WHERE school_id = ?`, user.schoolId));
  }
  stmts.push(
    stmt(
      db,
      `INSERT INTO academic_sessions (id, school_id, name, start_date, end_date, is_active, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      id,
      user.schoolId,
      parsed.data.name,
      parsed.data.startDate || null,
      parsed.data.endDate || null,
      parsed.data.setActive ? 1 : 0,
      now,
      now
    )
  );
  await db.batch(stmts);

  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'session_created',
    entityType: 'academic_session',
    entityId: id,
    metadata: { name: parsed.data.name },
  });

  return c.json({ success: true, id });
});

adminRouter.post('/sessions/:id/activate', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const id = String(c.req.param('id'));
  await db.batch([
    stmt(db, `UPDATE academic_sessions SET is_active = 0 WHERE school_id = ?`, user.schoolId),
    stmt(
      db,
      `UPDATE academic_sessions SET is_active = 1, is_archived = 0, updated_at = ? WHERE id = ? AND school_id = ?`,
      nowIso(),
      id,
      user.schoolId
    ),
  ]);
  return c.json({ success: true });
});

adminRouter.post('/sessions/:id/archive', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  await execute(
    c.env.DB,
    `UPDATE academic_sessions SET is_archived = 1, is_active = 0, updated_at = ? WHERE id = ? AND school_id = ?`,
    nowIso(),
    String(c.req.param('id')),
    user.schoolId
  );
  return c.json({ success: true });
});

adminRouter.post('/sessions/promote', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const body = await c.req.json().catch(() => ({}));
  const schema = z.object({
    fromSessionId: z.string().min(1),
    toSessionId: z.string().min(1),
    dryRun: z.boolean().default(true),
    studentIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid promotion request.' }, 400);
  }

  const enrollments = await queryAll<Record<string, unknown>>(
    db,
    `SELECT se.id, se.student_id, se.section_id, se.roll_number, se.mode_of_transport,
            se.address_line1, se.address_line2, se.city, se.state, se.pincode,
            st.full_name, st.admission_number, c.name AS class_name, c.display_order, sec.name AS section_name
     FROM student_enrollments se
     JOIN students st ON st.id = se.student_id
     LEFT JOIN sections sec ON sec.id = se.section_id
     LEFT JOIN classes c ON c.id = sec.class_id
     WHERE se.school_id = ? AND se.session_id = ? AND se.status = 'active'`,
    user.schoolId,
    parsed.data.fromSessionId
  );

  const filtered = parsed.data.studentIds
    ? enrollments.filter((e) => parsed.data.studentIds!.includes(String(e.student_id)))
    : enrollments;

  const classes = await queryAll<{ id: string; name: string; display_order: number }>(
    db,
    `SELECT id, name, display_order FROM classes WHERE school_id = ? ORDER BY display_order ASC`,
    user.schoolId
  );

  const preview = filtered.map((e) => {
    const curIdx = classes.findIndex((cls) => cls.name === e.class_name);
    const nextClass = curIdx >= 0 && curIdx + 1 < classes.length ? classes[curIdx + 1] : null;
    return {
      studentId: String(e.student_id),
      admissionNumber: String(e.admission_number),
      studentName: String(e.full_name),
      fromClass: `${e.class_name || ''}-${e.section_name || ''}`,
      toClass: nextClass ? `${nextClass.name}-${e.section_name || 'A'}` : 'Graduated / Alumni',
      nextClassId: nextClass?.id || null,
      sectionName: String(e.section_name || 'A'),
    };
  });

  if (parsed.data.dryRun) {
    return c.json({ dryRun: true, count: preview.length, preview });
  }

  const now = nowIso();
  let promotedCount = 0;
  for (let i = 0; i < filtered.length; i++) {
    const e = filtered[i];
    const p = preview[i];
    if (!p.nextClassId) continue;

    let targetSec = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM sections WHERE class_id = ? AND session_id = ? AND name = ? LIMIT 1`,
      p.nextClassId,
      parsed.data.toSessionId,
      p.sectionName
    );
    if (!targetSec) {
      const sid = newId();
      await execute(
        db,
        `INSERT INTO sections (id, school_id, class_id, session_id, name, expected_count, submissions_open, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 40, 1, ?, ?)`,
        sid,
        user.schoolId,
        p.nextClassId,
        parsed.data.toSessionId,
        p.sectionName,
        now,
        now
      );
      targetSec = { id: sid };
    }

    const existingTarget = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM student_enrollments WHERE student_id = ? AND session_id = ? LIMIT 1`,
      String(e.student_id),
      parsed.data.toSessionId
    );
    if (existingTarget) continue;

    const newEnrId = newId();
    await db.batch([
      stmt(
        db,
        `INSERT INTO student_enrollments
         (id, school_id, student_id, session_id, section_id, roll_number, mode_of_transport,
          address_line1, address_line2, city, state, pincode, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        newEnrId,
        user.schoolId,
        String(e.student_id),
        parsed.data.toSessionId,
        targetSec.id,
        String(e.roll_number || ''),
        String(e.mode_of_transport || ''),
        String(e.address_line1 || ''),
        String(e.address_line2 || ''),
        String(e.city || ''),
        String(e.state || ''),
        String(e.pincode || ''),
        now,
        now
      ),
      stmt(
        db,
        `INSERT INTO submissions (id, school_id, student_id, enrollment_id, session_id, section_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
        newId(),
        user.schoolId,
        String(e.student_id),
        newEnrId,
        parsed.data.toSessionId,
        targetSec.id,
        now,
        now
      ),
    ]);

    promotedCount++;
  }

  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'students_promoted',
    entityType: 'academic_session',
    entityId: parsed.data.toSessionId,
    metadata: { promotedCount },
  });

  return c.json({ dryRun: false, promotedCount });
});

adminRouter.get('/classes', requireAuth, async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const sessionId = c.req.query('sessionId') || (await getActiveSession(db, user.schoolId)).id;

  const rows = await queryAll<Record<string, unknown>>(
    db,
    `SELECT sec.id AS sectionId, sec.school_id AS schoolId, c.id AS classId, c.name AS className,
            c.display_order AS displayOrder, sec.name AS sectionName, sec.session_id AS sessionId,
            ase.name AS sessionName, sec.expected_count AS expectedCount,
            sec.submission_deadline AS submissionDeadline, sec.submissions_open AS submissionsOpen,
            COUNT(sub.id) AS total,
            SUM(CASE WHEN sub.status = 'draft' THEN 1 ELSE 0 END) AS drafts,
            SUM(CASE WHEN sub.status IN ('submitted','under_review','resubmitted') THEN 1 ELSE 0 END) AS submitted,
            SUM(CASE WHEN sub.status = 'correction_required' THEN 1 ELSE 0 END) AS corrections,
            SUM(CASE WHEN sub.status IN ('approved','ready_to_print') THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN sub.status = 'printed' THEN 1 ELSE 0 END) AS printed,
            SUM(CASE WHEN sub.status = 'delivered' THEN 1 ELSE 0 END) AS delivered
     FROM sections sec
     JOIN classes c ON c.id = sec.class_id
     JOIN academic_sessions ase ON ase.id = sec.session_id
     LEFT JOIN submissions sub ON sub.section_id = sec.id AND sub.session_id = sec.session_id
     WHERE sec.school_id = ? AND sec.session_id = ?
     GROUP BY sec.id
     ORDER BY c.display_order ASC, sec.name ASC`,
    user.schoolId,
    sessionId
  );

  const assignments = await queryAll<{ sectionId: string; id: string; fullName: string; email: string }>(
    db,
    `SELECT ta.section_id AS sectionId, p.id, p.full_name AS fullName, p.email
     FROM teacher_assignments ta
     JOIN profiles p ON p.id = ta.teacher_id
     WHERE ta.school_id = ? AND ta.session_id = ?`,
    user.schoolId,
    sessionId
  );

  const teacherMap = new Map<string, Array<{ id: string; fullName: string; email: string }>>();
  for (const a of assignments) {
    const list = teacherMap.get(a.sectionId) || [];
    list.push({ id: a.id, fullName: a.fullName, email: a.email });
    teacherMap.set(a.sectionId, list);
  }

  const result: SchoolClassSection[] = rows.map((r) => ({
    id: String(r.sectionId),
    schoolId: String(r.schoolId),
    classId: String(r.classId),
    className: String(r.className),
    displayOrder: Number(r.displayOrder || 0),
    sectionId: String(r.sectionId),
    sectionName: String(r.sectionName),
    sessionId: String(r.sessionId),
    sessionName: String(r.sessionName),
    expectedCount: Number(r.expectedCount || 0),
    submissionDeadline: (r.submissionDeadline as string | null) || null,
    submissionsOpen: Boolean(r.submissionsOpen),
    teachers: teacherMap.get(String(r.sectionId)) || [],
    stats: {
      total: Number(r.total || 0),
      drafts: Number(r.drafts || 0),
      submitted: Number(r.submitted || 0),
      pending: Number(r.drafts || 0),
      corrections: Number(r.corrections || 0),
      approved: Number(r.approved || 0),
      printed: Number(r.printed || 0),
      delivered: Number(r.delivered || 0),
    },
  }));

  return c.json(result);
});

adminRouter.post('/classes', requireAuth, requireRole('admin'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateClassSectionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid class data.' }, 400);
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const now = nowIso();

  let cls = await queryOne<{ id: string }>(
    db,
    `SELECT id FROM classes WHERE school_id = ? AND lower(name) = lower(?) LIMIT 1`,
    user.schoolId,
    parsed.data.className
  );
  if (!cls) {
    const cid = newId();
    await execute(
      db,
      `INSERT INTO classes (id, school_id, name, display_order, created_at) VALUES (?, ?, ?, ?, ?)`,
      cid,
      user.schoolId,
      parsed.data.className,
      parsed.data.displayOrder,
      now
    );
    cls = { id: cid };
  }

  const existingSec = await queryOne<{ id: string }>(
    db,
    `SELECT id FROM sections WHERE class_id = ? AND session_id = ? AND lower(name) = lower(?) LIMIT 1`,
    cls.id,
    parsed.data.sessionId,
    parsed.data.sectionName
  );

  let sectionId = '';
  const stmts: D1PreparedStatement[] = [];
  if (existingSec) {
    sectionId = existingSec.id;
    stmts.push(
      stmt(
        db,
        `UPDATE sections SET expected_count = ?, submission_deadline = ?, submissions_open = ?, updated_at = ? WHERE id = ?`,
        parsed.data.expectedCount,
        parsed.data.submissionDeadline || null,
        parsed.data.submissionsOpen ? 1 : 0,
        now,
        sectionId
      )
    );
  } else {
    sectionId = newId();
    stmts.push(
      stmt(
        db,
        `INSERT INTO sections (id, school_id, class_id, session_id, name, expected_count, submission_deadline, submissions_open, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        sectionId,
        user.schoolId,
        cls.id,
        parsed.data.sessionId,
        parsed.data.sectionName.toUpperCase(),
        parsed.data.expectedCount,
        parsed.data.submissionDeadline || null,
        parsed.data.submissionsOpen ? 1 : 0,
        now,
        now
      )
    );
  }

  if (parsed.data.teacherIds.length > 0) {
    stmts.push(stmt(db, `DELETE FROM teacher_assignments WHERE section_id = ?`, sectionId));
    for (const tid of parsed.data.teacherIds) {
      stmts.push(
        stmt(
          db,
          `INSERT INTO teacher_assignments (id, school_id, teacher_id, section_id, session_id, assigned_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          newId(),
          user.schoolId,
          tid,
          sectionId,
          parsed.data.sessionId,
          now
        )
      );
    }
  }

  await db.batch(stmts);
  await logActivity(db, {
    schoolId: user.schoolId,
    actorId: user.id,
    actorRole: user.role,
    action: 'class_section_saved',
    entityType: 'section',
    entityId: sectionId,
  });

  return c.json({ success: true, sectionId });
});

adminRouter.get('/teachers', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const teachers = await queryAll<{
    id: string;
    fullName: string;
    email: string;
    mobile: string;
    isActive: number;
    lastActiveAt: string | null;
  }>(
    db,
    `SELECT p.id, p.full_name AS fullName, p.email, p.mobile, p.is_active AS isActive, p.last_active_at AS lastActiveAt
     FROM profiles p
     JOIN user_roles ur ON ur.profile_id = p.id
     WHERE p.school_id = ? AND ur.role = 'teacher'
     ORDER BY p.full_name ASC`,
    user.schoolId
  );

  const result: TeacherSummary[] = await Promise.all(
    teachers.map(async (t) => {
      const sections = await queryAll<TeacherSummary['assignedSections'][number]>(
        db,
        `SELECT sec.id AS sectionId, (c.name || '-' || sec.name) AS classSection,
                COUNT(sub.id) AS totalStudents,
                SUM(CASE WHEN sub.status != 'draft' THEN 1 ELSE 0 END) AS submittedCount
         FROM teacher_assignments ta
         JOIN sections sec ON sec.id = ta.section_id
         JOIN classes c ON c.id = sec.class_id
         LEFT JOIN submissions sub ON sub.section_id = sec.id
         WHERE ta.teacher_id = ?
         GROUP BY sec.id`,
        t.id
      );

      const inv = await queryOne<{ id: string; expiresAt: string; createdAt: string }>(
        db,
        `SELECT id, expires_at AS expiresAt, created_at AS createdAt
         FROM teacher_invitations
         WHERE teacher_id = ? AND revoked_at IS NULL AND accepted_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        t.id
      );

      return {
        id: t.id,
        fullName: t.fullName,
        email: t.email,
        mobile: t.mobile,
        isActive: Boolean(t.isActive),
        lastActiveAt: t.lastActiveAt,
        assignedSections: sections,
        activeInvitation: inv || null,
      };
    })
  );

  return c.json(result);
});

adminRouter.post('/teachers', requireAuth, requireRole('admin'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = CreateTeacherSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid teacher data.' }, 400);
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const activeSession = await getActiveSession(db, user.schoolId);
  const now = nowIso();
  const teacherId = newId();
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    const stmts: D1PreparedStatement[] = [
      stmt(
        db,
        `INSERT INTO profiles (id, school_id, full_name, email, mobile, password_hash, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        teacherId,
        user.schoolId,
        parsed.data.fullName,
        parsed.data.email.toLowerCase(),
        parsed.data.mobile,
        hashPassword(crypto.randomBytes(16).toString('hex')),
        now,
        now
      ),
      stmt(
        db,
        `INSERT INTO user_roles (id, profile_id, school_id, role, created_at) VALUES (?, ?, ?, 'teacher', ?)`,
        newId(),
        teacherId,
        user.schoolId,
        now
      ),
      ...parsed.data.sectionIds.map((secId) =>
        stmt(
          db,
          `INSERT INTO teacher_assignments (id, school_id, teacher_id, section_id, session_id, assigned_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          newId(),
          user.schoolId,
          teacherId,
          secId,
          activeSession.id,
          now
        )
      ),
      stmt(
        db,
        `INSERT INTO teacher_invitations (id, school_id, teacher_id, token_hash, expires_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        newId(),
        user.schoolId,
        teacherId,
        hashToken(rawToken),
        expiresAt,
        user.id,
        now
      ),
    ];

    await db.batch(stmts);

    const { url, isLocalhost } = await getPublicBaseUrl(db, c.req.url, c.env.APP_URL, user.schoolId);
    const inviteUrl = `${url}/?invite=${rawToken}`;
    const qrDataUrl = await generateQrDataUrl(inviteUrl);

    await logActivity(db, {
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      action: 'teacher_created',
      entityType: 'profile',
      entityId: teacherId,
    });

    return c.json({ success: true, teacherId, inviteUrl, qrDataUrl, isLocalhost, expiresAt });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: msg.includes('UNIQUE') ? 'A user with this email already exists.' : msg }, 400);
  }
});

adminRouter.post('/teachers/:id/invite', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const teacherId = String(c.req.param('id'));
  const now = nowIso();
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await db.batch([
    stmt(
      db,
      `UPDATE teacher_invitations SET revoked_at = ? WHERE teacher_id = ? AND revoked_at IS NULL`,
      now,
      teacherId
    ),
    stmt(
      db,
      `INSERT INTO teacher_invitations (id, school_id, teacher_id, token_hash, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      user.schoolId,
      teacherId,
      hashToken(rawToken),
      expiresAt,
      user.id,
      now
    ),
  ]);

  const { url, isLocalhost } = await getPublicBaseUrl(db, c.req.url, c.env.APP_URL, user.schoolId);
  const inviteUrl = `${url}/?invite=${rawToken}`;
  const qrDataUrl = await generateQrDataUrl(inviteUrl);

  return c.json({ success: true, inviteUrl, qrDataUrl, isLocalhost, expiresAt });
});

adminRouter.post('/teachers/:id/revoke-invite', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  await execute(
    c.env.DB,
    `UPDATE teacher_invitations SET revoked_at = ? WHERE teacher_id = ? AND school_id = ? AND revoked_at IS NULL`,
    nowIso(),
    String(c.req.param('id')),
    user.schoolId
  );
  return c.json({ success: true });
});

adminRouter.patch('/teachers/:id', requireAuth, requireRole('admin'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const schema = z.object({
    isActive: z.boolean().optional(),
    sectionIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid update payload.' }, 400);
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const teacherId = String(c.req.param('id'));
  const activeSession = await getActiveSession(db, user.schoolId);
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];

  if (typeof parsed.data.isActive === 'boolean') {
    stmts.push(
      stmt(
        db,
        `UPDATE profiles SET is_active = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
        parsed.data.isActive ? 1 : 0,
        now,
        teacherId,
        user.schoolId
      )
    );
  }
  if (parsed.data.sectionIds) {
    stmts.push(
      stmt(
        db,
        `DELETE FROM teacher_assignments WHERE teacher_id = ? AND session_id = ?`,
        teacherId,
        activeSession.id
      ),
      ...parsed.data.sectionIds.map((secId) =>
        stmt(
          db,
          `INSERT INTO teacher_assignments (id, school_id, teacher_id, section_id, session_id, assigned_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          newId(),
          user.schoolId,
          teacherId,
          secId,
          activeSession.id,
          now
        )
      )
    );
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }
  return c.json({ success: true });
});

adminRouter.get('/settings', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  const row = await queryOne<Record<string, unknown>>(
    c.env.DB,
    `SELECT s.id AS schoolId, s.name AS schoolName, s.subtitle AS schoolSubtitle,
            ss.required_fields AS requiredFields, ss.retention_days AS retentionDays,
            ss.allow_ai_extraction AS allowAiExtraction, ss.public_app_url AS publicAppUrl
     FROM schools s
     JOIN school_settings ss ON ss.school_id = s.id
     WHERE s.id = ? LIMIT 1`,
    user.schoolId
  );

  if (!row) {
    return c.json({ error: 'Settings not found.' }, 404);
  }

  return c.json({
    schoolId: String(row.schoolId),
    schoolName: String(row.schoolName),
    schoolSubtitle: String(row.schoolSubtitle),
    requiredFields: JSON.parse(String(row.requiredFields || '[]')),
    retentionDays: Number(row.retentionDays || 365),
    allowAiExtraction: Boolean(row.allowAiExtraction),
    publicAppUrl: String(row.publicAppUrl || ''),
  });
});

adminRouter.put('/settings', requireAuth, requireRole('admin'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const schema = z.object({
    schoolName: z.string().trim().min(2).max(150),
    schoolSubtitle: z.string().trim().max(250).default(''),
    requiredFields: z.array(z.string()).default([]),
    retentionDays: z.number().int().min(30).max(3650).default(365),
    allowAiExtraction: z.boolean().default(false),
    publicAppUrl: z.string().trim().max(250).default(''),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' }, 400);
  }

  const db = c.env.DB;
  const user = c.get('authUser')!;
  const now = nowIso();
  await db.batch([
    stmt(
      db,
      `UPDATE schools SET name = ?, subtitle = ?, updated_at = ? WHERE id = ?`,
      parsed.data.schoolName,
      parsed.data.schoolSubtitle,
      now,
      user.schoolId
    ),
    stmt(
      db,
      `UPDATE school_settings
       SET required_fields = ?, retention_days = ?, allow_ai_extraction = ?, public_app_url = ?, updated_at = ?
       WHERE school_id = ?`,
      JSON.stringify(parsed.data.requiredFields),
      parsed.data.retentionDays,
      parsed.data.allowAiExtraction ? 1 : 0,
      parsed.data.publicAppUrl,
      now,
      user.schoolId
    ),
  ]);

  return c.json({ success: true });
});

adminRouter.get('/activity-logs', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  const rows = await queryAll<Record<string, unknown>>(
    c.env.DB,
    `SELECT al.id, al.actor_role AS actorRole, p.full_name AS actorName, al.action,
            al.entity_type AS entityType, al.entity_id AS entityId, al.metadata, al.created_at AS createdAt
     FROM activity_logs al
     LEFT JOIN profiles p ON p.id = al.actor_id
     WHERE al.school_id = ?
     ORDER BY al.created_at DESC
     LIMIT 100`,
    user.schoolId
  );

  return c.json(
    rows.map((r) => ({
      ...r,
      metadata: JSON.parse(String(r.metadata || '{}')),
    }))
  );
});

adminRouter.post('/migrate-legacy', requireAuth, requireRole('admin'), async (c) => {
  const db = c.env.DB;
  const user = c.get('authUser')!;
  const body = (await c.req.json().catch(() => ({}))) as { dryRun?: boolean; records?: Array<Record<string, unknown>> };
  const dryRun = body.dryRun !== false;
  const legacyRecords: Array<Record<string, unknown>> = Array.isArray(body.records) ? body.records : [];

  if (dryRun) {
    return c.json({
      dryRun: true,
      sourceFileFound: false,
      totalLegacyRecords: legacyRecords.length,
      sampleNames: legacyRecords.slice(0, 5).map((r) => String(r.studentName || 'Unnamed')),
    });
  }

  const session = await getActiveSession(db, user.schoolId);
  const now = nowIso();
  let migrated = 0;

  for (const r of legacyRecords) {
    const adm = String(r.serialNumber || `LEG-${Date.now()}-${migrated}`);
    const existing = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM students WHERE school_id = ? AND admission_number = ? LIMIT 1`,
      user.schoolId,
      adm
    );
    if (existing) continue;

    const studentId = newId();
    const enrId = newId();
    await db.batch([
      stmt(
        db,
        `INSERT INTO students (id, school_id, admission_number, full_name, date_of_birth, blood_group, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        studentId,
        user.schoolId,
        adm,
        String(r.studentName || 'Unknown'),
        String(r.dateOfBirth || ''),
        String(r.bloodGroup || ''),
        now,
        now
      ),
      stmt(
        db,
        `INSERT INTO student_enrollments (id, school_id, student_id, session_id, mode_of_transport, address_line1, city, pincode, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        enrId,
        user.schoolId,
        studentId,
        session.id,
        String(r.modeOfTransport || ''),
        String(r.addressLine1 || ''),
        String(r.city || ''),
        String(r.pincode || ''),
        now,
        now
      ),
      stmt(
        db,
        `INSERT INTO submissions (id, school_id, student_id, enrollment_id, session_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)`,
        newId(),
        user.schoolId,
        studentId,
        enrId,
        session.id,
        now,
        now
      ),
    ]);
    migrated++;
  }

  return c.json({ dryRun: false, totalLegacyRecords: legacyRecords.length, migrated });
});
