import React from 'react';
import type { SubmissionStatus } from '../../shared/types';

const STATUS_STYLES: Record<SubmissionStatus, { label: string; classes: string }> = {
  draft: {
    label: 'Draft / Pending',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  submitted: {
    label: 'Submitted',
    classes: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  under_review: {
    label: 'Under Review',
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  correction_required: {
    label: 'Correction Required',
    classes: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  resubmitted: {
    label: 'Resubmitted',
    classes: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  approved: {
    label: 'Approved',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ready_to_print: {
    label: 'Ready to Print',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  printed: {
    label: 'Printed',
    classes: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  delivered: {
    label: 'Delivered',
    classes: 'bg-green-100 text-green-800 border-green-300',
  },
};

export const StatusBadge: React.FC<{ status: SubmissionStatus; className?: string }> = ({
  status,
  className = '',
}) => {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.draft;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${cfg.classes} ${className}`}
    >
      {cfg.label}
    </span>
  );
};
