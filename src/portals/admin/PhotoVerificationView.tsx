import React, { useState, useEffect, useCallback } from 'react';
import { CameraOff, AlertTriangle, Eye } from 'lucide-react';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import type { StudentSubmissionView } from '../../shared/types';

interface PhotoVerificationViewProps {
  sessionId: string;
  onOpenReview: (submissionId: string) => void;
}

export const PhotoVerificationView: React.FC<PhotoVerificationViewProps> = ({
  sessionId,
  onOpenReview,
}) => {
  const [students, setStudents] = useState<StudentSubmissionView[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const res = await api.get<{ items: StudentSubmissionView[] }>(
        `/api/students?sessionId=${encodeURIComponent(sessionId)}&pageSize=200`
      );
      setStudents(
        res.items.filter(
          (s) =>
            !s.photos.student ||
            s.photos.student.qualityStatus === 'warning' ||
            s.photos.student.qualityWarnings.length > 0
        )
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Photo Verification</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Students missing their passport photograph or flagged with photo quality warnings.
        </p>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          Checking photographs...
        </div>
      ) : students.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-emerald-700 font-medium">
          All students have verified photographs!
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {students.map((s) => (
            <div
              key={s.id}
              className="bg-white rounded-xl border border-slate-200 p-4 flex items-start gap-3"
            >
              {s.photos.student ? (
                <img
                  src={s.photos.student.url}
                  alt={s.studentName}
                  className="w-16 h-20 object-cover rounded-lg border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-16 h-20 rounded-lg bg-red-50 border border-red-200 text-red-600 flex flex-col items-center justify-center text-[10px] shrink-0">
                  <CameraOff className="w-5 h-5 mb-1" />
                  Missing
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-sm font-bold text-slate-900 truncate">{s.studentName}</div>
                <div className="text-xs text-slate-500">
                  {s.classSection} &bull; Adm: {s.admissionNumber}
                </div>
                <StatusBadge status={s.status} />
                {s.photos.student?.qualityWarnings[0] && (
                  <div className="text-[11px] text-amber-800 flex items-center gap-1 pt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {s.photos.student.qualityWarnings[0]}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onOpenReview(s.id)}
                  className="mt-2 px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Inspect &amp; Request Fix
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
