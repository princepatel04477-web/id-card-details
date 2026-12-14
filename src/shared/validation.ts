import { z } from 'zod';

export const BLOOD_GROUPS = [
  'Unknown',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
] as const;

export const TRANSPORT_MODES = [
  '',
  'School Bus',
  'School Van',
  'Walker',
  'Private Vehicle',
  'Cycle',
] as const;

export const SUBMISSION_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'correction_required',
  'resubmitted',
  'approved',
  'ready_to_print',
  'printed',
  'delivered',
] as const;

export const LoginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const AcceptInviteSchema = z.object({
  token: z.string().min(16, 'Invalid invitation token'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().trim().min(2).max(120).optional(),
  mobile: z.string().trim().max(15).optional(),
});

export const Phone10Schema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || val.replace(/\D/g, '').length === 10,
    'Mobile number must be exactly 10 digits'
  );

export const PincodeSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || /^\d{6}$/.test(val.replace(/\s/g, '')),
    'PIN code must be exactly 6 digits'
  );

export const DateDDMMYYYYSchema = z
  .string()
  .trim()
  .refine((val) => {
    if (!val) return true;
    const m = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!m) return false;
    const d = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const y = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2035) return false;
    const maxDay = new Date(y, mo, 0).getDate();
    return d <= maxDay;
  }, 'Date of birth must be a valid DD/MM/YYYY date');

export const StudentSubmissionPayloadSchema = z.object({
  id: z.string().optional(),
  studentId: z.string().optional(),
  sectionId: z.string().optional().nullable(),
  sessionId: z.string().optional(),
  clientSubmissionId: z.string().max(120).optional().nullable(),
  admissionNumber: z.string().trim().min(1, 'Admission number is required').max(40),
  rollNumber: z.string().trim().max(30).default(''),
  studentName: z.string().trim().min(2, 'Student full name is required').max(120),
  dateOfBirth: DateDDMMYYYYSchema.default(''),
  bloodGroup: z.string().trim().max(20).default(''),
  modeOfTransport: z.string().trim().max(40).default(''),
  fatherName: z.string().trim().max(120).default(''),
  fatherMobile: Phone10Schema.default(''),
  motherName: z.string().trim().max(120).default(''),
  motherMobile: Phone10Schema.default(''),
  guardianName: z.string().trim().max(120).default(''),
  guardianRelationship: z.string().trim().max(60).default(''),
  guardianMobile: Phone10Schema.default(''),
  emergencyContact: Phone10Schema.default(''),
  addressLine1: z.string().trim().max(200).default(''),
  addressLine2: z.string().trim().max(200).default(''),
  city: z.string().trim().max(80).default(''),
  state: z.string().trim().max(80).default(''),
  pincode: PincodeSchema.default(''),
  action: z.enum(['save_draft', 'submit', 'resubmit', 'admin_save']).default('save_draft'),
});

export const CorrectionRequestInputSchema = z.object({
  items: z
    .array(
      z.object({
        fieldKey: z.string().trim().min(1),
        reason: z.string().trim().min(3, 'Please provide a clear correction reason').max(300),
      })
    )
    .min(1, 'At least one correction item is required'),
});

export const CreateClassSectionSchema = z.object({
  sessionId: z.string().min(1),
  className: z.string().trim().min(1, 'Class name is required').max(40),
  sectionName: z.string().trim().min(1, 'Section name is required').max(20),
  displayOrder: z.number().int().min(0).max(100).default(10),
  expectedCount: z.number().int().min(0).max(500).default(40),
  submissionDeadline: z.string().nullable().optional(),
  submissionsOpen: z.boolean().default(true),
  teacherIds: z.array(z.string()).default([]),
});

export const CreateTeacherSchema = z.object({
  fullName: z.string().trim().min(2, 'Teacher name is required').max(120),
  email: z.string().trim().email('Valid email is required'),
  mobile: Phone10Schema.default(''),
  sectionIds: z.array(z.string()).default([]),
});

export const CreatePrintBatchSchema = z.object({
  submissionIds: z.array(z.string()).min(1, 'Select at least one approved student card'),
  printMode: z.enum(['front', 'back', 'duplex', 'a4_sheet']).default('a4_sheet'),
  copies: z.number().int().min(1).max(20).default(1),
  reprintReason: z.string().trim().max(200).default(''),
});

export const ExcelImportRowSchema = z.object({
  admissionNumber: z.string().trim().min(1, 'Admission number is required'),
  rollNumber: z.string().trim().default(''),
  studentName: z.string().trim().min(2, 'Student name is required'),
  className: z.string().trim().min(1, 'Class is required'),
  sectionName: z.string().trim().default('A'),
  dateOfBirth: DateDDMMYYYYSchema.default(''),
  parentName: z.string().trim().default(''),
  contactNumber: Phone10Schema.default(''),
  academicSession: z.string().trim().default(''),
});

/**
 * Validates required fields dynamically against school settings when submitting (not drafting).
 */
export function validateSubmissionForSubmit(
  payload: z.infer<typeof StudentSubmissionPayloadSchema>,
  requiredFields: string[],
  hasStudentPhoto: boolean
): string[] {
  const errors: string[] = [];
  const check = (key: string, label: string, val: string) => {
    if (requiredFields.includes(key) && !val.trim()) {
      errors.push(`${label} is required before submitting.`);
    }
  };
  check('studentName', 'Student Full Name', payload.studentName);
  check('admissionNumber', 'Admission Number', payload.admissionNumber);
  check('dateOfBirth', 'Date of Birth', payload.dateOfBirth);
  check('bloodGroup', 'Blood Group', payload.bloodGroup);
  check('addressLine1', 'Address Line 1', payload.addressLine1);
  check('city', 'City', payload.city);
  check('pincode', 'PIN Code', payload.pincode);

  if (requiredFields.includes('fatherMobile') || requiredFields.includes('parentContact')) {
    const anyPhone =
      payload.fatherMobile ||
      payload.motherMobile ||
      payload.guardianMobile ||
      payload.emergencyContact;
    if (!anyPhone.trim()) {
      errors.push('At least one parent/guardian/emergency mobile number is required.');
    }
  }

  if (requiredFields.includes('studentPhoto') && !hasStudentPhoto) {
    errors.push('Student passport photograph is required before submitting.');
  }

  return errors;
}
