import type {
  CorrectionItem,
  PhotoMetadata,
  PhotoRole,
  StudentSubmissionView,
  SubmissionStatus,
} from '../../../src/shared/types';
import { execute, newId, nowIso, queryAll, queryOne } from './db';
import type { D1Database } from './types';

export async function logActivity(
  db: D1Database,
  params: {
    schoolId: string;
    actorId?: string | null;
    actorRole?: string | null;
    action: string;
    entityType: string;
    entityId?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await execute(
    db,
    `INSERT INTO activity_logs (id, school_id, actor_id, actor_role, action, entity_type, entity_id, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId(),
    params.schoolId,
    params.actorId || null,
    params.actorRole || null,
    params.action,
    params.entityType,
    params.entityId || '',
    JSON.stringify(params.metadata || {}),
    nowIso()
  );
}

export async function createNotification(
  db: D1Database,
  params: {
    schoolId: string;
    recipientProfileId?: string | null;
    recipientRole?: 'admin' | 'teacher' | 'printer' | null;
    title: string;
    message: string;
    category?: string;
    linkPath?: string;
  }
): Promise<void> {
  await execute(
    db,
    `INSERT INTO notifications (id, school_id, recipient_profile_id, recipient_role, title, message, category, link_path, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    newId(),
    params.schoolId,
    params.recipientProfileId || null,
    params.recipientRole || null,
    params.title,
    params.message,
    params.category || 'info',
    params.linkPath || '',
    nowIso()
  );
}

export async function getActiveSession(db: D1Database, schoolId: string): Promise<{ id: string; name: string }> {
  const row = await queryOne<{ id: string; name: string }>(
    db,
    `SELECT id, name FROM academic_sessions WHERE school_id = ? AND is_active = 1 LIMIT 1`,
    schoolId
  );
  if (row) return row;

  const fallback = await queryOne<{ id: string; name: string }>(
    db,
    `SELECT id, name FROM academic_sessions WHERE school_id = ? ORDER BY created_at DESC LIMIT 1`,
    schoolId
  );
  if (!fallback) {
    throw new Error('No academic session configured for school.');
  }
  return fallback;
}

export type RawSubmissionRow = {
  submission_id: string;
  student_id: string;
  enrollment_id: string;
  session_id: string;
  session_name: string;
  section_id: string | null;
  class_name: string | null;
  section_name: string | null;
  admission_number: string;
  roll_number: string;
  student_name: string;
  date_of_birth: string;
  blood_group: string;
  mode_of_transport: string;
  address_line1: string;
  address_line2: string;
  city: string;
  state: string;
  pincode: string;
  status: SubmissionStatus;
  needs_reapproval: number;
  receipt_number: string | null;
  client_submission_id: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  updated_at: string;
};

export async function hydrateSubmissionViews(
  db: D1Database,
  rows: RawSubmissionRow[]
): Promise<StudentSubmissionView[]> {
  if (rows.length === 0) return [];

  const studentIds = [...new Set(rows.map((r) => r.student_id))];
  const submissionIds = [...new Set(rows.map((r) => r.submission_id))];
  const sessionIds = [...new Set(rows.map((r) => r.session_id))];

  const gPlaceholders = studentIds.map(() => '?').join(',');
  const guardianRows = await queryAll<{
    student_id: string;
    relation: 'father' | 'mother' | 'guardian' | 'emergency';
    full_name: string;
    mobile: string;
    relationship_label: string;
  }>(
    db,
    `SELECT student_id, relation, full_name, mobile, relationship_label
     FROM guardians
     WHERE student_id IN (${gPlaceholders})`,
    ...studentIds
  );

  const guardianMap = new Map<string, typeof guardianRows>();
  for (const g of guardianRows) {
    const arr = guardianMap.get(g.student_id) || [];
    arr.push(g);
    guardianMap.set(g.student_id, arr);
  }

  const sPlaceholders = sessionIds.map(() => '?').join(',');
  const photoRows = await queryAll<{
    id: string;
    student_id: string;
    session_id: string;
    role: PhotoRole;
    mime_type: string;
    file_size: number;
    width: number;
    height: number;
    quality_status: 'ok' | 'warning' | 'manual_override';
    quality_warnings: string;
    confirmed: number;
    updated_at: string;
  }>(
    db,
    `SELECT id, student_id, session_id, role, mime_type, file_size, width, height,
            quality_status, quality_warnings, confirmed, updated_at
     FROM student_photos
     WHERE student_id IN (${gPlaceholders}) AND session_id IN (${sPlaceholders})`,
    ...studentIds,
    ...sessionIds
  );

  const photoMap = new Map<string, Partial<Record<PhotoRole, PhotoMetadata>>>();
  for (const p of photoRows) {
    const key = `${p.student_id}:${p.session_id}`;
    const entry = photoMap.get(key) || {};
    let warnings: string[] = [];
    try {
      warnings = JSON.parse(p.quality_warnings || '[]');
    } catch {
      warnings = [];
    }
    entry[p.role] = {
      id: p.id,
      role: p.role,
      url: `/api/photos/${p.id}`,
      mimeType: p.mime_type,
      fileSize: p.file_size,
      width: p.width,
      height: p.height,
      qualityStatus: p.quality_status,
      qualityWarnings: warnings,
      confirmed: Boolean(p.confirmed),
      updatedAt: p.updated_at,
    };
    photoMap.set(key, entry);
  }

  const subPlaceholders = submissionIds.map(() => '?').join(',');
  const correctionRows = await queryAll<{
    id: string;
    submission_id: string;
    field_key: string;
    reason: string;
    status: 'open' | 'resolved';
    created_at: string;
    resolved_at: string | null;
    requested_by_name: string;
  }>(
    db,
    `SELECT cr.id, cr.submission_id, cr.field_key, cr.reason, cr.status, cr.created_at, cr.resolved_at,
            COALESCE(p.full_name, 'Administrator') AS requested_by_name
     FROM correction_requests cr
     LEFT JOIN profiles p ON p.id = cr.requested_by
     WHERE cr.submission_id IN (${subPlaceholders}) AND cr.status = 'open'
     ORDER BY cr.created_at DESC`,
    ...submissionIds
  );

  const corrMap = new Map<string, CorrectionItem[]>();
  for (const c of correctionRows) {
    const arr = corrMap.get(c.submission_id) || [];
    arr.push({
      id: c.id,
      submissionId: c.submission_id,
      fieldKey: c.field_key,
      reason: c.reason,
      status: c.status,
      requestedByName: c.requested_by_name,
      createdAt: c.created_at,
      resolvedAt: c.resolved_at,
    });
    corrMap.set(c.submission_id, arr);
  }

  return rows.map((r) => {
    const guards = guardianMap.get(r.student_id) || [];
    const father = guards.find((g) => g.relation === 'father');
    const mother = guards.find((g) => g.relation === 'mother');
    const guardian = guards.find((g) => g.relation === 'guardian');
    const emergency = guards.find((g) => g.relation === 'emergency');
    const className = r.class_name || '';
    const sectionName = r.section_name || '';
    const classSection = className && sectionName ? `${className}-${sectionName}` : className || '';

    return {
      id: r.submission_id,
      studentId: r.student_id,
      enrollmentId: r.enrollment_id,
      sessionId: r.session_id,
      sessionName: r.session_name,
      sectionId: r.section_id,
      className,
      sectionName,
      classSection,
      admissionNumber: r.admission_number,
      rollNumber: r.roll_number,
      studentName: r.student_name,
      dateOfBirth: r.date_of_birth,
      bloodGroup: r.blood_group,
      modeOfTransport: r.mode_of_transport,
      fatherName: father?.full_name || '',
      fatherMobile: father?.mobile || '',
      motherName: mother?.full_name || '',
      motherMobile: mother?.mobile || '',
      guardianName: guardian?.full_name || '',
      guardianRelationship: guardian?.relationship_label || '',
      guardianMobile: guardian?.mobile || '',
      emergencyContact: emergency?.mobile || '',
      addressLine1: r.address_line1,
      addressLine2: r.address_line2,
      city: r.city,
      state: r.state,
      pincode: r.pincode,
      status: r.status,
      needsReapproval: Boolean(r.needs_reapproval),
      receiptNumber: r.receipt_number,
      clientSubmissionId: r.client_submission_id,
      submittedAt: r.submitted_at,
      reviewedAt: r.reviewed_at,
      approvedAt: r.approved_at,
      updatedAt: r.updated_at,
      photos: photoMap.get(`${r.student_id}:${r.session_id}`) || {},
      openCorrections: corrMap.get(r.submission_id) || [],
    };
  });
}

export async function getSubmissionViewById(
  db: D1Database,
  submissionId: string
): Promise<StudentSubmissionView | null> {
  const row = await queryOne<RawSubmissionRow>(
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
     WHERE sub.id = ?
     LIMIT 1`,
    submissionId
  );

  if (!row) return null;
  const views = await hydrateSubmissionViews(db, [row]);
  return views[0] || null;
}
