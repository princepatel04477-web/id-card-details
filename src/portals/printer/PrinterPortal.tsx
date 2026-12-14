import React from 'react';
import { CreditCard, LogOut, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { PrintCentreView } from '../admin/PrintCentreView';

export const PrinterPortal: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({ onToast }) => {
  const { user, logout, isOnline } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              Bal Bhavan Print Operator Portal
            </div>
            <div className="text-[11px] text-slate-500">
              Approved Cards &amp; Print Batches Only &bull; {user?.fullName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium ${
              isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
          <button
            type="button"
            onClick={logout}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-red-600 hover:bg-red-50 flex items-center gap-1"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto p-4 lg:p-6">
        <PrintCentreView sessionId="" onToast={onToast} />
      </main>
    </div>
  );
};
