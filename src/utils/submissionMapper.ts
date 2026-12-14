import type { StudentSubmissionView } from '../shared/types';
import type { StudentCardRecord } from '../types/idcard';

/**
 * Converts a StudentSubmissionView from the backend into a StudentCardRecord
 * compatible with the existing 90x58mm 300 DPI Canvas ID card renderer & PDF exporter.
 */
export function submissionToCardRecord(sub: StudentSubmissionView): StudentCardRecord {
  const addressParts = [sub.addressLine1, sub.addressLine2, sub.city, sub.state]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  const addressFull =
    addressParts.join(', ') + (sub.pincode ? ` - ${sub.pincode}` : '');

  return {
    uid: sub.id,
    formId: sub.id,
    serialNumber: sub.admissionNumber,
    studentName: sub.studentName,
    fatherName: sub.fatherName,
    motherName: sub.motherName,
    dateOfBirth: sub.dateOfBirth,
    classSection: sub.classSection,
    addressLine1: sub.addressLine1,
    addressLine2: sub.addressLine2,
    city: sub.city,
    pincode: sub.pincode,
    fatherMobile: sub.fatherMobile || sub.guardianMobile || sub.emergencyContact,
    motherMobile: sub.motherMobile,
    bloodGroup: sub.bloodGroup === 'Unknown' ? '' : sub.bloodGroup,
    academicSession: sub.sessionName,
    addressFull,
    photos: {
      student: sub.photos.student?.url,
      father: sub.photos.father?.url,
      mother: sub.photos.mother?.url,
      pickup3: sub.photos.guardian?.url,
    },
    photoConfirmations: {
      student: sub.photos.student?.confirmed ?? true,
      father: sub.photos.father?.confirmed ?? true,
      mother: sub.photos.mother?.confirmed ?? true,
      pickup3: sub.photos.guardian?.confirmed ?? true,
    },
    includeInPrint: ['approved', 'ready_to_print', 'printed', 'delivered'].includes(sub.status),
  };
}
