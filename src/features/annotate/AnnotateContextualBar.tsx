import React, { useRef, useState } from 'react';
import { IconButton, PillButton } from '../../components/AppleUI';
import { commitOverlayObjectsToPdf } from '../../engine/annotEngine';
import { useAppStore } from '../../store/useAppStore';
import type { AnnotateSubTool } from '../../types/folio';
import { SignatureModal } from './SignatureModal';

const SUB_TOOLS: Array<{ id: AnnotateSubTool; icon: Parameters<typeof IconButton>[0]['icon']; label: string }> = [
  { id: 'highlight', icon: 'highlight', label: 'Highlight' },
  { id: 'underline', icon: 'underline', label: 'Underline' },
  { id: 'strikeout', icon: 'strikethrough', label: 'Strikethrough' },
  { id: 'squiggly', icon: 'squiggly', label: 'Squiggly' },
  { id: 'note', icon: 'note', label: 'Sticky Note' },
  { id: 'pen', icon: 'pencil', label: 'Freehand Pen' },
  { id: 'eraser', icon: 'eraser', label: 'Eraser' },
  { id: 'rect', icon: 'square', label: 'Rectangle' },
  { id: 'ellipse', icon: 'circle', label: 'Ellipse' },
  { id: 'line', icon: 'line', label: 'Line' },
  { id: 'arrow', icon: 'arrow-up-right', label: 'Arrow' },
  { id: 'callout', icon: 'callout', label: 'Callout' },
  { id: 'add-text', icon: 'text-cursor', label: 'Add Text Box' },
  { id: 'add-image', icon: 'image', label: 'Add Image' },
  { id: 'signature', icon: 'signature', label: 'Signature' },
  { id: 'stamp', icon: 'stamp', label: 'Stamp' },
  { id: 'link', icon: 'link', label: 'Add Link' },
  { id: 'whiteout', icon: 'whiteout', label: 'Whiteout' },
  { id: 'redact', icon: 'redact', label: 'True Redact' },
];

const COLOR_PRESETS = ['#FFCC00', '#007AFF', '#FF3B30', '#34C759', '#AF52DE', '#1D1D1F'];
const STAMPS = ['APPROVED', 'CONFIDENTIAL', 'DRAFT', 'FINAL', 'VOID'];
const QUICK_SYMBOLS: Array<{ id: AnnotateSubTool; glyph: string; label: string }> = [
  { id: 'symbol-check', glyph: '✓', label: 'Place Checkmark (✓)' },
  { id: 'symbol-cross', glyph: '✗', label: 'Place Cross (✗)' },
  { id: 'symbol-dot', glyph: '●', label: 'Place Dot / Bullet (●)' },
];

export const AnnotateContextualBar: React.FC = () => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [sigOpen, setSigOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const subTool = useAppStore((s) => s.annotateSubTool);
  const setSubTool = useAppStore((s) => s.setAnnotateSubTool);
  const color = useAppStore((s) => s.annotateColor);
  const setColor = useAppStore((s) => s.setAnnotateColor);
  const opacity = useAppStore((s) => s.annotateOpacity);
  const setOpacity = useAppStore((s) => s.setAnnotateOpacity);
  const stampLabel = useAppStore((s) => s.stampLabel);
  const setStampLabel = useAppStore((s) => s.setStampLabel);
  const currentPage = useAppStore((s) => s.currentPage);
  const overlays = useAppStore((s) => s.overlays);
  const commitOverlaysChange = useAppStore((s) => s.commitOverlaysChange);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const customFonts = useAppStore((s) => s.customFonts);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const handleImagePick = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const aspect = img.height / Math.max(1, img.width);
        const w = 180;
        const h = Math.max(30, Math.round(w * aspect));
        commitOverlaysChange('Add image', [
          ...overlays,
          {
            id: `ov-${Date.now()}`,
            pageIndex: currentPage,
            kind: 'image',
            x: 80,
            y: 120,
            width: w,
            height: h,
            opacity: 1,
            dataUrl: reader.result as string,
            aspectLocked: true,
          },
        ]);
        showToast('Image placed — drag or resize, then click Apply Overlays');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(files[0]);
  };

  const handleApplyOverlays = async () => {
    if (!pdfBytes || overlays.length === 0) return;
    setBusy(true);
    try {
      const next = await commitOverlayObjectsToPdf(pdfBytes, overlays, customFonts);
      await applyDocumentEdit('Commit annotations & overlays', next, []);
      showToast('Committed overlays to PDF');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="glass-surface hairline-b no-print flex flex-wrap items-center justify-center gap-1 px-3 py-1.5 text-[12px]"
        role="region"
        aria-label="Annotation tools"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          {SUB_TOOLS.map((t) => (
            <IconButton
              key={t.id}
              icon={t.icon}
              label={t.label}
              active={subTool === t.id}
              size={16}
              onClick={() => {
                if (t.id === 'add-image') {
                  imageInputRef.current?.click();
                } else if (t.id === 'signature') {
                  setSigOpen(true);
                } else {
                  setSubTool(t.id);
                }
              }}
            />
          ))}

          <span className="mx-1 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />

          {QUICK_SYMBOLS.map((sym) => {
            const active = subTool === sym.id;
            return (
              <button
                key={sym.id}
                type="button"
                aria-label={sym.label}
                title={sym.label}
                onClick={() => setSubTool(sym.id)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[13px] font-semibold cursor-pointer transition-colors focus-ring"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? '#fff' : 'var(--text-primary)',
                }}
              >
                {sym.glyph}
              </button>
            );
          })}

          <button
            type="button"
            aria-label="Delete existing image in PDF"
            title="Click existing PDF images to remove them"
            onClick={() => setSubTool('delete-image')}
            className="ml-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors focus-ring"
            style={{
              backgroundColor: subTool === 'delete-image' ? '#FF3B30' : 'var(--bg-control)',
              color: subTool === 'delete-image' ? '#fff' : 'var(--text-primary)',
              border: '0.5px solid var(--hairline)',
            }}
          >
            Delete Image
          </button>
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleImagePick(e.target.files);
            e.target.value = '';
          }}
        />

        <span className="mx-1 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />

        <div className="flex items-center gap-1">
          {COLOR_PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              onClick={() => setColor(c)}
              className="h-4.5 w-4.5 rounded-full cursor-pointer"
              style={{
                backgroundColor: c,
                boxShadow: color === c ? '0 0 0 2px var(--accent)' : '0 0 0 1px rgba(0,0,0,0.18)',
              }}
            />
          ))}
        </div>

        <label className="ml-1 flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Opacity</span>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            className="w-16 accent-[var(--accent)]"
          />
        </label>

        {subTool === 'stamp' && (
          <select
            value={stampLabel}
            onChange={(e) => setStampLabel(e.target.value)}
            aria-label="Stamp preset"
            className="ml-1 rounded-lg px-2 py-1 text-[11.5px]"
            style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
          >
            {STAMPS.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        )}

        {overlays.length > 0 && (
          <PillButton
            size="sm"
            variant="primary"
            disabled={busy}
            onClick={() => void handleApplyOverlays()}
            className="ml-2"
          >
            {busy ? 'Applying…' : `Apply Overlays (${overlays.length})`}
          </PillButton>
        )}
      </div>

      <SignatureModal
        open={sigOpen}
        onClose={() => setSigOpen(false)}
        onInsertSignature={(dataUrl, w, h) => {
          commitOverlaysChange('Add signature', [
            ...overlays,
            {
              id: `sig-${Date.now()}`,
              pageIndex: currentPage,
              kind: 'signature',
              x: 90,
              y: 160,
              width: w,
              height: h,
              opacity: 1,
              dataUrl,
              aspectLocked: true,
            },
          ]);
          showToast('Signature placed — drag into position, then Apply Overlays');
        }}
      />
    </>
  );
};
