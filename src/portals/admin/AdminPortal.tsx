import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { api } from '../../services/api';
import { AdminLayout, AdminTab } from './AdminLayout';
import type { AcademicSession } from '../../shared/types';

const AdminDashboardView = lazy(() =>
  import('./AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const StudentRegisterView = lazy(() =>
  import('./StudentRegisterView').then((m) => ({ default: m.StudentRegisterView }))
);
const ClassesSectionsView = lazy(() =>
  import('./ClassesSectionsView').then((m) => ({ default: m.ClassesSectionsView }))
);
const TeachersManagementView = lazy(() =>
  import('./TeachersManagementView').then((m) => ({ default: m.TeachersManagementView }))
);
const ReviewQueueView = lazy(() =>
  import('./ReviewQueueView').then((m) => ({ default: m.ReviewQueueView }))
);
const PhotoVerificationView = lazy(() =>
  import('./PhotoVerificationView').then((m) => ({ default: m.PhotoVerificationView }))
);
const IdCardDesignerView = lazy(() =>
  import('./IdCardDesignerView').then((m) => ({ default: m.IdCardDesignerView }))
);
const PrintCentreView = lazy(() =>
  import('./PrintCentreView').then((m) => ({ default: m.PrintCentreView }))
);
const ExcelImportView = lazy(() =>
  import('./ExcelImportView').then((m) => ({ default: m.ExcelImportView }))
);
const ReportsExportsView = lazy(() =>
  import('./ReportsExportsView').then((m) => ({ default: m.ReportsExportsView }))
);
const ActivityHistoryView = lazy(() =>
  import('./ActivityHistoryView').then((m) => ({ default: m.ActivityHistoryView }))
);
const SettingsAcademicView = lazy(() =>
  import('./SettingsAcademicView').then((m) => ({ default: m.SettingsAcademicView }))
);

export const AdminPortal: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({ onToast }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<{
    status?: string;
    sectionId?: string;
    missingPhoto?: boolean;
  }>({});
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const data = await api.get<AcademicSession[]>('/api/admin/sessions');
      setSessions(data);
      setSelectedSessionId((prev) => {
        if (prev && data.some((s) => s.id === prev)) return prev;
        return data.find((s) => s.isActive)?.id || data[0]?.id || '';
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load sessions', 'error');
    }
  }, [onToast]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const activeSession = sessions.find((s) => s.id === selectedSessionId) || sessions[0];

  const handleNavigateTab = (
    tab: AdminTab,
    filter?: { status?: string; missingPhoto?: boolean; sectionId?: string }
  ) => {
    if (filter) {
      setStudentFilter(filter);
    } else if (tab === 'students') {
      setStudentFilter({});
    }
    setActiveTab(tab);
  };

  const handleOpenReview = (submissionId: string) => {
    setReviewSubmissionId(submissionId);
    setActiveTab('submissions');
  };

  return (
    <AdminLayout
      activeTab={activeTab}
      onSelectTab={(t) => handleNavigateTab(t)}
      sessions={sessions}
      selectedSessionId={selectedSessionId}
      onSelectSession={setSelectedSessionId}
      globalSearch={globalSearch}
      onGlobalSearch={(q) => {
        setGlobalSearch(q);
        if (q.trim() && activeTab !== 'students') {
          setActiveTab('students');
        }
      }}
    >
      <Suspense
        fallback={
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            Loading module...
          </div>
        }
      >
        {activeTab === 'dashboard' && (
          <AdminDashboardView
            sessionId={selectedSessionId}
            onNavigateTab={handleNavigateTab}
            onOpenReview={handleOpenReview}
          />
        )}

        {activeTab === 'students' && (
          <StudentRegisterView
            sessionId={selectedSessionId}
            initialSearch={globalSearch}
            initialStatus={studentFilter.status}
            initialSectionId={studentFilter.sectionId}
            initialMissingPhoto={studentFilter.missingPhoto}
            onOpenReview={handleOpenReview}
            onToast={onToast}
          />
        )}

        {activeTab === 'classes' && (
          <ClassesSectionsView
            sessionId={selectedSessionId}
            onOpenClassStudents={(sectionId) => handleNavigateTab('students', { sectionId })}
            onToast={onToast}
          />
        )}

        {activeTab === 'teachers' && (
          <TeachersManagementView sessionId={selectedSessionId} onToast={onToast} />
        )}

        {(activeTab === 'submissions' || activeTab === 'corrections') && (
          <ReviewQueueView
            sessionId={selectedSessionId}
            mode={activeTab}
            selectedSubmissionId={reviewSubmissionId}
            onSelectSubmission={setReviewSubmissionId}
            onToast={onToast}
          />
        )}

        {activeTab === 'photos' && (
          <PhotoVerificationView sessionId={selectedSessionId} onOpenReview={handleOpenReview} />
        )}

        {activeTab === 'designer' && <IdCardDesignerView onToast={onToast} />}

        {activeTab === 'print' && (
          <PrintCentreView sessionId={selectedSessionId} onToast={onToast} />
        )}

        {activeTab === 'import' && (
          <ExcelImportView
            sessionId={selectedSessionId}
            sessionName={activeSession?.name || '2026-27'}
            onImportComplete={() => handleNavigateTab('students')}
            onToast={onToast}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsExportsView
            sessionId={selectedSessionId}
            sessionName={activeSession?.name || '2026-27'}
            onToast={onToast}
          />
        )}

        {activeTab === 'activity' && <ActivityHistoryView />}

        {activeTab === 'settings' && (
          <SettingsAcademicView
            sessions={sessions}
            onSessionsChanged={loadSessions}
            onToast={onToast}
          />
        )}
      </Suspense>
    </AdminLayout>
  );
};
