import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Printer,
  PackageCheck,
  Eye,
  MessageCircle,
  CameraOff,
} from 'lucide-react';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import type { SchoolClassSection, StudentSubmissionView } from '../../shared/types';
import { SUBMISSION_STATUSES } from '../../shared/validation';

interface StudentRegisterViewProps {
  sessionId: string;
  initialSearch?: string;
  initialStatus?: string;
  initialSectionId?: string;
  initialMissingPhoto?: boolean;
  onOpenReview: (submissionId: string) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const StudentRegisterView: React.FC<StudentRegisterViewProps> = ({
  sessionId,
  initialSearch = '',
  initialStatus = '',
  initialSectionId = '',
  initialMissingPhoto = false,
  onOpenReview,
  onToast,
}) => {
  const [items, setItems] = useState<StudentSubmissionView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [sectionId, setSectionId] = useState(initialSectionId);
  const [missingPhoto, setMissingPhoto] = useState(initialMissingPhoto);
  const [sortBy, setSortBy] = useState<'updated_at' | 'studentName' | 'admissionNumber' | 'status'>('updated_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [classes, setClasses] = useState<SchoolClassSection[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<null | 'approve' | 'mark_ready_to_print' | 'mark_delivered'>(null);

  useEffect(() => {
    setSearch(initialSearch);
    setDebouncedSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    setStatusFilter(initialStatus);
    setSectionId(initialSectionId);
    setMissingPhoto(initialMissingPhoto);
    setPage(1);
  }, [initialStatus, initialSectionId, initialMissingPhoto]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!sessionId) return;
    api
      .get<SchoolClassSection[]>(`/api/admin/classes?sessionId=${encodeURIComponent(sessionId)}`)
      .then(setClasses)
      .catch(() => {});
  }, [sessionId]);

  const loadStudents = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        sessionId,
        page: String(page),
        pageSize: '25',
        sortBy,
        sortDir,
      });
      if (debouncedSearch) qs.set('search', debouncedSearch);
      if (statusFilter) qs.set('status', statusFilter);
      if (sectionId) qs.set('sectionId', sectionId);
      if (missingPhoto) qs.set('missingPhoto', 'true');

      const res = await api.get<{
        items: StudentSubmissionView[];
        total: number;
        totalPages: number;
      }>(`/api/students?${qs.toString()}`);

      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setSelectedIds([]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load students', 'error');
    } finally {
      setLoading(false);
    }
  }, [sessionId, page, debouncedSearch, statusFilter, sectionId, missingPhoto, sortBy, sortDir, onToast]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.id));
    }
  };

  const executeBulkAction = async () => {
    if (!confirmAction || selectedIds.length === 0) return;
    try {
      const res = await api.post<{ affected: number }>('/api/students/bulk', {
        submissionIds: selectedIds,
        action: confirmAction,
      });
      onToast(`Updated ${res.affected} student record(s)`, 'success');
      setConfirmAction(null);
      loadStudents();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Bulk action failed', 'error');
    }
  };

  const prepareReminderMessage = () => {
    const msg = encodeURIComponent(
      `Reminder from Bal Bhavan International School: Please complete any pending student ID card details & photographs before the submission deadline.`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Student Register</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {total} student record(s) matching current filters
          </p>
        </div>
        <button
          type="button"
          onClick={prepareReminderMessage}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#16A34A] text-xs font-semibold text-slate-700 flex items-center gap-1.5 self-start"
        >
          <MessageCircle className="w-4 h-4 text-[#16A34A]" />
          Prepare Reminder Message
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, admission no, roll no, class..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <select
          value={sectionId}
          onChange={(e) => {
            setSectionId(e.target.value);
            setPage(1);
          }}
          className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
        >
          <option value="">All Classes</option>
          {classes.map((c) => (
            <option key={c.sectionId} value={c.sectionId}>
              {c.className}-{c.sectionName}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
        >
          <option value="">All Statuses</option>
          {SUBMISSION_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st.replace(/_/g, ' ')}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={missingPhoto}
            onChange={(e) => {
              setMissingPhoto(e.target.checked);
              setPage(1);
            }}
          />
          Missing Photo Only
        </label>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-[#1E3A8A] text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold">{selectedIds.length} student(s) selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction('approve')}
              className="px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-green-700 text-xs font-semibold flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve Eligible
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('mark_ready_to_print')}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" />
              Ready to Print
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('mark_delivered')}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              Mark Delivered
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-3 w-10">
                  <input
                    type="checkbox"
                    checked={items.length > 0 && selectedIds.length === items.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th
                  className="py-3 px-3 cursor-pointer hover:text-slate-900"
                  onClick={() => {
                    setSortBy('admissionNumber');
                    setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                  }}
                >
                  Adm No
                </th>
                <th
                  className="py-3 px-3 cursor-pointer hover:text-slate-900"
                  onClick={() => {
                    setSortBy('studentName');
                    setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                  }}
                >
                  Student
                </th>
                <th className="py-3 px-3">Class</th>
                <th className="py-3 px-3">Parent Contact</th>
                <th className="py-3 px-3">Photo</th>
                <th
                  className="py-3 px-3 cursor-pointer hover:text-slate-900"
                  onClick={() => {
                    setSortBy('status');
                    setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                  }}
                >
                  Status
                </th>
                <th className="py-3 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Loading student register...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No students match your filters.
                  </td>
                </tr>
              ) : (
                items.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(st.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                          )
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                      {st.admissionNumber}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{st.studentName}</div>
                      <div className="text-[11px] text-slate-500">Roll: {st.rollNumber || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-700">
                      {st.classSection || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      <div>{st.fatherName || st.motherName || st.guardianName || '—'}</div>
                      <div className="text-[11px] text-slate-400">
                        {st.fatherMobile || st.motherMobile || st.guardianMobile || '—'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {st.photos.student ? (
                        <img
                          src={st.photos.student.url}
                          alt={st.studentName}
                          loading="lazy"
                          className="w-8 h-9 object-cover rounded-md border border-slate-200"
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-red-600">
                          <CameraOff className="w-3.5 h-3.5" />
                          Missing
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={st.status} />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenReview(st.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] hover:text-white text-slate-700 font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Review
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 disabled:opacity-40 flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 disabled:opacity-40 flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 border border-slate-200 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Confirm Bulk Action</h3>
            <p className="text-xs text-slate-600">
              Apply <strong>{confirmAction.replace(/_/g, ' ')}</strong> to{' '}
              <strong>{selectedIds.length}</strong> selected student record(s)?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeBulkAction}
                className="px-3.5 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
