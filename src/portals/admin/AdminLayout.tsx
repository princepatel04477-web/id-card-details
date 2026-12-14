import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  School,
  UserCheck,
  Inbox,
  AlertTriangle,
  Camera,
  Palette,
  Printer,
  FileSpreadsheet,
  BarChart3,
  History,
  Settings,
  Menu,
  X,
  Search,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Wifi,
  WifiOff,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { NotificationBell } from '../../components/common/NotificationBell';
import type { AcademicSession } from '../../shared/types';

export type AdminTab =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'teachers'
  | 'submissions'
  | 'corrections'
  | 'photos'
  | 'designer'
  | 'print'
  | 'import'
  | 'reports'
  | 'activity'
  | 'settings';

interface AdminLayoutProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  sessions: AcademicSession[];
  selectedSessionId: string;
  onSelectSession: (sessionId: string) => void;
  globalSearch: string;
  onGlobalSearch: (q: string) => void;
  schoolName?: string;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'classes', label: 'Classes & Sections', icon: School },
  { id: 'teachers', label: 'Teachers', icon: UserCheck },
  { id: 'submissions', label: 'Submissions', icon: Inbox },
  { id: 'corrections', label: 'Corrections', icon: AlertTriangle },
  { id: 'photos', label: 'Photo Verification', icon: Camera },
  { id: 'designer', label: 'ID Card Designer', icon: Palette },
  { id: 'print', label: 'Print Centre', icon: Printer },
  { id: 'import', label: 'Import & Export', icon: FileSpreadsheet },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'activity', label: 'Activity History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  activeTab,
  onSelectTab,
  sessions,
  selectedSessionId,
  onSelectSession,
  globalSearch,
  onGlobalSearch,
  schoolName = 'Bal Bhavan International School',
  children,
}) => {
  const { user, logout, isOnline } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab !== 'students') {
      onSelectTab('students');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-white border-r border-slate-200 flex flex-col transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">Bal Bhavan</div>
                <div className="text-[11px] text-slate-500 truncate">ID Card Admin 2.0</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5" aria-label="Admin Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileMenuOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 shrink-0">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">{user?.fullName}</div>
                <div className="text-[11px] text-slate-500 capitalize">{user?.role}</div>
              </div>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#DC2626] hover:bg-red-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              className="w-full flex justify-center p-2 rounded-xl text-slate-500 hover:text-[#DC2626] hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200 sticky top-0 z-30 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:block truncate">
              <span className="text-sm font-bold text-slate-900">{schoolName}</span>
            </div>
          </div>

          {/* Global Search */}
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-md">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearch(e.target.value)}
                placeholder="Search student, admission no, roll no, class..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>
          </form>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <select
              aria-label="Academic Session"
              value={selectedSessionId}
              onChange={(e) => onSelectSession(e.target.value)}
              className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#2563EB]"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  Session {s.name} {s.isActive ? '(Active)' : s.isArchived ? '(Archived)' : ''}
                </option>
              ))}
            </select>

            <span
              className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium ${
                isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {isOnline ? 'Online' : 'Offline'}
            </span>

            <NotificationBell
              onNavigate={(path) => {
                if (path.includes('submissions')) onSelectTab('submissions');
                else if (path.includes('corrections')) onSelectTab('corrections');
              }}
            />
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
