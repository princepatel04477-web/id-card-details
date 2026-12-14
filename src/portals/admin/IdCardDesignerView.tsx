import React, { useState, useEffect, useRef } from 'react';
import {
  Undo2,
  Redo2,
  Save,
  RotateCcw,
  Copy,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
  History,
  Grid,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  BAL_BHAVAN_DEFAULT_TEMPLATE,
  MODERN_SCHOOL_DEFAULT_TEMPLATE,
} from '../../utils/cardTemplates';
import { drawCardFace, CARD_PX_WIDTH, CARD_PX_HEIGHT } from '../../utils/cardRenderer';
import type { CardElement, CardTemplate, StudentCardRecord } from '../../types/idcard';

const SAMPLE_CARD: StudentCardRecord = {
  uid: 'sample',
  formId: 'sample',
  serialNumber: 'BB-2601',
  studentName: 'AARAV SHARMA',
  fatherName: 'VIKRAM SHARMA',
  motherName: 'PRIYA SHARMA',
  dateOfBirth: '14/05/2018',
  classSection: '2-A',
  addressLine1: 'B-42, Sector 11, Dwarka',
  addressLine2: '',
  city: 'New Delhi',
  pincode: '110075',
  fatherMobile: '9810123401',
  motherMobile: '9810123402',
  bloodGroup: 'O+',
  academicSession: '2026-27',
  addressFull: 'B-42, Sector 11, Dwarka, New Delhi - 110075',
  photos: {},
  photoConfirmations: { student: true, father: true, mother: true, pickup3: true },
  includeInPrint: true,
};

interface IdCardDesignerViewProps {
  onToast: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const IdCardDesignerView: React.FC<IdCardDesignerViewProps> = ({ onToast }) => {
  const [templateId, setTemplateId] = useState<string | undefined>();
  const [template, setTemplate] = useState<CardTemplate>(structuredClone(BAL_BHAVAN_DEFAULT_TEMPLATE));
  const [undoStack, setUndoStack] = useState<CardTemplate[]>([]);
  const [redoStack, setRedoStack] = useState<CardTemplate[]>([]);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [selectedElId, setSelectedElId] = useState<string>('name');
  const [zoom, setZoom] = useState(1);
  const [showGuides, setShowGuides] = useState(true);
  const [versions, setVersions] = useState<
    Array<{ id: string; versionNumber: number; note: string; createdAt: string; createdByName: string }>
  >([]);
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    api
      .get<Array<{ id: string; template: CardTemplate; isDefault: boolean }>>('/api/templates')
      .then((list) => {
        const def = list.find((t) => t.isDefault) || list[0];
        if (def) {
          setTemplateId(def.id);
          setTemplate(def.template);
          api.get<typeof versions>(`/api/templates/${def.id}/versions`).then(setVersions).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const scale = CARD_PX_WIDTH / template.w;
    drawCardFace(ctx, side, SAMPLE_CARD, template, scale, {
      showGuides,
      selectedElementId: selectedElId,
    }).catch(() => {});
  }, [template, side, showGuides, selectedElId]);

  const commitChange = (next: CardTemplate) => {
    setUndoStack((prev) => [...prev.slice(-19), template]);
    setRedoStack([]);
    setTemplate(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, template]);
    setUndoStack((u) => u.slice(0, -1));
    setTemplate(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, template]);
    setRedoStack((r) => r.slice(0, -1));
    setTemplate(next);
  };

  const sideElements = template.elements.filter((el) => el.side === side);
  const selectedEl = template.elements.find((el) => el.id === selectedElId) || sideElements[0];

  const updateSelectedEl = (patch: Partial<CardElement>) => {
    if (!selectedEl) return;
    commitChange({
      ...template,
      elements: template.elements.map((el) =>
        el.id === selectedEl.id ? ({ ...el, ...patch } as CardElement) : el
      ),
    });
  };

  // Boundary overflow warnings
  const outOfBounds = template.elements.filter(
    (el) => el.x < 0 || el.y < 0 || el.x + el.w > template.w || el.y + el.h > template.h
  );

  const handleSave = async (asDuplicate = false) => {
    setSaving(true);
    try {
      const res = await api.post<{ templateId: string }>('/api/templates', {
        id: asDuplicate ? undefined : templateId,
        name: asDuplicate ? `${template.name} (Copy)` : template.name,
        template: asDuplicate ? { ...template, name: `${template.name} (Copy)` } : template,
        note: asDuplicate ? 'Duplicated template' : 'Designer update',
        setDefault: true,
      });
      setTemplateId(res.templateId);
      onToast(asDuplicate ? 'Template duplicated & activated' : 'Template saved with new version', 'success');
      api.get<typeof versions>(`/api/templates/${res.templateId}/versions`).then(setVersions).catch(() => {});
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save template', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefault = (preset: 'bal_bhavan' | 'modern') => {
    const base =
      preset === 'bal_bhavan'
        ? structuredClone(BAL_BHAVAN_DEFAULT_TEMPLATE)
        : structuredClone(MODERN_SCHOOL_DEFAULT_TEMPLATE);
    commitChange(base);
    onToast(`Loaded ${base.name} default layout`, 'info');
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mmX = ((e.clientX - rect.left) / rect.width) * template.w;
    const mmY = ((e.clientY - rect.top) / rect.height) * template.h;

    const hit = [...sideElements]
      .reverse()
      .find((el) => mmX >= el.x && mmX <= el.x + el.w && mmY >= el.y && mmY <= el.y + el.h);

    if (hit) {
      setSelectedElId(hit.id);
      dragRef.current = { startX: mmX, startY: mmY, origX: hit.x, origY: hit.y };
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || !canvasRef.current || !selectedEl) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mmX = ((e.clientX - rect.left) / rect.width) * template.w;
    const mmY = ((e.clientY - rect.top) / rect.height) * template.h;
    const dx = mmX - dragRef.current.startX;
    const dy = mmY - dragRef.current.startY;
    const nextX = Math.round((dragRef.current.origX + dx) * 10) / 10;
    const nextY = Math.round((dragRef.current.origY + dy) * 10) / 10;
    setTemplate((prev) => ({
      ...prev,
      elements: prev.elements.map((el) =>
        el.id === selectedEl.id ? ({ ...el, x: nextX, y: nextY } as CardElement) : el
      ),
    }));
  };

  const handleCanvasMouseUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ID Card Designer</h1>
          <p className="text-xs text-slate-500">
            Physical Print Size: {template.w}mm × {template.h}mm @ 300 DPI ({CARD_PX_WIDTH}×{CARD_PX_HEIGHT}px)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="p-2 rounded-xl bg-white border border-slate-200 disabled:opacity-40"
            title="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="p-2 rounded-xl bg-white border border-slate-200 disabled:opacity-40"
            title="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowGuides((g) => !g)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1 ${
              showGuides ? 'bg-blue-50 border-[#2563EB] text-[#1E3A8A]' : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            Guides
          </button>
          <button
            type="button"
            onClick={() => handleRestoreDefault('bal_bhavan')}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Bal Bhavan Default
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" />
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Template'}
          </button>
        </div>
      </div>

      {outOfBounds.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
          <span>
            <strong>Print Boundary Warning:</strong> {outOfBounds.map((e) => e.label).join(', ')}{' '}
            extend(s) outside the {template.w}×{template.h}mm safe print area.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Canvas Area */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col items-center space-y-4">
          <div className="w-full flex items-center justify-between">
            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50 text-xs">
              <button
                type="button"
                onClick={() => setSide('front')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  side === 'front' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600'
                }`}
              >
                Front Side
              </button>
              <button
                type="button"
                onClick={() => setSide('back')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  side === 'back' ? 'bg-[#1E3A8A] text-white' : 'text-slate-600'
                }`}
              >
                Back Side
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                className="p-1.5 rounded-lg border border-slate-200"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono w-12 text-center">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
                className="p-1.5 rounded-lg border border-slate-200"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-auto w-full flex justify-center py-4 bg-slate-50 rounded-xl border border-slate-200">
            <canvas
              ref={canvasRef}
              width={CARD_PX_WIDTH}
              height={CARD_PX_HEIGHT}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              style={{ width: `${Math.round(460 * zoom)}px` }}
              className="rounded-xl shadow-md border border-slate-300 bg-white cursor-move"
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Drag elements directly on the card or fine-tune exact millimeter coordinates on the right.
          </p>
        </div>

        {/* Inspector & Version History */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Select Element ({side})
            </label>
            <select
              value={selectedEl?.id || ''}
              onChange={(e) => setSelectedElId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            >
              {sideElements.map((el) => (
                <option key={el.id} value={el.id}>
                  {el.label} ({el.type})
                </option>
              ))}
            </select>
          </div>

          {selectedEl && (
            <div className="space-y-3 text-xs border-t border-slate-100 pt-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">X (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.x}
                    onChange={(e) => updateSelectedEl({ x: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Y (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.y}
                    onChange={(e) => updateSelectedEl({ y: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Width (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.w}
                    onChange={(e) => updateSelectedEl({ w: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Height (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.h}
                    onChange={(e) => updateSelectedEl({ h: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {selectedEl.type === 'text' && (
                <>
                  <div>
                    <label className="block text-slate-500 mb-1">Template Content</label>
                    <input
                      type="text"
                      value={selectedEl.content}
                      onChange={(e) => updateSelectedEl({ content: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-slate-500 mb-1">Size (mm)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={selectedEl.size}
                        onChange={(e) => updateSelectedEl({ size: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Weight</label>
                      <select
                        value={selectedEl.weight}
                        onChange={(e) => updateSelectedEl({ weight: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
                      >
                        <option value={400}>400</option>
                        <option value={600}>600</option>
                        <option value={700}>700</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Color</label>
                      <input
                        type="color"
                        value={selectedEl.color}
                        onChange={(e) => updateSelectedEl({ color: e.target.value })}
                        className="w-full h-8 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Version History */}
          {versions.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <div className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                Version History
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5 text-[11px]">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg"
                  >
                    <span>
                      <strong>v{v.versionNumber}</strong> — {v.note}
                    </span>
                    <span className="text-slate-400">
                      {new Date(v.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
