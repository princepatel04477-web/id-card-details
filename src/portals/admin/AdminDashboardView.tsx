import React, { useEffect, useState, useCallback } from 'react';
import {
  Users,
  UserCheck,
  FileCheck2,
  Clock,
  FileEdit,
  AlertTriangle,
  CameraOff,
  CheckCircle2,
  Printer,
  PackageCheck,
  ArrowRight,
  FileSpreadsheet,
  UserPlus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import type { DashboardStats } from '../../shared/types';
import type { AdminTab } from './AdminLayout';

interface AdminDashboardViewProps {
  sessionId: string;
  onNavigateTab: (tab: AdminTab, filter?: { status?: string; missingPhoto?: boolean; sectionId?: string }) => void;
  onOpenReview: (submissionId: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  sessionId,
  onNavigateTab,
  onOpenReview,
}) => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<DashboardStats>(
        `/api/admin/dashboard?sessionId=${encodeURIComponent(sessionId)}`
      );
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    if (sessionId) loadDashboard();
  }, [sessionId, loadDashboard]);

  if (loading && !stats) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-24 bg-white rounded-xl border border-slate-200" />
          ))}
        </div>
        <div className="h-64 bg-white rounded-xl border border-slate-200" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-6 text-center space-y-3">
        <p className="text-sm text-red-700 font-medium">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!stats) return null;

  const statCards: Array<{
    label: string;
    value: number;
    icon: React.FC<{ className?: string }>;
    color: string;
    onClick: () => void;
  }> = [
    { label: 'Total Students', value: stats.totalStudents, icon: Users, color: 'text-[#1E3A8A] bg-blue-50', onClick: () => onNavigateTab('students') },
    { label: 'Total Teachers', value: stats.totalTeachers, icon: UserCheck, color: 'text-[#2563EB] bg-blue-50', onClick: () => onNavigateTab('teachers') },
    { label: 'Submitted Forms', value: stats.submittedForms, icon: FileCheck2, color: 'text-sky-700 bg-sky-50', onClick: () => onNavigateTab('students', { status: 'submitted,under_review,resubmitted,approved,ready_to_print,printed,delivered' }) },
    { label: 'Pending Forms', value: stats.pendingForms, icon: Clock, color: 'text-slate-700 bg-slate-100', onClick: () => onNavigateTab('students', { status: 'draft' }) },
    { label: 'Incomplete Drafts', value: stats.incompleteDrafts, icon: FileEdit, color: 'text-slate-600 bg-slate-100', onClick: () => onNavigateTab('students', { status: 'draft' }) },
    { label: 'Awaiting Approval', value: stats.awaitingApproval, icon: Clock, color: 'text-indigo-700 bg-indigo-50', onClick: () => onNavigateTab('submissions') },
    { label: 'Approved Students', value: stats.approvedStudents, icon: CheckCircle2, color: 'text-[#16A34A] bg-emerald-50', onClick: () => onNavigateTab('students', { status: 'approved,ready_to_print,printed,delivered' }) },
    { label: 'Correction Requests', value: stats.correctionRequests, icon: AlertTriangle, color: 'text-[#F59E0B] bg-amber-50', onClick: () => onNavigateTab('corrections') },
    { label: 'Missing Photographs', value: stats.missingPhotographs, icon: CameraOff, color: 'text-[#DC2626] bg-red-50', onClick: () => onNavigateTab('photos') },
    { label: 'Ready to Print', value: stats.readyToPrint, icon: Printer, color: 'text-teal-700 bg-teal-50', onClick: () => onNavigateTab('print') },
    { label: 'Printed Cards', value: stats.printedCards, icon: Printer, color: 'text-violet-700 bg-violet-50', onClick: () => onNavigateTab('print') },
    { label: 'Delivered Cards', value: stats.deliveredCards, icon: PackageCheck, color: 'text-green-700 bg-green-50', onClick: () => onNavigateTab('students', { status: 'delivered' }) },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Administration Dashboard &bull; {stats.sessionName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Overall ID card completion: <strong className="text-[#1E3A8A]">{stats.completionPercentage}%</strong> ({stats.approvedStudents} of {stats.totalStudents} students approved)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('import')}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-semibold text-slate-700 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#1E3A8A]" />
            Import Excel
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('teachers')}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-semibold text-slate-700 flex items-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#1E3A8A]" />
            Invite Teacher
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('print')}
            className="px-3 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Centre
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            aria-label="Refresh dashboard"
            className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 12 Clickable Database-Backed KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="bg-white rounded-xl border border-slate-200 p-3.5 text-left hover:border-[#2563EB] hover:shadow-xs transition-all group"
            >
              <div className="flex items-center justify-between mb-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#2563EB] transition-colors" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{card.value}</div>
              <div className="text-xs text-slate-500 font-medium mt-0.5 truncate">{card.label}</div>
            </button>
          );
        })}
      </div>

      {/* Missing Data Alerts */}
      {stats.missingDataAlerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {stats.missingDataAlerts.map((alert) => (
            <button
              key={alert.type}
              type="button"
              onClick={() =>
                onNavigateTab(
                  alert.type === 'missing_photos' ? 'photos' : 'corrections'
                )
              }
              className="flex items-center justify-between p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-left hover:bg-amber-100/70 transition-colors"
            >
              <div className="flex items-center gap-2.5 text-xs font-medium">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>{alert.message}</span>
              </div>
              <span className="text-xs font-semibold text-amber-800 underline shrink-0 ml-2">
                View
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Class Progress + Pending Approval Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Class-wise completion */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">Class-wise Completion Progress</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('classes')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Manage Classes
            </button>
          </div>
          <div className="space-y-3.5">
            {stats.classProgress.length === 0 ? (
              <p className="text-xs text-slate-500">No classes created for this session yet.</p>
            ) : (
              stats.classProgress.map((cls) => (
                <button
                  key={cls.sectionId}
                  type="button"
                  onClick={() => onNavigateTab('students', { sectionId: cls.sectionId })}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-800 group-hover:text-[#2563EB]">
                      {cls.classSection}
                    </span>
                    <span className="text-slate-500">
                      {cls.approved}/{cls.total} approved ({cls.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] rounded-full transition-all"
                      style={{ width: `${cls.percentage}%` }}
                    />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Pending Approval Queue */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">Pending Approval Queue</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('submissions')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              Open Review Queue
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {stats.pendingApprovalQueue.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                All submitted records have been reviewed.
              </p>
            ) : (
              stats.pendingApprovalQueue.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {item.studentName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.classSection || 'Unassigned'} &bull; Adm: {item.admissionNumber}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                    <button
                      type="button"
                      onClick={() => onOpenReview(item.id)}
                      className="px-2.5 py-1 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172e6e]"
                    >
                      Review
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Submissions & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Recent Submissions</h2>
          <div className="divide-y divide-slate-100">
            {stats.recentSubmissions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{s.studentName}</div>
                  <div className="text-[11px] text-slate-500">
                    {s.classSection} &bull; {s.receiptNumber || s.admissionNumber}
                  </div>
                </div>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('activity')}
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {stats.recentActivity.map((act) => (
              <div key={act.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800">{act.actorName || 'System'}</span>{' '}
                  <span className="text-slate-600">{act.action.replace(/_/g, ' ')}</span>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {new Date(act.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
