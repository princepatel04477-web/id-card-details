import React, { useState, useEffect, useCallback } from 'react';
import saveAs from 'file-saver';
import {
  Printer,
  CheckCircle2,
  PackageCheck,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../services/api';
import { StatusBadge } from '../../components/common/StatusBadge';
import { submissionToCardRecord } from '../../utils/submissionMapper';
import { BAL_BHAVAN_DEFAULT_TEMPLATE } from '../../utils/cardTemplates';
import { exportA4SheetsPdf, exportSingleCardPdfsZip } from '../../utils/cardPrintExport';
import type { PrintBatchView, SchoolClassSection, StudentSubmissionView } from '../../shared/types';
import type { CardTemplate } from '../../types/idcard';

interface PrintCentreViewProps {
  sessionId: string;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const PrintCentreView: React.FC<PrintCentreViewProps> = ({ sessionId, onToast }) => {
  const [students, setStudents] = useState<StudentSubmissionView[]>([]);
  const [batches, setBatches] = useState<PrintBatchView[]>([]);
  const [classes, setClasses] = useState<SchoolClassSection[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sectionFilter, setSectionFilter] = useState('');
  const [printMode, setPrintMode] = useState<'a4_sheet' | 'duplex' | 'front' | 'back'>('a4_sheet');
  const [reprintReason, setReprintReason] = useState('');
  const [copies, setCopies] = useState(1);
  const [rowsPerSheet, setRowsPerSheet] = useState(5);
  const [rowGap, setRowGap] = useState(1);
  const [colGap, setColGap] = useState(2);
  const [exporting, setExporting] = useState(false);
  const [template, setTemplate] = useState<CardTemplate>(BAL_BHAVAN_DEFAULT_TEMPLATE);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        status: 'approved,ready_to_print,printed,delivered',
        pageSize: '200',
      });
      if (sessionId) qs.set('sessionId', sessionId);
      if (sectionFilter) qs.set('sectionId', sectionFilter);

      const [stRes, bRes] = await Promise.all([
        api.get<{ items: StudentSubmissionView[] }>(`/api/students?${qs.toString()}`),
        api.get<PrintBatchView[]>(`/api/print/batches${sessionId ? `?sessionId=${sessionId}` : ''}`),
      ]);
      setStudents(stRes.items);
      setBatches(bRes);

      if (sessionId) {
        api
          .get<SchoolClassSection[]>(`/api/admin/classes?sessionId=${encodeURIComponent(sessionId)}`)
          .then(setClasses)
          .catch(() => {});
      }
      api
        .get<Array<{ template: CardTemplate; isDefault: boolean }>>('/api/templates')
        .then((list) => {
          const def = list.find((t) => t.isDefault) || list[0];
          if (def?.template) setTemplate(def.template);
        })
        .catch(() => {});
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load print queue', 'error');
    }
  }, [sessionId, sectionFilter, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const alreadyPrintedSelected = students.filter(
    (s) => selectedIds.includes(s.id) && (s.status === 'printed' || s.status === 'delivered')
  );

  const handleGenerateBatchAndPdf = async () => {
    if (selectedIds.length === 0) {
      onToast('Select at least one approved student card', 'warning');
      return;
    }
    if (alreadyPrintedSelected.length > 0 && !reprintReason.trim()) {
      if (
        !window.confirm(
          `${alreadyPrintedSelected.length} selected card(s) were already printed. Proceed with reprint?`
        )
      ) {
        return;
      }
    }

    setExporting(true);
    try {
      const batch = await api.post<{ batchNumber: string; count: number }>('/api/print/batches', {
        submissionIds: selectedIds,
        printMode,
        copies,
        reprintReason: reprintReason.trim(),
      });

      const selectedRecords = students
        .filter((s) => selectedIds.includes(s.id))
        .map(submissionToCardRecord);

      const config = {
        rows: rowsPerSheet,
        rowGap,
        colGap,
        cardPdf: printMode === 'front' ? ('front' as const) : ('pair' as const),
        pattern: '{n}_{serialNumber}_{studentName}',
      };

      const blob =
        printMode === 'a4_sheet'
          ? await exportA4SheetsPdf(selectedRecords, template, config)
          : await exportSingleCardPdfsZip(selectedRecords, template, config);

      saveAs(
        blob,
        `${batch.batchNumber}_Bal_Bhavan_ID_Cards.${printMode === 'a4_sheet' ? 'pdf' : 'zip'}`
      );
      onToast(`Generated ${batch.batchNumber} (${batch.count} cards)`, 'success');
      setSelectedIds([]);
      setReprintReason('');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Print batch generation failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const markPrinted = async (batchId: string) => {
    await api.post(`/api/print/batches/${batchId}/mark-printed`, {});
    onToast('Batch marked as printed', 'success');
    load();
  };

  const markDelivered = async (batchId: string) => {
    await api.post(`/api/print/batches/${batchId}/mark-delivered`, {});
    onToast('Batch marked as delivered', 'success');
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Print Centre</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Only administrator-approved student records appear here. Generate A4 sheets or individual card PDFs.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Queue
        </button>
      </div>

      {/* Print Configuration Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Filter by Class</label>
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            >
              <option value="">All Approved Classes</option>
              {classes.map((c) => (
                <option key={c.sectionId} value={c.sectionId}>
                  {c.className}-{c.sectionName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Print Mode</label>
            <select
              value={printMode}
              onChange={(e) => setPrintMode(e.target.value as typeof printMode)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            >
              <option value="a4_sheet">A4 Sheet (Front | Back)</option>
              <option value="duplex">Duplex / Pair PDF</option>
              <option value="front">Front-Only PDF</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Rows / A4 Sheet</label>
            <input
              type="number"
              min={1}
              max={5}
              value={rowsPerSheet}
              onChange={(e) => setRowsPerSheet(Number(e.target.value))}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Gap (Row / Col mm)</label>
            <div className="grid grid-cols-2 gap-1">
              <input
                type="number"
                min={0}
                max={10}
                value={rowGap}
                onChange={(e) => setRowGap(Number(e.target.value))}
                className="px-2 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min={0}
                max={10}
                value={colGap}
                onChange={(e) => setColGap(Number(e.target.value))}
                className="px-2 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Reprint Reason (Optional)</label>
            <select
              value={reprintReason}
              onChange={(e) => setReprintReason(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
            >
              <option value="">New Print</option>
              <option value="Lost Card Replacement">Lost Card Replacement</option>
              <option value="Damaged Card Replacement">Damaged Card Replacement</option>
              <option value="Print Quality Issue">Print Quality Issue</option>
            </select>
          </div>
        </div>

        {alreadyPrintedSelected.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              <strong>Warning:</strong> {alreadyPrintedSelected.length} selected student(s) have
              already been printed or delivered. Select a reprint reason if replacing lost/damaged cards.
            </span>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-600">
            <strong>{selectedIds.length}</strong> of <strong>{students.length}</strong> approved
            cards selected
          </div>
          <button
            type="button"
            disabled={selectedIds.length === 0 || exporting}
            onClick={handleGenerateBatchAndPdf}
            className="px-4 py-2.5 rounded-xl bg-[#1E3A8A] hover:bg-[#172e6e] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            {exporting ? 'Generating Print-Ready PDF...' : 'Generate Print Batch & Download PDF'}
          </button>
        </div>
      </div>

      {/* Approved Students Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                <th className="py-2.5 px-3 w-10">
                  <input
                    type="checkbox"
                    checked={students.length > 0 && selectedIds.length === students.length}
                    onChange={() =>
                      setSelectedIds(
                        selectedIds.length === students.length ? [] : students.map((s) => s.id)
                      )
                    }
                  />
                </th>
                <th className="py-2.5 px-3">Adm No</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Class</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(s.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                        )
                      }
                    />
                  </td>
                  <td className="py-2 px-3 font-mono">{s.admissionNumber}</td>
                  <td className="py-2 px-3 font-semibold text-slate-900">{s.studentName}</td>
                  <td className="py-2 px-3">{s.classSection}</td>
                  <td className="py-2 px-3">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print Batch History */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-sm font-bold text-slate-900">
          Print Batch History
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {batches.length === 0 ? (
            <div className="p-6 text-center text-slate-500">No print batches generated yet.</div>
          ) : (
            batches.map((b) => (
              <div key={b.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-900 font-mono">{b.batchNumber}</div>
                  <div className="text-[11px] text-slate-500">
                    {b.itemCount} card(s) &bull; Mode: {b.printMode} &bull;{' '}
                    {b.reprintReason ? `Reprint (${b.reprintReason})` : 'Standard Batch'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold capitalize">
                    {b.status}
                  </span>
                  {b.status === 'created' && (
                    <button
                      type="button"
                      onClick={() => markPrinted(b.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Printed
                    </button>
                  )}
                  {b.status === 'printed' && (
                    <button
                      type="button"
                      onClick={() => markDelivered(b.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Mark Delivered
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
