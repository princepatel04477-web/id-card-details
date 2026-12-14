import React, { useState, useEffect } from 'react';
import { Save, Calendar, ArrowUpRight, Archive, CheckCircle2, Database } from 'lucide-react';
import { api } from '../../services/api';
import type { AcademicSession, SchoolSettings } from '../../shared/types';

interface SettingsAcademicViewProps {
  sessions: AcademicSession[];
  onSessionsChanged: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

const CONFIGURABLE_FIELDS = [
  { key: 'studentName', label: 'Student Full Name' },
  { key: 'admissionNumber', label: 'Admission Number' },
  { key: 'dateOfBirth', label: 'Date of Birth' },
  { key: 'fatherMobile', label: 'Parent / Guardian Mobile' },
  { key: 'studentPhoto', label: 'Student Photograph' },
  { key: 'addressLine1', label: 'Address Line 1' },
  { key: 'bloodGroup', label: 'Blood Group' },
  { key: 'pincode', label: 'PIN Code' },
];

export const SettingsAcademicView: React.FC<SettingsAcademicViewProps> = ({
  sessions,
  onSessionsChanged,
  onToast,
}) => {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [saving, setSaving] = useState(false);

  // Academic Year Creation & Promotion
  const [newSessionName, setNewSessionName] = useState('');
  const [fromSessionId, setFromSessionId] = useState('');
  const [toSessionId, setToSessionId] = useState('');
  const [promotionPreview, setPromotionPreview] = useState<
    Array<{ studentId: string; admissionNumber: string; studentName: string; fromClass: string; toClass: string }>
  >([]);

  // Legacy Migration
  const [legacyPreview, setLegacyPreview] = useState<{
    sourceFileFound: boolean;
    totalLegacyRecords: number;
    sampleNames: string[];
  } | null>(null);

  useEffect(() => {
    api.get<SchoolSettings>('/api/admin/settings').then(setSettings).catch(() => {});
  }, []);

  useEffect(() => {
    if (sessions.length >= 1 && !fromSessionId) {
      setFromSessionId(sessions[0].id);
      setToSessionId(sessions[1]?.id || sessions[0].id);
    }
  }, [sessions, fromSessionId]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      await api.put('/api/admin/settings', settings);
      onToast('School settings saved', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionName.trim()) return;
    try {
      await api.post('/api/admin/sessions', { name: newSessionName.trim(), setActive: false });
      onToast(`Created session ${newSessionName}`, 'success');
      setNewSessionName('');
      onSessionsChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create session', 'error');
    }
  };

  const handlePreviewPromotion = async () => {
    const res = await api.post<{ preview: typeof promotionPreview }>('/api/admin/sessions/promote', {
      fromSessionId,
      toSessionId,
      dryRun: true,
    });
    setPromotionPreview(res.preview);
  };

  const handleExecutePromotion = async () => {
    const res = await api.post<{ promotedCount: number }>('/api/admin/sessions/promote', {
      fromSessionId,
      toSessionId,
      dryRun: false,
    });
    onToast(`Promoted ${res.promotedCount} student(s) while preserving historical records`, 'success');
    setPromotionPreview([]);
    onSessionsChanged();
  };

  const handleLegacyDryRun = async () => {
    const res = await api.post<typeof legacyPreview>('/api/admin/migrate-legacy', { dryRun: true });
    setLegacyPreview(res);
  };

  const handleLegacyExecute = async () => {
    const res = await api.post<{ migrated: number }>('/api/admin/migrate-legacy', { dryRun: false });
    onToast(`Migrated ${res.migrated} legacy record(s) without deleting originals`, 'success');
    setLegacyPreview(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">School Settings &amp; Academic Sessions</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure required submission fields, privacy retention, public URL, and academic year promotions.
        </p>
      </div>

      {/* School Settings Form */}
      {settings && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900">School &amp; Privacy Configuration</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">School Name</label>
              <input
                type="text"
                value={settings.schoolName}
                onChange={(e) => setSettings({ ...settings, schoolName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Public Application URL (for Teacher Links &amp; QR)
              </label>
              <input
                type="text"
                value={settings.publicAppUrl}
                onChange={(e) => setSettings({ ...settings, publicAppUrl: e.target.value })}
                placeholder="https://idcards.balbhavan.edu.in"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Data Retention (Days)
              </label>
              <input
                type="number"
                min={30}
                max={3650}
                value={settings.retentionDays}
                onChange={(e) => setSettings({ ...settings, retentionDays: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.allowAiExtraction}
                  onChange={(e) => setSettings({ ...settings, allowAiExtraction: e.target.checked })}
                />
                Allow optional Gemini AI scan extraction (requires school approval)
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Required Fields for Teacher Submission
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {CONFIGURABLE_FIELDS.map((f) => (
                <label key={f.key} className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.requiredFields.includes(f.key)}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        requiredFields: e.target.checked
                          ? [...settings.requiredFields, f.key]
                          : settings.requiredFields.filter((k) => k !== f.key),
                      })
                    }
                  />
                  <span>{f.label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>
      )}

      {/* Academic Sessions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#1E3A8A]" />
            Academic Year Management
          </h2>
          <form onSubmit={handleCreateSession} className="flex items-center gap-2">
            <input
              type="text"
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              placeholder="e.g. 2027-28"
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold"
            >
              Create Session
            </button>
          </form>
        </div>

        <div className="divide-y divide-slate-100 text-xs">
          {sessions.map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900">{s.name}</span>{' '}
                {s.isActive && (
                  <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                    Active
                  </span>
                )}
                {s.isArchived && (
                  <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                    Archived
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!s.isActive && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/admin/sessions/${s.id}/activate`);
                      onSessionsChanged();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#1E3A8A] font-semibold inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Set Active
                  </button>
                )}
                {!s.isArchived && !s.isActive && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/admin/sessions/${s.id}/archive`);
                      onSessionsChanged();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Archive
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Promotion Preview */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div className="text-xs font-bold text-slate-800">
            Promote Students to Next Academic Session (Preserves Historical Records)
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={fromSessionId}
              onChange={(e) => setFromSessionId(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  From: {s.name}
                </option>
              ))}
            </select>
            <ArrowUpRight className="w-4 h-4 text-slate-400" />
            <select
              value={toSessionId}
              onChange={(e) => setToSessionId(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  To: {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handlePreviewPromotion}
              className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 font-semibold"
            >
              Preview Promotion
            </button>
            {promotionPreview.length > 0 && (
              <button
                type="button"
                onClick={handleExecutePromotion}
                className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold"
              >
                Confirm &amp; Promote ({promotionPreview.length})
              </button>
            )}
          </div>
          {promotionPreview.length > 0 && (
            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl p-2 text-[11px] space-y-1">
              {promotionPreview.slice(0, 20).map((p) => (
                <div key={p.studentId} className="flex justify-between">
                  <span>
                    {p.studentName} ({p.admissionNumber})
                  </span>
                  <span className="font-semibold">
                    {p.fromClass} → {p.toClass}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Legacy Migration Utility */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Database className="w-4 h-4 text-[#1E3A8A]" />
          Legacy Data Migration (submissions.json)
        </h2>
        <p className="text-xs text-slate-500">
          Safely preview and import records from legacy <code>submissions.json</code> without deleting existing files.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLegacyDryRun}
            className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold"
          >
            Dry-Run Preview
          </button>
          {legacyPreview && legacyPreview.totalLegacyRecords > 0 && (
            <button
              type="button"
              onClick={handleLegacyExecute}
              className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold"
            >
              Migrate {legacyPreview.totalLegacyRecords} Record(s)
            </button>
          )}
        </div>
        {legacyPreview && (
          <div className="text-xs text-slate-600">
            Legacy file found: <strong>{legacyPreview.sourceFileFound ? 'Yes' : 'No'}</strong> &bull;
            Records detected: <strong>{legacyPreview.totalLegacyRecords}</strong>
          </div>
        )}
      </div>
    </div>
  );
};
