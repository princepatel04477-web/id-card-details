import { db, newId, nowIso, withTransaction } from './db';
import { hashPassword } from './auth';
import { BAL_BHAVAN_DEFAULT_TEMPLATE, MODERN_SCHOOL_DEFAULT_TEMPLATE } from '../src/utils/cardTemplates';
import type { SubmissionStatus } from '../src/shared/types';

export function seedDevelopmentData() {
  const existingSchool = db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: string } | undefined;
  if (existingSchool) return;

  withTransaction(() => {
    const schoolId = newId();
    const now = nowIso();

    db.prepare(
      `INSERT INTO schools (id, name, subtitle, code, address, phone, email, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      schoolId,
      'Bal Bhavan International School',
      'Sector 12, Dwarka, New Delhi - 110078 • CBSE Affiliated',
      'BBIS-DWK',
      'Sector 12, Dwarka, New Delhi - 110078',
      '011-28034400',
      'info@balbhavan.edu.in',
      now,
      now
    );

    db.prepare(
      `INSERT INTO school_settings (school_id, required_fields, retention_days, allow_ai_extraction, public_app_url, updated_at)
       VALUES (?, ?, 365, 0, ?, ?)`
    ).run(
      schoolId,
      JSON.stringify(['studentName', 'admissionNumber', 'dateOfBirth', 'fatherMobile', 'studentPhoto']),
      process.env.APP_URL || 'http://localhost:3000',
      now
    );

    // Academic Sessions
    const prevSessionId = newId();
    const activeSessionId = newId();
    db.prepare(
      `INSERT INTO academic_sessions (id, school_id, name, start_date, end_date, is_active, is_archived, created_at, updated_at)
       VALUES (?, ?, '2025-26', '2025-04-01', '2026-03-31', 0, 1, ?, ?)`
    ).run(prevSessionId, schoolId, now, now);
    db.prepare(
      `INSERT INTO academic_sessions (id, school_id, name, start_date, end_date, is_active, is_archived, created_at, updated_at)
       VALUES (?, ?, '2026-27', '2026-04-01', '2027-03-31', 1, 0, ?, ?)`
    ).run(activeSessionId, schoolId, now, now);

    // Staff Accounts (Synthetic Development Credentials)
    const adminId = newId();
    const teacherId = newId();
    const teacher2Id = newId();
    const printerId = newId();

    const insertUser = (id: string, fullName: string, email: string, mobile: string, pass: string, role: 'admin' | 'teacher' | 'printer') => {
      db.prepare(
        `INSERT INTO profiles (id, school_id, full_name, email, mobile, password_hash, is_active, last_active_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      ).run(id, schoolId, fullName, email, mobile, hashPassword(pass), now, now, now);
      db.prepare(
        `INSERT INTO user_roles (id, profile_id, school_id, role, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(newId(), id, schoolId, role, now);
    };

    insertUser(adminId, 'Principal / Card Admin', 'admin@balbhavan.edu.in', '9811000001', 'Admin@2026', 'admin');
    insertUser(teacherId, 'Anita Sharma', 'teacher@balbhavan.edu.in', '9811000002', 'Teacher@2026', 'teacher');
    insertUser(teacher2Id, 'Rajesh Verma', 'rajesh.verma@balbhavan.edu.in', '9811000003', 'Teacher@2026', 'teacher');
    insertUser(printerId, 'Print Room Operator', 'printer@balbhavan.edu.in', '9811000004', 'Printer@2026', 'printer');

    // Classes & Sections
    const classNames = ['Nursery', 'LKG', 'UKG', 'Class 1', 'Class 2', 'Class 5', 'Class 8', 'Class 10'];
    const classIds: Record<string, string> = {};
    classNames.forEach((name, idx) => {
      const cid = newId();
      classIds[name] = cid;
      db.prepare(
        `INSERT INTO classes (id, school_id, name, display_order, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(cid, schoolId, name, idx + 1, now);
    });

    const sec2A = newId();
    const sec5B = newId();
    const sec8A = newId();
    const sec10A = newId();

    const insertSection = (id: string, classId: string, name: string, expected: number, deadline: string) => {
      db.prepare(
        `INSERT INTO sections (id, school_id, class_id, session_id, name, expected_count, submission_deadline, submissions_open, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(id, schoolId, classId, activeSessionId, name, expected, deadline, now, now);
    };

    insertSection(sec2A, classIds['Class 2'], 'A', 35, '2026-05-15');
    insertSection(sec5B, classIds['Class 5'], 'B', 38, '2026-05-15');
    insertSection(sec8A, classIds['Class 8'], 'A', 40, '2026-05-20');
    insertSection(sec10A, classIds['Class 10'], 'A', 42, '2026-05-25');

    // Assign Teachers
    db.prepare(
      `INSERT INTO teacher_assignments (id, school_id, teacher_id, section_id, session_id, assigned_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(newId(), schoolId, teacherId, sec2A, activeSessionId, now);
    db.prepare(
      `INSERT INTO teacher_assignments (id, school_id, teacher_id, section_id, session_id, assigned_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(newId(), schoolId, teacherId, sec5B, activeSessionId, now);
    db.prepare(
      `INSERT INTO teacher_assignments (id, school_id, teacher_id, section_id, session_id, assigned_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(newId(), schoolId, teacher2Id, sec8A, activeSessionId, now);

    // Card Templates
    const tpl1Id = newId();
    const tpl1VerId = newId();
    db.prepare(
      `INSERT INTO card_templates (id, school_id, name, is_default, active_version_id, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?)`
    ).run(tpl1Id, schoolId, 'Bal Bhavan International School (Default)', tpl1VerId, now, now);
    db.prepare(
      `INSERT INTO card_template_versions (id, template_id, version_number, template_json, created_by, note, created_at)
       VALUES (?, ?, 1, ?, ?, 'Initial Bal Bhavan template', ?)`
    ).run(tpl1VerId, tpl1Id, JSON.stringify(BAL_BHAVAN_DEFAULT_TEMPLATE), adminId, now);

    const tpl2Id = newId();
    const tpl2VerId = newId();
    db.prepare(
      `INSERT INTO card_templates (id, school_id, name, is_default, active_version_id, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?, ?)`
    ).run(tpl2Id, schoolId, 'Modern Universal Academy', tpl2VerId, now, now);
    db.prepare(
      `INSERT INTO card_template_versions (id, template_id, version_number, template_json, created_by, note, created_at)
       VALUES (?, ?, 1, ?, ?, 'Initial Modern template', ?)`
    ).run(tpl2VerId, tpl2Id, JSON.stringify(MODERN_SCHOOL_DEFAULT_TEMPLATE), adminId, now);

    // Synthetic Students across full lifecycle
    const syntheticStudents: Array<{
      adm: string;
      roll: string;
      name: string;
      dob: string;
      bg: string;
      transport: string;
      sectionId: string;
      father: string;
      fMob: string;
      mother: string;
      mMob: string;
      addr1: string;
      city: string;
      pin: string;
      status: SubmissionStatus;
      correction?: { fieldKey: string; reason: string };
    }> = [
      { adm: 'BB-2601', roll: '01', name: 'AARAV SHARMA', dob: '14/05/2018', bg: 'O+', transport: 'School Bus', sectionId: sec2A, father: 'VIKRAM SHARMA', fMob: '9810123401', mother: 'PRIYA SHARMA', mMob: '9810123402', addr1: 'B-42, Sector 11, Dwarka', city: 'New Delhi', pin: '110075', status: 'approved' },
      { adm: 'BB-2602', roll: '02', name: 'ANANYA VERMA', dob: '22/08/2018', bg: 'A+', transport: 'School Van', sectionId: sec2A, father: 'SANJAY VERMA', fMob: '9810123403', mother: 'NEHA VERMA', mMob: '9810123404', addr1: 'Plot 18, Sector 12, Dwarka', city: 'New Delhi', pin: '110078', status: 'ready_to_print' },
      { adm: 'BB-2603', roll: '03', name: 'KABIR MEHTA', dob: '03/11/2018', bg: 'Unknown', transport: 'Walker', sectionId: sec2A, father: 'ROHIT MEHTA', fMob: '9810123405', mother: 'SONAL MEHTA', mMob: '9810123406', addr1: 'C-104, Rosewood Apartments, Dwarka', city: 'New Delhi', pin: '110075', status: 'submitted' },
      { adm: 'BB-2604', roll: '04', name: 'MEERA NAIR', dob: '19/01/2019', bg: 'B+', transport: 'Private Vehicle', sectionId: sec2A, father: 'ARJUN NAIR', fMob: '9810123407', mother: 'DIVYA NAIR', mMob: '9810123408', addr1: 'A-19, Sector 6, Dwarka', city: 'New Delhi', pin: '110075', status: 'correction_required', correction: { fieldKey: 'fatherMobile', reason: 'Please verify father mobile number — digit mismatch with register.' } },
      { adm: 'BB-2605', roll: '05', name: 'REHAN KHAN', dob: '07/04/2018', bg: 'AB+', transport: 'School Bus', sectionId: sec2A, father: 'IMRAN KHAN', fMob: '9810123409', mother: 'FARAH KHAN', mMob: '', addr1: 'D-88, Sector 19, Dwarka', city: 'New Delhi', pin: '110075', status: 'draft' },
      { adm: 'BB-2606', roll: '06', name: 'SIA KAPOOR', dob: '11/09/2018', bg: '', transport: '', sectionId: sec2A, father: 'MANISH KAPOOR', fMob: '9810123410', mother: '', mMob: '', addr1: '', city: '', pin: '', status: 'draft' },
      { adm: 'BB-2607', roll: '01', name: 'DEVANSH GUPTA', dob: '25/02/2015', bg: 'O-', transport: 'School Bus', sectionId: sec5B, father: 'NITIN GUPTA', fMob: '9810123411', mother: 'RITU GUPTA', mMob: '9810123412', addr1: 'H-12, Sector 4, Dwarka', city: 'New Delhi', pin: '110078', status: 'printed' },
      { adm: 'BB-2608', roll: '02', name: 'ISHAAN JOSHI', dob: '30/06/2015', bg: 'A+', transport: 'School Van', sectionId: sec5B, father: 'DEEPAK JOSHI', fMob: '9810123413', mother: 'KAVITA JOSHI', mMob: '9810123414', addr1: 'F-203, Golf View Condos, Dwarka', city: 'New Delhi', pin: '110075', status: 'delivered' },
      { adm: 'BB-2609', roll: '03', name: 'TANVI SINGH', dob: '12/12/2015', bg: 'B-', transport: 'Walker', sectionId: sec5B, father: 'RAJIV SINGH', fMob: '9810123415', mother: 'SUNITA SINGH', mMob: '9810123416', addr1: 'E-51, Sector 7, Dwarka', city: 'New Delhi', pin: '110075', status: 'resubmitted' },
      { adm: 'BB-2610', roll: '04', name: 'YUVRAJ MALHOTRA', dob: '08/03/2015', bg: 'Unknown', transport: 'School Bus', sectionId: sec5B, father: 'TARUN MALHOTRA', fMob: '9810123417', mother: 'POOJA MALHOTRA', mMob: '9810123418', addr1: 'G-15, Sector 9, Dwarka', city: 'New Delhi', pin: '110077', status: 'under_review' },
      { adm: 'BB-2611', roll: '01', name: 'ADITYA RAO', dob: '17/07/2012', bg: 'O+', transport: 'Cycle', sectionId: sec8A, father: 'PRAKASH RAO', fMob: '9810123419', mother: 'LATA RAO', mMob: '9810123420', addr1: 'Pocket 2, Sector 14, Dwarka', city: 'New Delhi', pin: '110078', status: 'approved' },
      { adm: 'BB-2612', roll: '02', name: 'NANDINI IYER', dob: '29/10/2012', bg: 'A-', transport: 'School Bus', sectionId: sec8A, father: 'SURESH IYER', fMob: '9810123421', mother: 'MEENA IYER', mMob: '9810123422', addr1: 'K-77, Sector 13, Dwarka', city: 'New Delhi', pin: '110078', status: 'submitted' },
    ];

    for (const s of syntheticStudents) {
      const studentId = newId();
      const enrollmentId = newId();
      const subId = newId();
      const isSubmitted = s.status !== 'draft';
      const isApproved = ['approved', 'ready_to_print', 'printed', 'delivered'].includes(s.status);

      db.prepare(
        `INSERT INTO students (id, school_id, admission_number, full_name, date_of_birth, blood_group, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(studentId, schoolId, s.adm, s.name, s.dob, s.bg, now, now);

      db.prepare(
        `INSERT INTO student_enrollments (id, school_id, student_id, session_id, section_id, roll_number, mode_of_transport, address_line1, city, state, pincode, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Delhi', ?, 'active', ?, ?)`
      ).run(enrollmentId, schoolId, studentId, activeSessionId, s.sectionId, s.roll, s.transport, s.addr1, s.city, s.pin, now, now);

      if (s.father) {
        db.prepare(
          `INSERT INTO guardians (id, student_id, relation, full_name, mobile, is_primary, created_at, updated_at)
           VALUES (?, ?, 'father', ?, ?, 1, ?, ?)`
        ).run(newId(), studentId, s.father, s.fMob, now, now);
      }
      if (s.mother) {
        db.prepare(
          `INSERT INTO guardians (id, student_id, relation, full_name, mobile, is_primary, created_at, updated_at)
           VALUES (?, ?, 'mother', ?, ?, 0, ?, ?)`
        ).run(newId(), studentId, s.mother, s.mMob, now, now);
      }

      db.prepare(
        `INSERT INTO submissions (id, school_id, student_id, enrollment_id, session_id, section_id, submitted_by, receipt_number, status, submitted_at, approved_by, approved_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        subId,
        schoolId,
        studentId,
        enrollmentId,
        activeSessionId,
        s.sectionId,
        teacherId,
        isSubmitted ? `BB-2026-${s.adm.slice(-4)}` : null,
        s.status,
        isSubmitted ? now : null,
        isApproved ? adminId : null,
        isApproved ? now : null,
        now,
        now
      );

      if (s.correction) {
        db.prepare(
          `INSERT INTO correction_requests (id, submission_id, requested_by, field_key, reason, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?)`
        ).run(newId(), subId, adminId, s.correction.fieldKey, s.correction.reason, now);
      }
    }

    // Initial notifications
    db.prepare(
      `INSERT INTO notifications (id, school_id, recipient_role, title, message, category, link_path, is_read, created_at)
       VALUES (?, ?, 'admin', 'New Submissions Pending Review', '4 student ID card submissions are awaiting verification.', 'info', '/submissions', 0, ?)`
    ).run(newId(), schoolId, now);

    db.prepare(
      `INSERT INTO notifications (id, school_id, recipient_profile_id, recipient_role, title, message, category, link_path, is_read, created_at)
       VALUES (?, ?, ?, 'teacher', 'Correction Requested', '1 student in Class 2-A requires mobile number verification.', 'warning', '/teacher', 0, ?)`
    ).run(newId(), schoolId, teacherId, now);
  });
}
