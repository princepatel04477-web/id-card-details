import React, { useState } from 'react';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import saveAs from 'file-saver';
import { jsPDF } from 'jspdf';
import { FileSpreadsheet, FileText, FolderArchive, Download } from 'lucide-react';
import { api } from '../../services/api';
import type { PrintBatchView, SchoolClassSection, StudentSubmissionView, TeacherSummary } from '../../shared/types';

type ReportType =
  | 'student_register'
  | 'class_completion'
  | 'teacher_completion'
  | 'pending_students'
  | 'missing_photos'
  | 'pending_corrections'
  | 'approved_records'
  | 'print_history'
  | 'delivered_cards'
  | 'reprints';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string; desc: string }> = [
  { id: 'student_register', label: 'Student Register', desc: 'Complete student directory for active session' },
  { id: 'class_completion', label: 'Class-wise Completion', desc: 'Submitted, pending, and approved counts per class' },
  { id: 'teacher_completion', label: 'Teacher-wise Completion', desc: 'Assigned classes and submission progress per teacher' },
  { id: 'pending_students', label: 'Pending Student List', desc: 'Students still in draft / pending state' },
  { id: 'missing_photos', label: 'Missing Photographs', desc: 'Students without a student passport photo' },
  { id: 'pending_corrections', label: 'Pending Corrections', desc: 'Records flagged for teacher correction' },
  { id: 'approved_records', label: 'Approved Records', desc: 'All verified and approved student cards' },
  { id: 'print_history', label: 'Print History', desc: 'All generated print batches and copy counts' },
  { id: 'delivered_cards', label: 'Delivered Cards', desc: 'ID cards marked as delivered to students' },
  { id: 'reprints', label: 'Reprints', desc: 'Lost or damaged card reprint batches' },
];

export const ReportsExportsView: React.FC<{
  sessionId: string;
  sessionName: string;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}> = ({ sessionId, sessionName, onToast }) => {
  const [reportType, setReportType] = useState<ReportType>('student_register');
  const [busy, setBusy] = useState(false);

  const fetchReportRows = async (): Promise<{ headers: string[]; rows: string[][]; students?: StudentSubmissionView[] }> => {
    if (reportType === 'class_completion') {
      const data = await api.get<SchoolClassSection[]>(`/api/admin/classes?sessionId=${sessionId}`);
      return {
        headers: ['Class-Section', 'Expected', 'Total', 'Submitted', 'Pending', 'Corrections', 'Approved', 'Printed', 'Delivered'],
        rows: data.map((c) => [
          `${c.className}-${c.sectionName}`,
          String(c.expectedCount),
          String(c.stats.total),
          String(c.stats.submitted),
          String(c.stats.pending),
          String(c.stats.corrections),
          String(c.stats.approved),
          String(c.stats.printed),
          String(c.stats.delivered),
        ]),
      };
    }

    if (reportType === 'teacher_completion') {
      const data = await api.get<TeacherSummary[]>('/api/admin/teachers');
      return {
        headers: ['Teacher Name', 'Email', 'Assigned Classes', 'Submitted', 'Total'],
        rows: data.map((t) => [
          t.fullName,
          t.email,
          t.assignedSections.map((s) => s.classSection).join(', '),
          String(t.assignedSections.reduce((a, s) => a + s.submittedCount, 0)),
          String(t.assignedSections.reduce((a, s) => a + s.totalStudents, 0)),
        ]),
      };
    }

    if (reportType === 'print_history' || reportType === 'reprints') {
      const data = await api.get<PrintBatchView[]>(`/api/print/batches?sessionId=${sessionId}`);
      const filtered = reportType === 'reprints' ? data.filter((b) => Boolean(b.reprintReason)) : data;
      return {
        headers: ['Batch Number', 'Mode', 'Cards', 'Copies', 'Reason', 'Status', 'Created At'],
        rows: filtered.map((b) => [
          b.batchNumber,
          b.printMode,
          String(b.itemCount),
          String(b.copies),
          b.reprintReason || 'Standard',
          b.status,
          b.createdAt,
        ]),
      };
    }

    const qs = new URLSearchParams({ sessionId, pageSize: '500' });
    if (reportType === 'pending_students') qs.set('status', 'draft');
    else if (reportType === 'missing_photos') qs.set('missingPhoto', 'true');
    else if (reportType === 'pending_corrections') qs.set('status', 'correction_required');
    else if (reportType === 'approved_records') qs.set('status', 'approved,ready_to_print,printed,delivered');
    else if (reportType === 'delivered_cards') qs.set('status', 'delivered');

    const res = await api.get<{ items: StudentSubmissionView[] }>(`/api/students?${qs.toString()}`);
    return {
      headers: ['Adm No', 'Roll No', 'Student Name', 'Class-Sec', 'DOB', 'Blood Group', 'Father Name', 'Father Mobile', 'Status'],
      rows: res.items.map((s) => [
        s.admissionNumber,
        s.rollNumber,
        s.studentName,
        s.classSection,
        s.dateOfBirth,
        s.bloodGroup,
        s.fatherName,
        s.fatherMobile,
        s.status,
      ]),
      students: res.items,
    };
  };

  const exportFormat = async (format: 'excel' | 'csv' | 'pdf' | 'zip') => {
    setBusy(true);
    try {
      const { headers, rows, students } = await fetchReportRows();
      const baseName = `Bal_Bhavan_${reportType}_${sessionName}`;

      if (format === 'csv') {
        const csv = [headers, ...rows]
          .map((r) => r.map((c) => `"${String(c || '').replace(/"/g, '""')}"`).join(','))
          .join('\n');
        saveAs(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), `${baseName}.csv`);
      } else if (format === 'excel') {
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Report');
        ws.addRow(['Bal Bhavan International School', `Session: ${sessionName}`, `Report: ${reportType}`]);
        ws.addRow(headers);
        ws.getRow(2).font = { bold: true };
        rows.forEach((r) => ws.addRow(r));
        const buf = await wb.xlsx.writeBuffer();
        saveAs(new Blob([buf]), `${baseName}.xlsx`);
      } else if (format === 'pdf') {
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        doc.setFontSize(14);
        doc.text(`Bal Bhavan International School — ${reportType.replace(/_/g, ' ').toUpperCase()}`, 14, 15);
        doc.setFontSize(9);
        doc.text(`Academic Session: ${sessionName} • Generated: ${new Date().toLocaleString()}`, 14, 21);
        let y = 30;
        doc.setFont('helvetica', 'bold');
        doc.text(headers.join('  |  ').slice(0, 130), 14, y);
        doc.setFont('helvetica', 'normal');
        y += 6;
        for (const r of rows) {
          if (y > 195) {
            doc.addPage();
            y = 15;
          }
          doc.text(r.join('  |  ').slice(0, 130), 14, y);
          y += 5.5;
        }
        doc.save(`${baseName}.pdf`);
      } else if (format === 'zip') {
        const targetStudents = students || (await api.get<{ items: StudentSubmissionView[] }>(`/api/students?sessionId=${sessionId}&pageSize=500`)).items;
        const zip = new JSZip();
        let count = 0;
        for (const s of targetStudents) {
          if (s.photos.student?.url) {
            const resp = await fetch(s.photos.student.url, { credentials: 'include' });
            if (resp.ok) {
              const blob = await resp.blob();
              zip.file(`${s.admissionNumber}_${s.studentName.replace(/[^A-Za-z0-9]/g, '_')}.jpg`, blob);
              count++;
            }
          }
        }
        if (count === 0) {
          onToast('No student photographs found to archive', 'warning');
          setBusy(false);
          return;
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        saveAs(zipBlob, `Bal_Bhavan_Photos_${sessionName}.zip`);
      }

      onToast(`Exported ${format.toUpperCase()} report`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Reports &amp; Exports</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Generate school-branded Excel, CSV, PDF reports and authorized ZIP photo archives.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {REPORT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setReportType(opt.id)}
            className={`p-4 rounded-xl border text-left transition-all ${
              reportType === opt.id
                ? 'bg-blue-50/60 border-[#1E3A8A] ring-1 ring-[#1E3A8A]'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-sm font-bold text-slate-900">{opt.label}</div>
            <div className="text-xs text-slate-500 mt-0.5">{opt.desc}</div>
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Selected Report: <strong className="text-slate-900">{REPORT_OPTIONS.find((o) => o.id === reportType)?.label}</strong>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => exportFormat('excel')}
            className="px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => exportFormat('csv')}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => exportFormat('pdf')}
            className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            Export PDF
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => exportFormat('zip')}
            className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <FolderArchive className="w-4 h-4" />
            Authorized Photo ZIP
          </button>
        </div>
      </div>
    </div>
  );
};
