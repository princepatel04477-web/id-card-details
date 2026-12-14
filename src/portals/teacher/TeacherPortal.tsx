import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Plus,
  FileEdit,
  LogOut,
  Wifi,
  WifiOff,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import { NotificationBell } from '../../components/common/NotificationBell';
import { StudentWizardModal } from './StudentWizardModal';
import type { StudentSubmissionView } from '../../shared/types';

type TeacherTab = 'all' | 'pending' | 'drafts' | 'submitted' | 'corrections' | 'approved';

export const TeacherPortal: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({ onToast }) => {
  const { user, logout, isOnline } = useAuth();
  const sections = user?.assignedSections || [];
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    sections[0]?.sectionId || ''
  );
  const [students, setStudents] = useState<StudentSubmissionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<TeacherTab>('all');

  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentSubmissionView | null>(null);

  const activeSection = sections.find((s) => s.sectionId === selectedSectionId) || sections[0];

  const loadStudents = useCallback(async () => {
    if (!activeSection) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get<{ items: StudentSubmissionView[] }>(
        `/api/students?sectionId=${encodeURIComponent(activeSection.sectionId)}&pageSize=200`
      );
      setStudents(res.items);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load class register', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeSection, onToast]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const totalCount = students.length;
  const submittedCount = students.filter((s) => s.status !== 'draft').length;
  const remainingCount = students.filter((s) => s.status === 'draft').length;
  const correctionsCount = students.filter((s) => s.status === 'correction_required').length;
  const firstDraft = students.find((s) => s.status === 'draft');

  const filtered = students.filter((s) => {
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const match =
        s.studentName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q);
      if (!match) return false;
    }
    switch (tab) {
      case 'pending':
      case 'drafts':
        return s.status === 'draft';
      case 'submitted':
        return ['submitted', 'under_review', 'resubmitted'].includes(s.status);
      case 'corrections':
        return s.status === 'correction_required';
      case 'approved':
        return ['approved', 'ready_to_print', 'printed', 'delivered'].includes(s.status);
      default:
        return true;
    }
  });

  const openWizard = (student: StudentSubmissionView | null) => {
    setEditingStudent(student);
    setWizardOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Sticky Mobile-First Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                Welcome, {user?.fullName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {activeSection
                  ? `${activeSection.className}-${activeSection.sectionName} • ${activeSection.sessionName}`
                  : 'No class assigned'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium ${
                isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            </span>
            <NotificationBell />
            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-5 space-y-5">
        {/* Class Switcher if multiple classes assigned */}
        {sections.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {sections.map((sec) => (
              <button
                key={sec.sectionId}
                type="button"
                onClick={() => setSelectedSectionId(sec.sectionId)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                  activeSection?.sectionId === sec.sectionId
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {sec.className}-{sec.sectionName}
              </button>
            ))}
          </div>
        )}

        {/* Summary Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5">
            <div className="text-xl font-bold text-slate-900">{totalCount}</div>
            <div className="text-xs text-slate-500 font-medium">Total Students</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3.5">
            <div className="text-xl font-bold text-[#2563EB]">{submittedCount}</div>
            <div className="text-xs text-slate-500 font-medium">Submitted</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3.5">
            <div className="text-xl font-bold text-slate-700">{remainingCount}</div>
            <div className="text-xs text-slate-500 font-medium">Remaining</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3.5">
            <div className="text-xl font-bold text-[#F59E0B]">{correctionsCount}</div>
            <div className="text-xs text-slate-500 font-medium">Corrections</div>
          </div>
        </div>

        {/* Primary Touch Actions */}
        {activeSection && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {firstDraft && (
              <button
                type="button"
                onClick={() => openWizard(firstDraft)}
                className="py-3.5 px-4 rounded-xl bg-white border-2 border-[#1E3A8A] text-[#1E3A8A] font-bold text-sm flex items-center justify-center gap-2 shadow-2xs"
              >
                <FileEdit className="w-4 h-4" />
                Continue Draft ({firstDraft.studentName})
              </button>
            )}
            <button
              type="button"
              onClick={() => openWizard(null)}
              className="py-3.5 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-2xs"
            >
              <Plus className="w-4 h-4" />
              Add Student
            </button>
          </div>
        )}

        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student by name, admission no, or roll no..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['all', 'All'],
              ['pending', 'Pending'],
              ['drafts', 'Drafts'],
              ['submitted', 'Submitted'],
              ['corrections', 'Corrections'],
              ['approved', 'Approved'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === id
                  ? 'bg-[#1E3A8A] text-white'
                  : 'bg-white text-slate-600 border border-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Student List */}
        <div className="space-y-2.5">
          {loading ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Loading class register...
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              No students found in this filter.
            </div>
          ) : (
            filtered.map((s) => {
              const initials = s.studentName
                .split(' ')
                .map((p) => p[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();
              return (
                <div
                  key={s.id}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {s.photos.student ? (
                      <img
                        src={s.photos.student.url}
                        alt={s.studentName}
                        loading="lazy"
                        className="w-11 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-12 rounded-lg bg-slate-100 text-slate-600 font-bold text-xs flex items-center justify-center shrink-0">
                        {initials || 'ST'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {s.studentName}
                      </div>
                      <div className="text-xs text-slate-500">
                        Adm: {s.admissionNumber} &bull; Roll: {s.rollNumber || '—'}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={s.status} />
                        {s.status === 'correction_required' && s.openCorrections[0] && (
                          <span className="text-[11px] text-amber-800 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {s.openCorrections[0].reason}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openWizard(s)}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold shrink-0 ${
                      s.status === 'correction_required'
                        ? 'bg-[#F59E0B] text-white'
                        : s.status === 'draft'
                        ? 'bg-[#1E3A8A] text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {s.status === 'correction_required'
                      ? 'Fix'
                      : s.status === 'draft'
                      ? 'Fill Form'
                      : 'View / Edit'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </main>

      {activeSection && (
        <StudentWizardModal
          isOpen={wizardOpen}
          initialStudent={editingStudent}
          sectionId={activeSection.sectionId}
          classSectionLabel={`${activeSection.className}-${activeSection.sectionName}`}
          sessionId={activeSection.sessionId}
          sessionName={activeSection.sessionName}
          onClose={() => setWizardOpen(false)}
          onSaved={loadStudents}
          onToast={onToast}
        />
      )}
    </div>
  );
};
