import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ArrowLeft,
  ArrowRight,
  Save,
  CheckCircle2,
  Camera,
  Upload,
  RotateCw,
  AlertTriangle,
  Trash2,
  CreditCard,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../services/api';
import { processAndCheckPhoto } from '../../utils/imageProcessor';
import { submissionToCardRecord } from '../../utils/submissionMapper';
import { BAL_BHAVAN_DEFAULT_TEMPLATE } from '../../utils/cardTemplates';
import { drawCardFace, CARD_PX_WIDTH, CARD_PX_HEIGHT } from '../../utils/cardRenderer';
import { BLOOD_GROUPS, TRANSPORT_MODES } from '../../shared/validation';
import type { PhotoMetadata, PhotoRole, StudentSubmissionView } from '../../shared/types';
import type { CardTemplate } from '../../types/idcard';

interface StudentWizardModalProps {
  isOpen: boolean;
  initialStudent: StudentSubmissionView | null; // null = new student
  sectionId: string;
  classSectionLabel: string;
  sessionId: string;
  sessionName: string;
  onClose: () => void;
  onSaved: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

interface WizardFormState {
  id?: string;
  studentId?: string;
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
}

const EMPTY_FORM = (): WizardFormState => ({
  admissionNumber: '',
  rollNumber: '',
  studentName: '',
  dateOfBirth: '',
  bloodGroup: '',
  modeOfTransport: '',
  fatherName: '',
  fatherMobile: '',
  motherName: '',
  motherMobile: '',
  guardianName: '',
  guardianRelationship: '',
  guardianMobile: '',
  emergencyContact: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pincode: '',
});

const STEPS = [
  'Student Info',
  'Parent / Guardian',
  'Address',
  'Photographs',
  'Review',
  'Submit',
] as const;

export const StudentWizardModal: React.FC<StudentWizardModalProps> = ({
  isOpen,
  initialStudent,
  sectionId,
  classSectionLabel,
  sessionId,
  sessionName,
  onClose,
  onSaved,
  onToast,
}) => {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<WizardFormState>(EMPTY_FORM);
  const [photos, setPhotos] = useState<Partial<Record<PhotoRole, PhotoMetadata>>>({});
  const [dirty, setDirty] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedAccurate, setConfirmedAccurate] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ receiptNumber: string; studentName: string } | null>(
    null
  );
  const [clientSubmissionId, setClientSubmissionId] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  // Photo upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activePhotoRole, setActivePhotoRole] = useState<PhotoRole>('student');
  const [uploadingRole, setUploadingRole] = useState<PhotoRole | null>(null);
  const [template, setTemplate] = useState<CardTemplate>(BAL_BHAVAN_DEFAULT_TEMPLATE);
  const frontCanvasRef = useRef<HTMLCanvasElement>(null);

  const draftStorageKey = `bb_wizard_draft_${sectionId}_${initialStudent?.id || 'new'}`;

  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setReceipt(null);
    setConfirmedAccurate(false);
    setErrorMsg(null);
    setDirty(false);

    if (initialStudent) {
      setForm({
        id: initialStudent.id,
        studentId: initialStudent.studentId,
        admissionNumber: initialStudent.admissionNumber,
        rollNumber: initialStudent.rollNumber,
        studentName: initialStudent.studentName,
        dateOfBirth: initialStudent.dateOfBirth,
        bloodGroup: initialStudent.bloodGroup,
        modeOfTransport: initialStudent.modeOfTransport,
        fatherName: initialStudent.fatherName,
        fatherMobile: initialStudent.fatherMobile,
        motherName: initialStudent.motherName,
        motherMobile: initialStudent.motherMobile,
        guardianName: initialStudent.guardianName,
        guardianRelationship: initialStudent.guardianRelationship,
        guardianMobile: initialStudent.guardianMobile,
        emergencyContact: initialStudent.emergencyContact,
        addressLine1: initialStudent.addressLine1,
        addressLine2: initialStudent.addressLine2,
        city: initialStudent.city,
        state: initialStudent.state,
        pincode: initialStudent.pincode,
      });
      setPhotos(initialStudent.photos || {});
    } else {
      // Check for unsaved local draft
      const saved = localStorage.getItem(draftStorageKey);
      if (saved) {
        try {
          setForm(JSON.parse(saved));
        } catch {
          setForm(EMPTY_FORM());
        }
      } else {
        setForm(EMPTY_FORM());
      }
      setPhotos({});
    }

    api
      .get<Array<{ template: CardTemplate; isDefault: boolean }>>('/api/templates')
      .then((list) => {
        const def = list.find((t) => t.isDefault) || list[0];
        if (def?.template) setTemplate(def.template);
      })
      .catch(() => {});
  }, [isOpen, initialStudent, draftStorageKey]);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (!isOpen || !dirty || receipt) return;
    localStorage.setItem(draftStorageKey, JSON.stringify(form));
  }, [isOpen, dirty, form, draftStorageKey, receipt]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    if (!isOpen || !dirty || receipt) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isOpen, dirty, receipt]);

  // Render live ID Card Preview on Step 5
  useEffect(() => {
    if (step !== 4 || !frontCanvasRef.current) return;
    const canvas = frontCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previewSub: StudentSubmissionView = {
      id: form.id || 'preview',
      studentId: form.studentId || 'preview',
      enrollmentId: 'preview',
      sessionId,
      sessionName,
      sectionId,
      className: classSectionLabel.split('-')[0] || '',
      sectionName: classSectionLabel.split('-')[1] || '',
      classSection: classSectionLabel,
      admissionNumber: form.admissionNumber,
      rollNumber: form.rollNumber,
      studentName: form.studentName,
      dateOfBirth: form.dateOfBirth,
      bloodGroup: form.bloodGroup,
      modeOfTransport: form.modeOfTransport,
      fatherName: form.fatherName,
      fatherMobile: form.fatherMobile,
      motherName: form.motherName,
      motherMobile: form.motherMobile,
      guardianName: form.guardianName,
      guardianRelationship: form.guardianRelationship,
      guardianMobile: form.guardianMobile,
      emergencyContact: form.emergencyContact,
      addressLine1: form.addressLine1,
      addressLine2: form.addressLine2,
      city: form.city,
      state: form.state,
      pincode: form.pincode,
      status: 'draft',
      needsReapproval: false,
      receiptNumber: null,
      clientSubmissionId: null,
      submittedAt: null,
      reviewedAt: null,
      approvedAt: null,
      updatedAt: new Date().toISOString(),
      photos,
      openCorrections: [],
    };
    const cardRecord = submissionToCardRecord(previewSub);
    const scale = CARD_PX_WIDTH / template.w;
    drawCardFace(ctx, 'front', cardRecord, template, scale, { showGuides: false }).catch(() => {});
  }, [step, form, photos, template, sessionId, sessionName, sectionId, classSectionLabel]);

  if (!isOpen) return null;

  const updateField = (key: keyof WizardFormState, val: string) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setDirty(true);
    setErrorMsg(null);
  };

  const persistDraftToServer = async (): Promise<{ id: string; studentId: string } | null> => {
    if (!form.admissionNumber.trim() || !form.studentName.trim()) {
      setErrorMsg('Admission Number and Student Name are required to save a draft.');
      return null;
    }
    setSavingDraft(true);
    setErrorMsg(null);
    try {
      const res = await api.post<{ submission: StudentSubmissionView }>('/api/submissions', {
        ...form,
        sectionId,
        sessionId,
        action: 'save_draft',
      });
      setForm((prev) => ({
        ...prev,
        id: res.submission.id,
        studentId: res.submission.studentId,
      }));
      setDirty(false);
      localStorage.removeItem(draftStorageKey);
      onSaved();
      onToast('Draft saved to server', 'success');
      return { id: res.submission.id, studentId: res.submission.studentId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save draft';
      setErrorMsg(msg);
      return null;
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePhotoSelect = async (
    fileOrUrl: File | string,
    role: PhotoRole,
    rotation = 0
  ) => {
    setErrorMsg(null);
    setUploadingRole(role);
    try {
      let targetStudentId = form.studentId;
      if (!targetStudentId) {
        const saved = await persistDraftToServer();
        if (!saved) {
          setUploadingRole(null);
          return;
        }
        targetStudentId = saved.studentId;
      }

      const processed = await processAndCheckPhoto(fileOrUrl, { rotation });
      const uploaded = await api.post<PhotoMetadata>(
        '/api/photos/upload',
        {
          studentId: targetStudentId,
          sessionId,
          role,
          dataUrl: processed.dataUrl,
          width: processed.width,
          height: processed.height,
          qualityStatus: processed.qualityStatus,
          qualityWarnings: processed.qualityWarnings,
          confirmed: true,
        },
        2
      );
      setPhotos((prev) => ({ ...prev, [role]: uploaded }));
      onToast(`${role} photograph uploaded`, 'success');
      onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Photo upload failed. Please retry.');
    } finally {
      setUploadingRole(null);
    }
  };

  const handleRemovePhoto = async (role: PhotoRole) => {
    const p = photos[role];
    if (!p) return;
    try {
      await api.delete(`/api/photos/${p.id}`);
      setPhotos((prev) => {
        const copy = { ...prev };
        delete copy[role];
        return copy;
      });
      onSaved();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove photo', 'error');
    }
  };

  const handleSubmitFinal = async () => {
    if (!confirmedAccurate) {
      setErrorMsg('Please confirm that the student details and photographs are accurate.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const action =
        initialStudent?.status === 'correction_required' ? 'resubmit' : 'submit';
      const res = await api.post<{ submission: StudentSubmissionView }>(
        '/api/submissions',
        {
          ...form,
          sectionId,
          sessionId,
          clientSubmissionId,
          action,
        },
        2
      );
      localStorage.removeItem(draftStorageKey);
      setDirty(false);
      setReceipt({
        receiptNumber: res.submission.receiptNumber || res.submission.id.slice(0, 10),
        studentName: res.submission.studentName,
      });
      onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission failed. Your data is safe — please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForNextStudent = () => {
    setForm(EMPTY_FORM());
    setPhotos({});
    setReceipt(null);
    setConfirmedAccurate(false);
    setDirty(false);
    setErrorMsg(null);
    setStep(0);
    setClientSubmissionId(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
  };

  const handleClose = () => {
    if (dirty && !receipt) {
      if (!window.confirm('You have unsaved changes. Leave without saving to server?')) {
        return;
      }
    }
    onClose();
  };

  const photoRoles: Array<{ role: PhotoRole; label: string; required: boolean }> = [
    { role: 'student', label: 'Student Photograph', required: true },
    { role: 'father', label: "Father's Photograph", required: false },
    { role: 'mother', label: "Mother's Photograph", required: false },
    { role: 'guardian', label: 'Authorized Pickup / Guardian', required: false },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl h-[94vh] sm:h-auto sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {initialStudent ? `Student Form: ${initialStudent.studentName}` : 'Add Student Submission'}
            </h2>
            <p className="text-xs text-slate-500">
              {classSectionLabel} &bull; Session {sessionName}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close wizard"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress Indicator */}
        {!receipt && (
          <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 shrink-0 overflow-x-auto">
            <div className="flex items-center justify-between gap-2 min-w-[460px]">
              {STEPS.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStep(idx)}
                  className={`flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                    idx === step
                      ? 'text-[#1E3A8A]'
                      : idx < step
                      ? 'text-[#16A34A]'
                      : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                      idx === step
                        ? 'bg-[#1E3A8A] text-white'
                        : idx < step
                        ? 'bg-emerald-100 text-[#16A34A]'
                        : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Open Corrections Banner */}
          {initialStudent && initialStudent.openCorrections.length > 0 && !receipt && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-1.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                Corrections Requested by Administrator
              </div>
              <ul className="list-disc pl-5 text-xs space-y-0.5">
                {initialStudent.openCorrections.map((c) => (
                  <li key={c.id}>
                    <strong className="capitalize">{c.fieldKey}:</strong> {c.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {receipt ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#16A34A] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">Submission Confirmed!</h3>
                <p className="text-xs text-slate-600 mt-1">
                  <strong>{receipt.studentName}</strong> has been saved to the school database.
                </p>
              </div>
              <div className="inline-block px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                Receipt Number: <strong className="font-mono text-[#1E3A8A]">{receipt.receiptNumber}</strong>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-4 max-w-sm mx-auto">
                <button
                  type="button"
                  onClick={resetForNextStudent}
                  className="flex-1 py-3 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-sm font-semibold"
                >
                  + Submit Next Student
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold"
                >
                  Return to Dashboard
                </button>
              </div>
            </div>
          ) : step === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Admission Number *
                </label>
                <input
                  type="text"
                  required
                  value={form.admissionNumber}
                  onChange={(e) => updateField('admissionNumber', e.target.value)}
                  placeholder="e.g. BB-2601"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Roll Number
                </label>
                <input
                  type="text"
                  value={form.rollNumber}
                  onChange={(e) => updateField('rollNumber', e.target.value)}
                  placeholder="e.g. 01"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Student Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.studentName}
                  onChange={(e) => updateField('studentName', e.target.value)}
                  placeholder="Full legal name"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date of Birth (DD/MM/YYYY) *
                </label>
                <input
                  type="text"
                  value={form.dateOfBirth}
                  onChange={(e) => updateField('dateOfBirth', e.target.value)}
                  placeholder="DD/MM/YYYY"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Blood Group
                </label>
                <select
                  value={form.bloodGroup}
                  onChange={(e) => updateField('bloodGroup', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Select Blood Group...</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mode of Transport
                </label>
                <select
                  value={form.modeOfTransport}
                  onChange={(e) => updateField('modeOfTransport', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Select Transport Mode...</option>
                  {TRANSPORT_MODES.filter(Boolean).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : step === 1 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Father&apos;s Name
                </label>
                <input
                  type="text"
                  value={form.fatherName}
                  onChange={(e) => updateField('fatherName', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Father&apos;s Mobile (10 digits)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={form.fatherMobile}
                  onChange={(e) => updateField('fatherMobile', e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mother&apos;s Name
                </label>
                <input
                  type="text"
                  value={form.motherName}
                  onChange={(e) => updateField('motherName', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mother&apos;s Mobile (10 digits)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={form.motherMobile}
                  onChange={(e) => updateField('motherMobile', e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Guardian Name (if applicable)
                </label>
                <input
                  type="text"
                  value={form.guardianName}
                  onChange={(e) => updateField('guardianName', e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Guardian Relationship &amp; Mobile
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form.guardianRelationship}
                    onChange={(e) => updateField('guardianRelationship', e.target.value)}
                    placeholder="Relation"
                    className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={form.guardianMobile}
                    onChange={(e) => updateField('guardianMobile', e.target.value)}
                    placeholder="Mobile"
                    className="px-3 py-2.5 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Emergency Contact Number
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={form.emergencyContact}
                  onChange={(e) => updateField('emergencyContact', e.target.value)}
                  placeholder="10-digit emergency number"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          ) : step === 2 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Address Line 1
                </label>
                <input
                  type="text"
                  value={form.addressLine1}
                  onChange={(e) => updateField('addressLine1', e.target.value)}
                  placeholder="House / Flat No., Street, Sector"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Address Line 2 (Optional)
                </label>
                <input
                  type="text"
                  value={form.addressLine2}
                  onChange={(e) => updateField('addressLine2', e.target.value)}
                  placeholder="Locality / Landmark"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder="Enter city"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  placeholder="Enter state"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PIN Code (6 digits)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pincode}
                  onChange={(e) => updateField('pincode', e.target.value)}
                  placeholder="6-digit PIN"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          ) : step === 3 ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePhotoSelect(f, activePhotoRole);
                  e.target.value = '';
                }}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {photoRoles.map(({ role, label, required }) => {
                  const p = photos[role];
                  const isBusy = uploadingRole === role;
                  return (
                    <div
                      key={role}
                      className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/70 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                        <span>
                          {label} {required && <span className="text-[#DC2626]">*</span>}
                        </span>
                        {p && (
                          <button
                            type="button"
                            onClick={() => handleRemovePhoto(role)}
                            className="text-red-600 hover:underline flex items-center gap-1 text-[11px]"
                          >
                            <Trash2 className="w-3 h-3" />
                            Remove
                          </button>
                        )}
                      </div>

                      {p ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-3">
                            <img
                              src={p.url}
                              alt={label}
                              className="w-20 h-24 object-cover rounded-lg border border-slate-200 bg-white"
                            />
                            <div className="space-y-1.5 text-[11px] text-slate-600">
                              <div>
                                {p.width}×{p.height}px &bull; {Math.round(p.fileSize / 1024)} KB
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActivePhotoRole(role);
                                    fileInputRef.current?.click();
                                  }}
                                  className="px-2 py-1 rounded-md bg-white border border-slate-200 font-semibold text-slate-700"
                                >
                                  Replace
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePhotoSelect(p.url, role, 90)}
                                  className="px-2 py-1 rounded-md bg-white border border-slate-200 font-semibold text-slate-700 inline-flex items-center gap-1"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  Rotate
                                </button>
                              </div>
                            </div>
                          </div>
                          {p.qualityWarnings.length > 0 && (
                            <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                              {p.qualityWarnings[0]}
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setActivePhotoRole(role);
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-6 border-2 border-dashed border-slate-300 hover:border-[#2563EB] rounded-xl bg-white flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-slate-600"
                        >
                          {isBusy ? (
                            <>
                              <RefreshCw className="w-5 h-5 animate-spin text-[#2563EB]" />
                              <span>Compressing &amp; uploading...</span>
                            </>
                          ) : (
                            <>
                              <Camera className="w-5 h-5 text-[#1E3A8A]" />
                              <span>Tap to Capture or Choose Photo</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : step === 4 ? (
            <div className="space-y-5">
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex flex-col items-center">
                <div className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#1E3A8A]" />
                  Live ID Card Preview
                </div>
                <canvas
                  ref={frontCanvasRef}
                  width={CARD_PX_WIDTH}
                  height={CARD_PX_HEIGHT}
                  className="w-full max-w-[340px] rounded-xl shadow-sm border border-slate-200 bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>Student</span>
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="text-[#2563EB] inline-flex items-center gap-0.5"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  </div>
                  <div>{form.studentName || '—'}</div>
                  <div>Adm: {form.admissionNumber || '—'}</div>
                  <div>DOB: {form.dateOfBirth || '—'}</div>
                  <div>Blood: {form.bloodGroup || 'Not set'}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>Parents</span>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-[#2563EB] inline-flex items-center gap-0.5"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  </div>
                  <div>Father: {form.fatherName || '—'} ({form.fatherMobile || '—'})</div>
                  <div>Mother: {form.motherName || '—'} ({form.motherMobile || '—'})</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>Address</span>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-[#2563EB] inline-flex items-center gap-0.5"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  </div>
                  <div>{form.addressLine1 || '—'}</div>
                  <div>
                    {form.city || '—'} {form.pincode ? `- ${form.pincode}` : ''}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-slate-700 space-y-2">
                <div className="font-bold text-[#1E3A8A]">Ready to Submit</div>
                <p>
                  Submitting <strong>{form.studentName}</strong> ({form.admissionNumber}) for{' '}
                  <strong>{classSectionLabel}</strong>. Your submission will be verified by the
                  school administrator before ID card printing.
                </p>
              </div>
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-slate-200 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={confirmedAccurate}
                  onChange={(e) => setConfirmedAccurate(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm that the student&apos;s name spelling, date of birth, parent contact
                  numbers, and photographs have been verified and are accurate.
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        {!receipt && (
          <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Previous
                </button>
              )}
              <button
                type="button"
                disabled={savingDraft}
                onClick={persistDraftToServer}
                className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                {savingDraft ? 'Saving...' : 'Save Draft'}
              </button>
            </div>

            {step < 5 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="px-5 py-2.5 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitFinal}
                className="px-5 py-2.5 rounded-xl bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Confirm & Submit'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
