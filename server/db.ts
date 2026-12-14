import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DB_PATH = process.env.LOCAL_DB_PATH
  ? path.resolve(ROOT_DIR, process.env.LOCAL_DB_PATH)
  : path.resolve(ROOT_DIR, 'data', 'bal_bhavan.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// Enable WAL mode & foreign keys for ACID durability and concurrency
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initDatabaseSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      code TEXT UNIQUE NOT NULL,
      logo_url TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      mobile TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_active_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'printer')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (profile_id, school_id, role)
    );

    CREATE TABLE IF NOT EXISTS academic_sessions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, name)
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, name)
    );

    CREATE TABLE IF NOT EXISTS sections (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      expected_count INTEGER NOT NULL DEFAULT 0,
      submission_deadline TEXT,
      submissions_open INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (class_id, session_id, name)
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (teacher_id, section_id)
    );

    CREATE TABLE IF NOT EXISTS teacher_invitations (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      accepted_at TEXT,
      created_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      admission_number TEXT NOT NULL,
      full_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (school_id, admission_number)
    );

    CREATE TABLE IF NOT EXISTS student_enrollments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
      section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
      roll_number TEXT NOT NULL DEFAULT '',
      mode_of_transport TEXT NOT NULL DEFAULT '',
      address_line1 TEXT NOT NULL DEFAULT '',
      address_line2 TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'promoted', 'transferred', 'inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (student_id, session_id)
    );

    CREATE TABLE IF NOT EXISTS guardians (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      relation TEXT NOT NULL CHECK (relation IN ('father', 'mother', 'guardian', 'emergency')),
      full_name TEXT NOT NULL DEFAULT '',
      mobile TEXT NOT NULL DEFAULT '',
      relationship_label TEXT NOT NULL DEFAULT '',
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (student_id, relation)
    );

    CREATE TABLE IF NOT EXISTS student_photos (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('student', 'father', 'mother', 'guardian')),
      storage_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      quality_status TEXT NOT NULL DEFAULT 'ok' CHECK (quality_status IN ('ok', 'warning', 'manual_override')),
      quality_warnings TEXT NOT NULL DEFAULT '[]',
      confirmed INTEGER NOT NULL DEFAULT 1,
      uploaded_by TEXT REFERENCES profiles(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (student_id, session_id, role)
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      enrollment_id TEXT NOT NULL REFERENCES student_enrollments(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
      section_id TEXT REFERENCES sections(id) ON DELETE SET NULL,
      submitted_by TEXT REFERENCES profiles(id),
      client_submission_id TEXT UNIQUE,
      receipt_number TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (
        status IN (
          'draft', 'submitted', 'under_review', 'correction_required',
          'resubmitted', 'approved', 'ready_to_print', 'printed', 'delivered'
        )
      ),
      needs_reapproval INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT,
      reviewed_by TEXT REFERENCES profiles(id),
      reviewed_at TEXT,
      approved_by TEXT REFERENCES profiles(id),
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (enrollment_id)
    );

    CREATE TABLE IF NOT EXISTS submission_revisions (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      changed_by TEXT REFERENCES profiles(id),
      previous_status TEXT,
      new_status TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS correction_requests (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      requested_by TEXT REFERENCES profiles(id),
      field_key TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
      resolved_by TEXT REFERENCES profiles(id),
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS card_templates (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      active_version_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS card_template_versions (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL REFERENCES card_templates(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      template_json TEXT NOT NULL,
      created_by TEXT REFERENCES profiles(id),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (template_id, version_number)
    );

    CREATE TABLE IF NOT EXISTS print_batches (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
      batch_number TEXT NOT NULL UNIQUE,
      print_mode TEXT NOT NULL CHECK (print_mode IN ('front', 'back', 'duplex', 'a4_sheet')),
      copies INTEGER NOT NULL DEFAULT 1,
      reprint_reason TEXT NOT NULL DEFAULT '',
      printed_by TEXT REFERENCES profiles(id),
      printed_at TEXT,
      delivered_at TEXT,
      status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'printed', 'delivered')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS print_batch_items (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES print_batches(id) ON DELETE CASCADE,
      submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      copy_number INTEGER NOT NULL DEFAULT 1,
      delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'printed', 'delivered')),
      delivered_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      recipient_profile_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      recipient_role TEXT CHECK (recipient_role IN ('admin', 'teacher', 'printer')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'info',
      link_path TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES profiles(id),
      actor_role TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS school_settings (
      school_id TEXT PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      required_fields TEXT NOT NULL DEFAULT '["studentName","admissionNumber","dateOfBirth","fatherMobile","studentPhoto"]',
      retention_days INTEGER NOT NULL DEFAULT 365,
      allow_ai_extraction INTEGER NOT NULL DEFAULT 0,
      public_app_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_students_school_adm ON students(school_id, admission_number);
    CREATE INDEX IF NOT EXISTS idx_enrollments_session_section ON student_enrollments(session_id, section_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_session_status ON submissions(session_id, status);
    CREATE INDEX IF NOT EXISTS idx_submissions_section_status ON submissions(section_id, status);
    CREATE INDEX IF NOT EXISTS idx_photos_student_session ON student_photos(student_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_corrections_submission ON correction_requests(submission_id, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_profile_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_activity_logs_school_created ON activity_logs(school_id, created_at DESC);
  `);
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error if already aborted
    }
    throw err;
  }
}

export function newId(): string {
  return randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
