/**
 * Shared Domain Types for Bal Bhavan ID Card Management System 2.0
 */

export type UserRole = 'admin' | 'teacher' | 'printer';

export type SubmissionStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'correction_required'
  | 'resubmitted'
  | 'approved'
  | 'ready_to_print'
  | 'printed'
  | 'delivered';

export type PhotoRole = 'student' | 'father' | 'mother' | 'guardian';

export type PhotoQualityStatus = 'ok' | 'warning' | 'manual_override';

export interface AuthUser {
  id: string;
  schoolId: string;
  fullName: string;
  email: string;
  mobile: string;
  role: UserRole;
  isActive: boolean;
  assignedSections: Array<{
    sectionId: string;
    classId: string;
    className: string;
    sectionName: string;
    sessionId: string;
    sessionName: string;
  }>;
}

export interface AcademicSession {
  id: string;
  schoolId: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  isArchived: boolean;
  createdAt: string;
}

export interface SchoolClassSection {
  id: string;
  schoolId: string;
  classId: string;
  className: string;
  displayOrder: number;
  sectionId: string;
  sectionName: string;
  sessionId: string;
  sessionName: string;
  expectedCount: number;
  submissionDeadline: string | null;
  submissionsOpen: boolean;
  teachers: Array<{ id: string; fullName: string; email: string }>;
  stats: {
    total: number;
    drafts: number;
    submitted: number;
    pending: number;
    corrections: number;
    approved: number;
    printed: number;
    delivered: number;
  };
}

export interface PhotoMetadata {
  id: string;
  role: PhotoRole;
  url: string; // Authorized private API endpoint, e.g. /api/photos/<id>
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  qualityStatus: PhotoQualityStatus;
  qualityWarnings: string[];
  confirmed: boolean;
  updatedAt: string;
}

export interface CorrectionItem {
  id: string;
  submissionId: string;
  fieldKey: string;
  reason: string;
  status: 'open' | 'resolved';
  requestedByName: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface StudentSubmissionView {
  id: string; // submission id
  studentId: string;
  enrollmentId: string;
  sessionId: string;
  sessionName: string;
  sectionId: string | null;
  className: string;
  sectionName: string;
  classSection: string; // e.g. "2-A"
  admissionNumber: string;
  rollNumber: string;
  studentName: string;
  dateOfBirth: string;
  bloodGroup: string;
  modeOfTransport: string;
  fatherName: string;
  fatherMobile: string;
  motherName: string;
  motherMobile: string;
  guardianName: string;
  guardianRelationship: string;
  guardianMobile: string;
  emergencyContact: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  status: SubmissionStatus;
  needsReapproval: boolean;
  receiptNumber: string | null;
  clientSubmissionId: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
  photos: Partial<Record<PhotoRole, PhotoMetadata>>;
  openCorrections: CorrectionItem[];
}

export interface DashboardStats {
  sessionId: string;
  sessionName: string;
  totalStudents: number;
  totalTeachers: number;
  submittedForms: number;
  pendingForms: number;
  incompleteDrafts: number;
  awaitingApproval: number;
  approvedStudents: number;
  correctionRequests: number;
  missingPhotographs: number;
  readyToPrint: number;
  printedCards: number;
  deliveredCards: number;
  completionPercentage: number;
  classProgress: Array<{
    sectionId: string;
    classSection: string;
    total: number;
    expected: number;
    submitted: number;
    approved: number;
    corrections: number;
    pending: number;
    percentage: number;
  }>;
  recentSubmissions: StudentSubmissionView[];
  pendingApprovalQueue: StudentSubmissionView[];
  recentActivity: ActivityLogItem[];
  missingDataAlerts: Array<{
    type: string;
    count: number;
    message: string;
    filterKey: string;
  }>;
}

export interface TeacherSummary {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  isActive: boolean;
  lastActiveAt: string | null;
  assignedSections: Array<{
    sectionId: string;
    classSection: string;
    totalStudents: number;
    submittedCount: number;
  }>;
  activeInvitation: {
    id: string;
    expiresAt: string;
    createdAt: string;
  } | null;
}

export interface PrintBatchView {
  id: string;
  batchNumber: string;
  sessionId: string;
  printMode: 'front' | 'back' | 'duplex' | 'a4_sheet';
  copies: number;
  reprintReason: string;
  status: 'created' | 'printed' | 'delivered';
  printedByName: string | null;
  printedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  itemCount: number;
  items?: Array<{
    id: string;
    submissionId: string;
    studentId: string;
    studentName: string;
    admissionNumber: string;
    classSection: string;
    deliveryStatus: 'pending' | 'printed' | 'delivered';
  }>;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  linkPath: string;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  actorRole: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SchoolSettings {
  schoolId: string;
  schoolName: string;
  schoolSubtitle: string;
  requiredFields: string[];
  retentionDays: number;
  allowAiExtraction: boolean;
  publicAppUrl: string;
}
