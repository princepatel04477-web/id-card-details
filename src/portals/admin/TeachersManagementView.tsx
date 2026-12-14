import React, { useState, useEffect, useCallback } from 'react';
import {
  UserPlus,
  QrCode,
  Copy,
  Check,
  MessageCircle,
  RefreshCw,
  ShieldOff,
  ShieldCheck,
  AlertTriangle,
  Ban,
} from 'lucide-react';
import { api } from '../../services/api';
import type { SchoolClassSection, TeacherSummary } from '../../shared/types';

interface TeachersManagementViewProps {
  sessionId: string;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

interface InviteResult {
  inviteUrl: string;
  qrDataUrl: string;
  isLocalhost: boolean;
  expiresAt: string;
  teacherName: string;
}

export const TeachersManagementView: React.FC<TeachersManagementViewProps> = ({
  sessionId,
  onToast,
}) => {
  const [teachers, setTeachers] = useState<TeacherSummary[]>([]);
  const [classes, setClasses] = useState<SchoolClassSection[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [inviteModal, setInviteModal] = useState<InviteResult | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tData, cData] = await Promise.all([
        api.get<TeacherSummary[]>('/api/admin/teachers'),
        api.get<SchoolClassSection[]>(`/api/admin/classes?sessionId=${encodeURIComponent(sessionId)}`),
      ]);
      setTeachers(tData);
      setClasses(cData);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load teachers', 'error');
    } finally {
      setLoading(false);
    }
  }, [sessionId, onToast]);

  useEffect(() => {
    if (sessionId) load();
  }, [sessionId, load]);

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post<{
        inviteUrl: string;
        qrDataUrl: string;
        isLocalhost: boolean;
        expiresAt: string;
      }>('/api/admin/teachers', {
        fullName: fullName.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        sectionIds,
      });
      onToast(`Teacher ${fullName} added and invitation generated`, 'success');
      setShowAddModal(false);
      setInviteModal({ ...res, teacherName: fullName.trim() });
      setFullName('');
      setEmail('');
      setMobile('');
      setSectionIds([]);
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add teacher', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateInvite = async (teacher: TeacherSummary) => {
    try {
      const res = await api.post<{
        inviteUrl: string;
        qrDataUrl: string;
        isLocalhost: boolean;
        expiresAt: string;
      }>(`/api/admin/teachers/${teacher.id}/invite`, {});
      setInviteModal({ ...res, teacherName: teacher.fullName });
      onToast('New expiring invitation link generated', 'success');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate invite', 'error');
    }
  };

  const handleRevokeInvite = async (teacher: TeacherSummary) => {
    try {
      await api.post(`/api/admin/teachers/${teacher.id}/revoke-invite`, {});
      onToast(`Revoked active invitation for ${teacher.fullName}`, 'info');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not revoke invite', 'error');
    }
  };

  const handleToggleActive = async (teacher: TeacherSummary) => {
    try {
      await api.patch(`/api/admin/teachers/${teacher.id}`, { isActive: !teacher.isActive });
      onToast(
        `${teacher.fullName} access ${!teacher.isActive ? 'enabled' : 'disabled'}`,
        'info'
      );
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update teacher', 'error');
    }
  };

  const copyLink = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    onToast('Invitation link copied', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const openWhatsApp = (url: string, teacherName: string) => {
    const msg = encodeURIComponent(
      `Hello ${teacherName}, please use this secure invitation link to activate your Bal Bhavan ID Card Teacher Portal:\n${url}\n\nNote: This link expires in 7 days.`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Teachers &amp; Secure Invitations</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Assign classes, manage access, and share expiring, revocable teacher invitation links &amp; local QR codes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <UserPlus className="w-4 h-4" />
          Invite Teacher
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Teacher</th>
                <th className="py-3 px-4">Assigned Classes</th>
                <th className="py-3 px-4">Submission Progress</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Last Activity</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Loading teachers...
                  </td>
                </tr>
              ) : teachers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No teachers added yet.
                  </td>
                </tr>
              ) : (
                teachers.map((t) => {
                  const totalAssigned = t.assignedSections.reduce((a, s) => a + s.totalStudents, 0);
                  const totalSubmitted = t.assignedSections.reduce((a, s) => a + s.submittedCount, 0);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{t.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.email} {t.mobile ? `• ${t.mobile}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {t.assignedSections.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {t.assignedSections.map((s) => (
                              <span
                                key={s.sectionId}
                                className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A] font-medium text-[11px]"
                              >
                                {s.classSection}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">{totalSubmitted}</span>
                        <span className="text-slate-400"> / {totalAssigned} students</span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            t.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {t.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {t.lastActiveAt ? new Date(t.lastActiveAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRegenerateInvite(t)}
                            title="Generate / Regenerate Invitation Link & QR"
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#1E3A8A] hover:bg-blue-100 font-semibold inline-flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Invite
                          </button>
                          {t.activeInvitation && (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(t)}
                              title="Revoke active invitation"
                              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleActive(t)}
                            title={t.isActive ? 'Disable teacher access' : 'Enable teacher access'}
                            className={`p-1.5 rounded-lg ${
                              t.isActive
                                ? 'text-slate-500 hover:text-red-600 hover:bg-red-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                          >
                            {t.isActive ? (
                              <ShieldOff className="w-3.5 h-3.5" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Teacher Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Invite Class Teacher</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCreateTeacher} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Sunita Mehta"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teacher@balbhavan.edu.in"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mobile Number (Optional)
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assign Classes &amp; Sections
                </label>
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                  {classes.map((c) => (
                    <label key={c.sectionId} className="flex items-center gap-2 text-xs text-slate-700 p-1">
                      <input
                        type="checkbox"
                        checked={sectionIds.includes(c.sectionId)}
                        onChange={(e) =>
                          setSectionIds((prev) =>
                            e.target.checked
                              ? [...prev, c.sectionId]
                              : prev.filter((id) => id !== c.sectionId)
                          )
                        }
                      />
                      <span>
                        {c.className}-{c.sectionName}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {saving ? 'Generating Invite...' : 'Create & Generate Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invitation QR & Link Modal */}
      {inviteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Invitation for {inviteModal.teacherName}
              </h3>
              <button
                type="button"
                onClick={() => setInviteModal(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <div className="p-5 space-y-4">
              {inviteModal.isLocalhost && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                  <div>
                    <strong>Localhost URL detected:</strong> Teachers on mobile phones cannot open{' '}
                    <code>localhost</code>. Configure your public <code>APP_URL</code> in Settings
                    before sharing externally.
                  </div>
                </div>
              )}

              <div className="flex flex-col items-center p-4 bg-slate-50 rounded-xl border border-slate-200">
                <img
                  src={inviteModal.qrDataUrl}
                  alt="Locally generated invitation QR code"
                  className="w-44 h-44 bg-white p-2 rounded-xl border border-slate-200"
                />
                <span className="text-[11px] text-slate-500 mt-2">
                  Locally generated QR code &bull; Expires{' '}
                  {new Date(inviteModal.expiresAt).toLocaleDateString()}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteModal.inviteUrl}
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => copyLink(inviteModal.inviteUrl)}
                  className="px-3 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => openWhatsApp(inviteModal.inviteUrl, inviteModal.teacherName)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                Prepare WhatsApp Invitation (No Student Data)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
