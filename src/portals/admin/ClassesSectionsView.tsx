import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Users, Calendar, Lock, Unlock, ArrowRight } from 'lucide-react';
import { api } from '../../services/api';
import type { SchoolClassSection, TeacherSummary } from '../../shared/types';

interface ClassesSectionsViewProps {
  sessionId: string;
  onOpenClassStudents: (sectionId: string) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ClassesSectionsView: React.FC<ClassesSectionsViewProps> = ({
  sessionId,
  onOpenClassStudents,
  onToast,
}) => {
  const [classes, setClasses] = useState<SchoolClassSection[]>([]);
  const [teachers, setTeachers] = useState<TeacherSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [className, setClassName] = useState('');
  const [sectionName, setSectionName] = useState('A');
  const [expectedCount, setExpectedCount] = useState(40);
  const [deadline, setDeadline] = useState('');
  const [submissionsOpen, setSubmissionsOpen] = useState(true);
  const [selectedTeachers, setSelectedTeachers] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [clsData, tData] = await Promise.all([
        api.get<SchoolClassSection[]>(`/api/admin/classes?sessionId=${encodeURIComponent(sessionId)}`),
        api.get<TeacherSummary[]>('/api/admin/teachers'),
      ]);
      setClasses(clsData);
      setTeachers(tData);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load classes', 'error');
    } finally {
      setLoading(false);
    }
  }, [sessionId, onToast]);

  useEffect(() => {
    if (sessionId) load();
  }, [sessionId, load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/admin/classes', {
        sessionId,
        className: className.trim(),
        sectionName: sectionName.trim(),
        expectedCount: Number(expectedCount) || 40,
        submissionDeadline: deadline || null,
        submissionsOpen,
        teacherIds: selectedTeachers,
      });
      onToast(`Saved ${className}-${sectionName}`, 'success');
      setShowModal(false);
      setClassName('');
      setSectionName('A');
      setSelectedTeachers([]);
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save class', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Classes &amp; Sections</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create classes (Nursery–Class 12 or custom), assign teachers, and monitor remaining students.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="px-4 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <Plus className="w-4 h-4" />
          Add Class &amp; Section
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 bg-white rounded-xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.map((c) => (
            <div
              key={c.id}
              className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between hover:border-[#2563EB] transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {c.className}-{c.sectionName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {c.teachers.length > 0
                        ? `Teacher: ${c.teachers.map((t) => t.fullName).join(', ')}`
                        : 'No teacher assigned'}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                      c.submissionsOpen
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {c.submissionsOpen ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    {c.submissionsOpen ? 'Open' : 'Closed'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <div>
                    <span className="text-slate-500">Total Students:</span>{' '}
                    <strong className="text-slate-900">{c.stats.total}</strong>
                    <span className="text-slate-400"> / {c.expectedCount}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Submitted:</span>{' '}
                    <strong className="text-blue-700">{c.stats.submitted}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Pending:</span>{' '}
                    <strong className="text-slate-700">{c.stats.pending}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Corrections:</span>{' '}
                    <strong className="text-amber-700">{c.stats.corrections}</strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">Approved:</span>{' '}
                    <strong className="text-emerald-700">{c.stats.approved + c.stats.printed + c.stats.delivered}</strong>
                  </div>
                </div>

                {c.submissionDeadline && (
                  <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Calendar className="w-3.5 h-3.5" />
                    Deadline: {c.submissionDeadline}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenClassStudents(c.sectionId)}
                className="mt-4 w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-[#1E3A8A] hover:text-white text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                View Class &amp; Remaining Students
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add or Update Class &amp; Section</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Class Name
                  </label>
                  <input
                    type="text"
                    required
                    list="standard-classes"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="e.g. Class 3 or LKG"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                  <datalist id="standard-classes">
                    {['Nursery', 'LKG', 'UKG', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)].map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Section</label>
                  <input
                    type="text"
                    required
                    value={sectionName}
                    onChange={(e) => setSectionName(e.target.value)}
                    placeholder="A"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expected Students
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={expectedCount}
                    onChange={(e) => setExpectedCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Submission Deadline
                  </label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assign Teacher(s)
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                  {teachers.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-xs text-slate-700 p-1">
                      <input
                        type="checkbox"
                        checked={selectedTeachers.includes(t.id)}
                        onChange={(e) =>
                          setSelectedTeachers((prev) =>
                            e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                          )
                        }
                      />
                      <span>{t.fullName}</span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={submissionsOpen}
                  onChange={(e) => setSubmissionsOpen(e.target.checked)}
                />
                Submissions open for teachers
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
