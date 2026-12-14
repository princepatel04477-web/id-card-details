import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { api } from '../../services/api';
import type { ActivityLogItem } from '../../shared/types';

export const ActivityHistoryView: React.FC = () => {
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<ActivityLogItem[]>('/api/admin/activity-logs')
      .then(setLogs)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Activity History</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Privacy-safe audit log of system actions (no sensitive student personal information logged).
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="divide-y divide-slate-100 text-xs">
          {loading ? (
            <div className="p-8 text-center text-slate-500">Loading audit logs...</div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-slate-500">No activity recorded yet.</div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <History className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-900">{l.actorName || 'System'}</span>{' '}
                    <span className="text-slate-600">({l.actorRole || 'system'})</span> &mdash;{' '}
                    <span className="font-medium text-[#1E3A8A]">{l.action.replace(/_/g, ' ')}</span>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {new Date(l.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
