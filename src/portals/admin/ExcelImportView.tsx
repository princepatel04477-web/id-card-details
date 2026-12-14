import React, { useState, useRef } from 'react';
import ExcelJS from 'exceljs';
import saveAs from 'file-saver';
import {
  Upload,
  Download,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { api } from '../../services/api';

interface ParsedImportRow {
  rowNumber: number;
  admissionNumber: string;
  rollNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  dateOfBirth: string;
  parentName: string;
  contactNumber: string;
  academicSession: string;
  errors: string[];
  isDuplicateInFile: boolean;
}

interface ExcelImportViewProps {
  sessionId: string;
  sessionName: string;
  onImportComplete: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ExcelImportView: React.FC<ExcelImportViewProps> = ({
  sessionId,
  sessionName,
  onImportComplete,
  onToast,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [summary, setSummary] = useState<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    errors: Array<{ rowNumber: number; admissionNumber: string; error: string }>;
  } | null>(null);

  const downloadTemplate = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Students');
    ws.addRow([
      'Admission Number',
      'Roll Number',
      'Student Name',
      'Class',
      'Section',
      'Date of Birth (DD/MM/YYYY)',
      'Parent / Guardian Name',
      'Contact Number',
      'Academic Session',
    ]);
    ws.addRow([
      'BB-2701',
      '01',
      'SAMPLE STUDENT',
      'Class 2',
      'A',
      '15/06/2018',
      'PARENT NAME',
      '9811000099',
      sessionName,
    ]);
    ws.getRow(1).font = { bold: true };
    const buf = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buf]), `Bal_Bhavan_Student_Register_Template.xlsx`);
  };

  const handleFile = async (file: File) => {
    setSummary(null);
    setFileName(file.name);
    try {
      const parsed: ParsedImportRow[] = [];
      const seenAdm = new Set<string>();

      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
          const adm = cols[0] || '';
          const errs: string[] = [];
          if (!adm) errs.push('Missing Admission Number');
          if (!cols[2] || cols[2].length < 2) errs.push('Missing Student Name');
          if (!cols[3]) errs.push('Missing Class');
          if (cols[7] && cols[7].replace(/\D/g, '').length !== 10) errs.push('Contact must be 10 digits');
          const dup = Boolean(adm && seenAdm.has(adm));
          if (adm) seenAdm.add(adm);
          parsed.push({
            rowNumber: i + 1,
            admissionNumber: adm,
            rollNumber: cols[1] || '',
            studentName: cols[2] || '',
            className: cols[3] || '',
            sectionName: cols[4] || 'A',
            dateOfBirth: cols[5] || '',
            parentName: cols[6] || '',
            contactNumber: (cols[7] || '').replace(/\D/g, ''),
            academicSession: cols[8] || sessionName,
            errors: errs,
            isDuplicateInFile: dup,
          });
        }
      } else {
        const buf = await file.arrayBuffer();
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf);
        const ws = wb.getWorksheet('Students') || wb.worksheets[0];
        if (!ws) throw new Error('No worksheet found in workbook.');

        const headerRow = ws.getRow(1);
        const colIdx: Record<string, number> = {};
        headerRow.eachCell((cell, colNumber) => {
          const h = String(cell.value || '').toLowerCase();
          if (h.includes('adm')) colIdx.adm = colNumber;
          else if (h.includes('roll')) colIdx.roll = colNumber;
          else if (h.includes('student') || h === 'name') colIdx.name = colNumber;
          else if (h.includes('class')) colIdx.cls = colNumber;
          else if (h.includes('sec')) colIdx.sec = colNumber;
          else if (h.includes('birth') || h.includes('dob')) colIdx.dob = colNumber;
          else if (h.includes('parent') || h.includes('father') || h.includes('guardian')) colIdx.parent = colNumber;
          else if (h.includes('contact') || h.includes('mobile') || h.includes('phone')) colIdx.phone = colNumber;
          else if (h.includes('session')) colIdx.session = colNumber;
        });

        ws.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
          const val = (c?: number) => (c ? String(row.getCell(c).text || '').trim() : '');
          const adm = val(colIdx.adm || 1);
          const name = val(colIdx.name || 3);
          const cls = val(colIdx.cls || 4);
          const phone = val(colIdx.phone || 8).replace(/\D/g, '');
          if (!adm && !name) return;

          const errs: string[] = [];
          if (!adm) errs.push('Missing Admission Number');
          if (!name || name.length < 2) errs.push('Missing Student Name');
          if (!cls) errs.push('Missing Class');
          if (phone && phone.length !== 10) errs.push('Contact must be 10 digits');
          const dup = Boolean(adm && seenAdm.has(adm));
          if (adm) seenAdm.add(adm);

          parsed.push({
            rowNumber,
            admissionNumber: adm,
            rollNumber: val(colIdx.roll || 2),
            studentName: name,
            className: cls,
            sectionName: val(colIdx.sec || 5) || 'A',
            dateOfBirth: val(colIdx.dob || 6),
            parentName: val(colIdx.parent || 7),
            contactNumber: phone,
            academicSession: val(colIdx.session || 9) || sessionName,
            errors: errs,
            isDuplicateInFile: dup,
          });
        });
      }

      setRows(parsed);
      onToast(`Loaded ${parsed.length} rows for preview`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not parse file', 'error');
    }
  };

  const validRows = rows.filter((r) => r.errors.length === 0 && !r.isDuplicateInFile);
  const invalidRows = rows.filter((r) => r.errors.length > 0 || r.isDuplicateInFile);

  const downloadFailedRows = () => {
    const header = 'Row,AdmissionNumber,StudentName,Class,Section,Error\n';
    const body = invalidRows
      .map(
        (r) =>
          `${r.rowNumber},"${r.admissionNumber}","${r.studentName}","${r.className}","${r.sectionName}","${
            r.isDuplicateInFile ? 'Duplicate in file' : r.errors.join('; ')
          }"`
      )
      .join('\n');
    saveAs(new Blob([header + body], { type: 'text/csv;charset=utf-8' }), 'failed_import_rows.csv');
  };

  const commitImport = async () => {
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      const res = await api.post<{
        createdCount: number;
        updatedCount: number;
        skippedCount: number;
        errors: Array<{ rowNumber: number; admissionNumber: string; error: string }>;
      }>('/api/students/import', {
        sessionId,
        updateExisting,
        rows: validRows.map((r) => ({
          admissionNumber: r.admissionNumber,
          rollNumber: r.rollNumber,
          studentName: r.studentName,
          className: r.className,
          sectionName: r.sectionName,
          dateOfBirth: r.dateOfBirth,
          parentName: r.parentName,
          contactNumber: r.contactNumber,
          academicSession: r.academicSession,
        })),
      });
      setSummary(res);
      onToast(
        `Imported: ${res.createdCount} created, ${res.updatedCount} updated, ${res.skippedCount} skipped`,
        'success'
      );
      onImportComplete();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Student Register &amp; Excel Import</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload your school student register (.xlsx or .csv). Students are automatically organized by class for teachers.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] text-xs font-semibold text-slate-700 flex items-center gap-1.5 self-start"
        >
          <Download className="w-4 h-4 text-[#1E3A8A]" />
          Download Excel Template
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f) handleFile(f);
        }}
        onClick={() => fileRef.current?.click()}
        className="bg-white border-2 border-dashed border-slate-300 hover:border-[#2563EB] rounded-2xl p-8 text-center cursor-pointer transition-colors"
      >
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
        <FileSpreadsheet className="w-10 h-10 text-[#1E3A8A] mx-auto mb-3" />
        <div className="text-sm font-semibold text-slate-900">
          {fileName ? `Selected: ${fileName}` : 'Drag & drop Excel (.xlsx) or CSV file here'}
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Supports Admission No, Roll No, Student Name, Class, Section, DOB, Parent Name, Contact, Session
        </p>
      </div>

      {summary && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A]" />
            <span>
              <strong>Import Complete:</strong> {summary.createdCount} created,{' '}
              {summary.updatedCount} updated, {summary.skippedCount} skipped.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setRows([]);
              setSummary(null);
              setFileName('');
            }}
            className="font-semibold underline"
          >
            Clear
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
            <div className="flex items-center gap-4 text-xs">
              <span className="font-semibold text-slate-800">Total: {rows.length}</span>
              <span className="font-semibold text-[#16A34A]">Valid: {validRows.length}</span>
              {invalidRows.length > 0 && (
                <span className="font-semibold text-[#DC2626]">
                  Invalid / Duplicate: {invalidRows.length}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                />
                Update existing students (matching Adm No)
              </label>
              {invalidRows.length > 0 && (
                <button
                  type="button"
                  onClick={downloadFailedRows}
                  className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Failed Rows CSV
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setFileName('');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={validRows.length === 0 || importing}
                onClick={commitImport}
                className="px-4 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                {importing ? 'Importing...' : `Commit ${validRows.length} Valid Row(s)`}
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                  <th className="py-2 px-3">Row</th>
                  <th className="py-2 px-3">Adm No</th>
                  <th className="py-2 px-3">Student Name</th>
                  <th className="py-2 px-3">Class-Sec</th>
                  <th className="py-2 px-3">Parent &amp; Contact</th>
                  <th className="py-2 px-3">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.slice(0, 200).map((r) => {
                  const hasErr = r.errors.length > 0 || r.isDuplicateInFile;
                  return (
                    <tr key={r.rowNumber} className={hasErr ? 'bg-red-50/60' : ''}>
                      <td className="py-2 px-3 text-slate-500">{r.rowNumber}</td>
                      <td className="py-2 px-3 font-mono">{r.admissionNumber || '—'}</td>
                      <td className="py-2 px-3 font-semibold text-slate-900">{r.studentName || '—'}</td>
                      <td className="py-2 px-3">
                        {r.className}-{r.sectionName}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {r.parentName || '—'} {r.contactNumber ? `(${r.contactNumber})` : ''}
                      </td>
                      <td className="py-2 px-3">
                        {hasErr ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            {r.isDuplicateInFile ? 'Duplicate Adm No in file' : r.errors.join(', ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
