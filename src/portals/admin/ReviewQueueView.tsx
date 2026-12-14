import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Save,
  ChevronLeft,
  ChevronRight,
  History,
  CameraOff,
} from 'lucide-react';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import { submissionToCardRecord } from '../../utils/submissionMapper';
import { BAL_BHAVAN_DEFAULT_TEMPLATE } from '../../utils/cardTemplates';
import { drawCardFace, CARD_PX_WIDTH, CARD_PX_HEIGHT } from '../../utils/cardRenderer';
import type { StudentSubmissionView } from '../../shared/types';
import type { CardTemplate } from '../../types/idcard';

interface ReviewQueueViewProps {
  sessionId: string;
  mode: 'submissions' | 'corrections';
  selectedSubmissionId: string | null;
  onSelectSubmission: (id: string) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ReviewQueueView: React.FC<ReviewQueueViewProps> = ({
  sessionId,
  mode,
  selectedSubmissionId,
  onSelectSubmission,
  onToast,
}) => {
  const [queue, setQueue] = useState<StudentSubmissionView[]>([]);
  const [active, setActive] = useState<StudentSubmissionView | null>(null);
  const [revisions, setRevisions] = useState<
    Array<{ id: string; previousStatus: string | null; newStatus: string; note: string; createdAt: string; changedByName: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Editable admin fields
  const [editForm, setEditForm] = useState<Partial<StudentSubmissionView>>({});
  const [showCorrModal, setShowCorrModal] = useState(false);
  const [corrField, setCorrField] = useState('studentPhoto');
  const [corrReason, setCorrReason] = useState('');

  const [template, setTemplate] = useState<CardTemplate>(BAL_BHAVAN_DEFAULT_TEMPLATE);
  const [cardSide, setCardSide] = useState<'front' | 'back'>('front');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const loadQueue = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const statusParam =
        mode === 'corrections'
          ? 'correction_required'
          : 'submitted,under_review,resubmitted';
      const res = await api.get<{ items: StudentSubmissionView[] }>(
        `/api/students?sessionId=${encodeURIComponent(sessionId)}&status=${statusParam}&pageSize=100`
      );
      setQueue(res.items);
      if (!selectedSubmissionId && res.items.length > 0) {
        onSelectSubmission(res.items[0].id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load review queue', 'error');
    } finally {
      setLoading(false);
    }
  }, [sessionId, mode, selectedSubmissionId, onSelectSubmission, onToast]);

  useEffect(() => {
    loadQueue();
    api
      .get<Array<{ template: CardTemplate; isDefault: boolean }>>('/api/templates')
      .then((list) => {
        const def = list.find((t) => t.isDefault) || list[0];
        if (def?.template) setTemplate(def.template);
      })
      .catch(() => {});
  }, [loadQueue]);

  useEffect(() => {
    if (!selectedSubmissionId) {
      setActive(null);
      return;
    }
    api
      .get<{ submission: StudentSubmissionView; revisions: typeof revisions }>(
        `/api/submissions/${selectedSubmissionId}`
      )
      .then((res) => {
        setActive(res.submission);
        setEditForm(res.submission);
        setRevisions(res.revisions || []);
      })
      .catch(() => {});
  }, [selectedSubmissionId]);

  useEffect(() => {
    if (!active || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const merged: StudentSubmissionView = { ...active, ...editForm };
    const cardRecord = submissionToCardRecord(merged);
    const scale = CARD_PX_WIDTH / template.w;
    drawCardFace(ctx, cardSide, cardRecord, template, scale, { showGuides: false }).catch(() => {});
  }, [active, editForm, template, cardSide]);

  const currentIdx = queue.findIndex((q) => q.id === selectedSubmissionId);

  const handleSaveChanges = async () => {
    if (!active) return;
    setSaving(true);
    try {
      const res = await api.post<{ submission: StudentSubmissionView }>('/api/submissions', {
        id: active.id,
        studentId: active.studentId,
        sectionId: active.sectionId,
        sessionId: active.sessionId,
        admissionNumber: editForm.admissionNumber || active.admissionNumber,
        rollNumber: editForm.rollNumber ?? active.rollNumber,
        studentName: editForm.studentName || active.studentName,
        dateOfBirth: editForm.dateOfBirth ?? active.dateOfBirth,
        bloodGroup: editForm.bloodGroup ?? active.bloodGroup,
        modeOfTransport: editForm.modeOfTransport ?? active.modeOfTransport,
        fatherName: editForm.fatherName ?? active.fatherName,
        fatherMobile: editForm.fatherMobile ?? active.fatherMobile,
        motherName: editForm.motherName ?? active.motherName,
        motherMobile: editForm.motherMobile ?? active.motherMobile,
        guardianName: editForm.guardianName ?? active.guardianName,
        guardianRelationship: editForm.guardianRelationship ?? active.guardianRelationship,
        guardianMobile: editForm.guardianMobile ?? active.guardianMobile,
        emergencyContact: editForm.emergencyContact ?? active.emergencyContact,
        addressLine1: editForm.addressLine1 ?? active.addressLine1,
        addressLine2: editForm.addressLine2 ?? active.addressLine2,
        city: editForm.city ?? active.city,
        state: editForm.state ?? active.state,
        pincode: editForm.pincode ?? active.pincode,
        action: 'admin_save',
      });
      setActive(res.submission);
      onToast(
        res.submission.needsReapproval
          ? 'Changes saved. Re-approval required before printing.'
          : 'Changes saved.',
        'success'
      );
      loadQueue();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save changes', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!active) return;
    setSaving(true);
    try {
      await api.post(`/api/submissions/${active.id}/approve`, {});
      onToast(`Approved ${active.studentName}`, 'success');
      const next = queue[currentIdx + 1] || queue[currentIdx - 1];
      if (next) onSelectSubmission(next.id);
      else onSelectSubmission('');
      loadQueue();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !corrReason.trim()) return;
    setSaving(true);
    try {
      await api.post(`/api/submissions/${active.id}/request-correction`, {
        items: [{ fieldKey: corrField, reason: corrReason.trim() }],
      });
      onToast('Correction requested and teacher notified', 'info');
      setShowCorrModal(false);
      setCorrReason('');
      loadQueue();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not request correction', 'error');
    } finally {
      setSaving(false);
    }
  };

  const validationWarnings: string[] = [];
  if (active) {
    if (!active.photos.student) validationWarnings.push('Missing student passport photograph.');
    if (!active.dateOfBirth) validationWarnings.push('Date of birth is empty.');
    if (!active.fatherMobile && !active.motherMobile && !active.guardianMobile) {
      validationWarnings.push('No parent or guardian mobile number provided.');
    }
    if (!active.addressLine1) validationWarnings.push('Address line 1 is empty.');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {mode === 'corrections' ? 'Pending Corrections' : 'Submission Review Queue'}
          </h1>
          <p className="text-xs text-slate-500">
            {queue.length} record(s) in queue
          </p>
        </div>

        {queue.length > 0 && (
          <select
            value={selectedSubmissionId || ''}
            onChange={(e) => onSelectSubmission(e.target.value)}
            className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2 font-medium"
          >
            {queue.map((q) => (
              <option key={q.id} value={q.id}>
                {q.studentName} ({q.classSection}) — {q.status.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading && !active ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          Loading review workspace...
        </div>
      ) : !active ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          No submissions currently in this queue.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-bold text-slate-900">{active.studentName}</span>
              <span className="text-xs text-slate-500">
                {active.classSection} &bull; Adm: {active.admissionNumber}
              </span>
              <StatusBadge status={active.status} />
            </div>
            {active.receiptNumber && (
              <span className="text-xs font-mono text-slate-500">
                Receipt: {active.receiptNumber}
              </span>
            )}
          </div>

          {/* Split Screen */}
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Left Side: Details, Contact, Address, Revision History */}
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Student Name</label>
                  <input
                    type="text"
                    value={editForm.studentName || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, studentName: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Admission No</label>
                  <input
                    type="text"
                    value={editForm.admissionNumber || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, admissionNumber: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Date of Birth</label>
                  <input
                    type="text"
                    value={editForm.dateOfBirth || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, dateOfBirth: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Blood Group</label>
                  <input
                    type="text"
                    value={editForm.bloodGroup || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, bloodGroup: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Father Name</label>
                  <input
                    type="text"
                    value={editForm.fatherName || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, fatherName: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Father Mobile</label>
                  <input
                    type="text"
                    value={editForm.fatherMobile || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, fatherMobile: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Mother Name</label>
                  <input
                    type="text"
                    value={editForm.motherName || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, motherName: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Mother Mobile</label>
                  <input
                    type="text"
                    value={editForm.motherMobile || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, motherMobile: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Address Line 1</label>
                  <input
                    type="text"
                    value={editForm.addressLine1 || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, addressLine1: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">City</label>
                  <input
                    type="text"
                    value={editForm.city || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={editForm.pincode || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, pincode: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Revision History */}
              <div className="border-t border-slate-100 pt-3">
                <div className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Submission Revision History
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1.5 text-[11px] text-slate-600">
                  {revisions.map((r) => (
                    <div key={r.id} className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg">
                      <span>
                        <strong>{r.changedByName}</strong>: {r.newStatus.replace(/_/g, ' ')} ({r.note})
                      </span>
                      <span className="text-slate-400">
                        {new Date(r.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Side: Photos, Live ID Card Preview, Validation Warnings */}
            <div className="p-5 space-y-5 bg-slate-50/40">
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">Uploaded Photographs</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['student', 'father', 'mother', 'guardian'] as const).map((role) => {
                    const p = active.photos[role];
                    return (
                      <div key={role} className="text-center">
                        {p ? (
                          <img
                            src={p.url}
                            alt={role}
                            className="w-full h-24 object-cover rounded-lg border border-slate-200 bg-white"
                          />
                        ) : (
                          <div className="w-full h-24 rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-[10px] text-slate-400">
                            <CameraOff className="w-4 h-4 mb-1" />
                            None
                          </div>
                        )}
                        <span className="text-[11px] font-medium text-slate-600 capitalize mt-1 block">
                          {role}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700">Live ID Card Preview</span>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCardSide('front')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${
                        cardSide === 'front' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600'
                      }`}
                    >
                      Front
                    </button>
                    <button
                      type="button"
                      onClick={() => setCardSide('back')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${
                        cardSide === 'back' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600'
                      }`}
                    >
                      Back
                    </button>
                  </div>
                </div>
                <canvas
                  ref={canvasRef}
                  width={CARD_PX_WIDTH}
                  height={CARD_PX_HEIGHT}
                  className="w-full max-w-[360px] mx-auto rounded-xl border border-slate-200 shadow-xs bg-white"
                />
              </div>

              {validationWarnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                    Validation Warnings
                  </div>
                  <ul className="list-disc pl-5 text-[11px]">
                    {validationWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() => onSelectSubmission(queue[currentIdx - 1].id)}
                className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 disabled:opacity-40 flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous Student
              </button>
              <button
                type="button"
                disabled={currentIdx < 0 || currentIdx >= queue.length - 1}
                onClick={() => onSelectSubmission(queue[currentIdx + 1].id)}
                className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 disabled:opacity-40 flex items-center gap-1"
              >
                Next Student
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveChanges}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                Save Changes
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowCorrModal(true)}
                className="px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Request Correction
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleApprove}
                className="px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Approve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Correction Modal */}
      {showCorrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-slate-200 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Request Field Correction</h3>
            <form onSubmit={handleRequestCorrection} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Field Requiring Correction
                </label>
                <select
                  value={corrField}
                  onChange={(e) => setCorrField(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                >
                  <option value="studentPhoto">Student Photograph</option>
                  <option value="studentName">Student Name Spelling</option>
                  <option value="dateOfBirth">Date of Birth</option>
                  <option value="fatherMobile">Father Mobile Number</option>
                  <option value="motherMobile">Mother Mobile Number</option>
                  <option value="addressLine1">Address</option>
                  <option value="bloodGroup">Blood Group</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason / Instruction for Teacher
                </label>
                <textarea
                  required
                  rows={3}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Student photograph is blurry — please re-upload in daylight."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCorrModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#F59E0B] text-white text-xs font-semibold"
                >
                  Send Correction Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
