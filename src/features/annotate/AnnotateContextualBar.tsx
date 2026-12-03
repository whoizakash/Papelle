import React, { useEffect, useRef, useState } from 'react';
import { IconButton, PillButton } from '../../components/AppleUI';
import { Icon } from '../../components/Icon';
import { ColorWheelPicker } from '../../components/ColorWheelPicker';
import { commitOverlayObjectsToPdf } from '../../engine/annotEngine';
import { MAX_IMAGE_BYTES, validateImageBytes } from '../../engine/fileValidation';
import { useAppStore } from '../../store/useAppStore';
import type { AnnotateSubTool } from '../../types/papelle';
import { SignatureModal } from './SignatureModal';

const SUB_TOOLS: Array<{ id: AnnotateSubTool; icon: Parameters<typeof IconButton>[0]['icon']; label: string }> = [
  { id: 'highlight', icon: 'highlight', label: 'Highlight' },
  { id: 'underline', icon: 'underline', label: 'Underline' },
  { id: 'strikeout', icon: 'strikethrough', label: 'Strikethrough' },
  { id: 'note', icon: 'note', label: 'Sticky Note' },
  { id: 'pen', icon: 'pencil', label: 'Freehand Pen' },
  { id: 'eraser', icon: 'eraser', label: 'Eraser' },
  { id: 'rect', icon: 'square', label: 'Shapes' },
  { id: 'callout', icon: 'callout', label: 'Callout' },
  { id: 'add-text', icon: 'text-cursor', label: 'Add Text Box' },
  { id: 'add-image', icon: 'image', label: 'Add Image' },
  { id: 'signature', icon: 'signature', label: 'Signature' },
  { id: 'stamp', icon: 'stamp', label: 'Stamp' },
  { id: 'link', icon: 'link', label: 'Add Link' },
  { id: 'whiteout', icon: 'whiteout', label: 'Whiteout' },
  { id: 'redact', icon: 'redact', label: 'True Redact' },
];

const SHAPE_OPTIONS: Array<{ id: 'rect' | 'ellipse' | 'line' | 'arrow'; icon: 'square' | 'circle' | 'line' | 'arrow-up-right'; label: string }> = [
  { id: 'rect', icon: 'square', label: 'Rectangle' },
  { id: 'ellipse', icon: 'circle', label: 'Ellipse' },
  { id: 'line', icon: 'line', label: 'Line' },
  { id: 'arrow', icon: 'arrow-up-right', label: 'Arrow' },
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
  const underlineWrapRef = useRef<HTMLDivElement>(null);
  const underlineHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eraserWrapRef = useRef<HTMLDivElement>(null);
  const eraserHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shapesWrapRef = useRef<HTMLDivElement>(null);
  const [sigOpen, setSigOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [underlineVariant, setUnderlineVariant] = useState<'underline' | 'squiggly'>('underline');
  const [underlineMenuOpen, setUnderlineMenuOpen] = useState(false);
  const [eraserMenuOpen, setEraserMenuOpen] = useState(false);
  const [shapeVariant, setShapeVariant] = useState<'rect' | 'ellipse' | 'line' | 'arrow'>('rect');
  const [shapesMenuOpen, setShapesMenuOpen] = useState(false);

  const subTool = useAppStore((s) => s.annotateSubTool);
  const setSubTool = useAppStore((s) => s.setAnnotateSubTool);
  const eraserSize = useAppStore((s) => s.annotateEraserSize);
  const setEraserSize = useAppStore((s) => s.setAnnotateEraserSize);

  useEffect(() => {
    if (subTool === 'underline' || subTool === 'squiggly') {
      setUnderlineVariant(subTool);
    } else if (subTool === 'rect' || subTool === 'ellipse' || subTool === 'line' || subTool === 'arrow') {
      setShapeVariant(subTool);
    }
  }, [subTool]);

  useEffect(() => {
    if (!shapesMenuOpen) return;
    const onDocDown = (e: PointerEvent) => {
      if (shapesWrapRef.current && !shapesWrapRef.current.contains(e.target as Node)) {
        setShapesMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShapesMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [shapesMenuOpen]);

  useEffect(() => {
    if (!underlineMenuOpen) return;
    const onDocDown = (e: PointerEvent) => {
      if (underlineWrapRef.current && !underlineWrapRef.current.contains(e.target as Node)) {
        setUnderlineMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUnderlineMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [underlineMenuOpen]);

  useEffect(() => {
    if (!eraserMenuOpen) return;
    const onDocDown = (e: PointerEvent) => {
      if (eraserWrapRef.current && !eraserWrapRef.current.contains(e.target as Node)) {
        setEraserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEraserMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [eraserMenuOpen]);
  const color = useAppStore((s) => s.annotateColor);
  const setColor = useAppStore((s) => s.setAnnotateColor);
  const opacity = useAppStore((s) => s.annotateOpacity);
  const setOpacity = useAppStore((s) => s.setAnnotateOpacity);
  const stampLabel = useAppStore((s) => s.stampLabel);
  const setStampLabel = useAppStore((s) => s.setStampLabel);
  const overlays = useAppStore((s) => s.overlays);
  const selectedOverlayIds = useAppStore((s) => s.selectedOverlayIds);
  const commitOverlaysChange = useAppStore((s) => s.commitOverlaysChange);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const customFonts = useAppStore((s) => s.customFonts);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const handleColorChange = (nextColor: string) => {
    setColor(nextColor);
    if (selectedOverlayIds.length > 0) {
      useAppStore.setState((s) => ({
        overlays: s.overlays.map((o) =>
          selectedOverlayIds.includes(o.id) ? { ...o, color: nextColor } : o
        ),
      }));
    }
  };

  const handleOpacityChange = (nextOpacity: number) => {
    setOpacity(nextOpacity);
    if (selectedOverlayIds.length > 0) {
      useAppStore.setState((s) => ({
        overlays: s.overlays.map((o) =>
          selectedOverlayIds.includes(o.id) ? { ...o, opacity: nextOpacity } : o
        ),
      }));
    }
  };

  const handleImagePick = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    if (file.size > MAX_IMAGE_BYTES) {
      showToast('Image exceeds 25 MB limit');
      return;
    }
    try {
      const rawBytes = new Uint8Array(await file.arrayBuffer());
      validateImageBytes(rawBytes, file.name);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unsupported image file');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const aspect = img.height / Math.max(1, img.width);
        const w = 180;
        const h = Math.max(30, Math.round(w * aspect));
        const newId = `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const state = useAppStore.getState();
        commitOverlaysChange('Add image', [
          ...state.overlays,
          {
            id: newId,
            pageIndex: state.currentPage,
            kind: 'image',
            x: 80,
            y: 120,
            width: w,
            height: h,
            rotation: 0,
            opacity: 1,
            dataUrl: reader.result as string,
            aspectLocked: true,
          },
        ]);
        state.setAnnotateSubTool('add-image');
        state.setSelectedOverlayIds([newId]);
        showToast('Image inserted — rotate, duplicate, or delete from its popup');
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
        className="glass-surface hairline-b no-print relative z-40 flex flex-wrap items-center justify-center gap-1 px-3 py-1.5 text-[12px]"
        role="region"
        aria-label="Annotation tools"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          {SUB_TOOLS.map((t) => {
            if (t.id === 'underline') {
              const isUnderlineActive = subTool === 'underline' || subTool === 'squiggly';
              const activeLabel = underlineVariant === 'squiggly' ? 'Squiggly Underline' : 'Underline';
              return (
                <div
                  key="underline-group"
                  ref={underlineWrapRef}
                  className="relative inline-flex items-center"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setUnderlineMenuOpen((o) => !o);
                  }}
                  onPointerDown={(e) => {
                    if (e.button === 0 && e.pointerType === 'touch') {
                      underlineHoldTimer.current = setTimeout(() => setUnderlineMenuOpen(true), 420);
                    }
                  }}
                  onPointerUp={() => {
                    if (underlineHoldTimer.current) clearTimeout(underlineHoldTimer.current);
                  }}
                  onPointerCancel={() => {
                    if (underlineHoldTimer.current) clearTimeout(underlineHoldTimer.current);
                  }}
                >
                  <IconButton
                    icon={underlineVariant}
                    label={`${activeLabel} (Right-click for options)`}
                    active={isUnderlineActive}
                    size={16}
                    onClick={() => setSubTool(underlineVariant)}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-1 bottom-1 h-0 w-0 border-l-[4px] border-l-transparent border-b-[4px]"
                    style={{ borderBottomColor: isUnderlineActive ? 'var(--accent)' : 'var(--text-tertiary)' }}
                  />

                  {underlineMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Underline style options"
                      className="glass-popover absolute left-0 top-[calc(100%+8px)] z-50 flex min-w-[164px] flex-col rounded-xl p-1 text-[12px]"
                    >
                      {(
                        [
                          { id: 'underline', label: 'Underline' },
                          { id: 'squiggly', label: 'Squiggly' },
                        ] as const
                      ).map((opt) => {
                        const checked = underlineVariant === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={checked}
                            onClick={() => {
                              setUnderlineVariant(opt.id);
                              setSubTool(opt.id);
                              setUnderlineMenuOpen(false);
                            }}
                            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-control)] cursor-pointer"
                            style={{ color: checked ? 'var(--accent)' : 'var(--text-primary)' }}
                          >
                            <span className="flex items-center gap-2">
                              <Icon name={opt.id} size={15} />
                              <span className="font-medium">{opt.label}</span>
                            </span>
                            {checked && <Icon name="check" size={13} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            if (t.id === 'eraser') {
              const isEraserActive = subTool === 'eraser';
              return (
                <div
                  key="eraser-group"
                  ref={eraserWrapRef}
                  className="relative inline-flex items-center"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setEraserMenuOpen((o) => !o);
                  }}
                  onPointerDown={(e) => {
                    if (e.button === 0 && e.pointerType === 'touch') {
                      eraserHoldTimer.current = setTimeout(() => setEraserMenuOpen(true), 420);
                    }
                  }}
                  onPointerUp={() => {
                    if (eraserHoldTimer.current) clearTimeout(eraserHoldTimer.current);
                  }}
                  onPointerCancel={() => {
                    if (eraserHoldTimer.current) clearTimeout(eraserHoldTimer.current);
                  }}
                >
                  <IconButton
                    icon="eraser"
                    label="Eraser — erases highlights, underlines & strikeouts (Right-click for size)"
                    active={isEraserActive}
                    size={16}
                    onClick={() => setSubTool('eraser')}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-1 bottom-1 h-0 w-0 border-l-[4px] border-l-transparent border-b-[4px]"
                    style={{ borderBottomColor: isEraserActive ? 'var(--accent)' : 'var(--text-tertiary)' }}
                  />

                  {eraserMenuOpen && (
                    <div
                      role="dialog"
                      aria-label="Eraser size options"
                      className="glass-popover absolute left-0 top-[calc(100%+8px)] z-50 flex w-[210px] flex-col gap-2.5 rounded-2xl p-3 text-[12px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          Eraser Size
                        </span>
                        <span className="tabular-nums font-medium" style={{ color: 'var(--accent)' }}>
                          {eraserSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Eraser size"
                        min={8}
                        max={80}
                        step={2}
                        value={eraserSize}
                        onInput={(e) => setEraserSize(Number((e.target as HTMLInputElement).value))}
                        onChange={(e) => setEraserSize(Number(e.target.value))}
                        className="h-2 w-full cursor-pointer accent-[var(--accent)]"
                      />
                      <div className="flex items-center justify-between gap-1">
                        {[12, 24, 40, 64].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setEraserSize(preset);
                              setSubTool('eraser');
                              setEraserMenuOpen(false);
                            }}
                            className="flex flex-1 items-center justify-center rounded-lg py-1 text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-control)]"
                            style={{
                              backgroundColor: eraserSize === preset ? 'var(--accent-soft)' : 'transparent',
                              color: eraserSize === preset ? 'var(--accent)' : 'var(--text-secondary)',
                              border: '0.5px solid var(--hairline)',
                            }}
                          >
                            {preset}px
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            if (t.id === 'rect') {
              const isShapeActive =
                subTool === 'rect' || subTool === 'ellipse' || subTool === 'line' || subTool === 'arrow';
              const activeShapeMeta = SHAPE_OPTIONS.find((s) => s.id === shapeVariant) ?? SHAPE_OPTIONS[0];
              return (
                <div key="shapes-group" ref={shapesWrapRef} className="relative inline-flex items-center">
                  <button
                    type="button"
                    aria-label="Shapes"
                    aria-expanded={shapesMenuOpen}
                    aria-haspopup="menu"
                    title={`Shapes (${activeShapeMeta.label})`}
                    onClick={() => setShapesMenuOpen((o) => !o)}
                    className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-[11.5px] font-medium transition-colors cursor-pointer focus-ring"
                    style={{
                      backgroundColor: isShapeActive ? 'var(--accent-soft)' : 'transparent',
                      color: isShapeActive ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <Icon name={activeShapeMeta.icon} size={15} />
                    <span>Shapes</span>
                    <Icon name="chevron-down" size={12} />
                  </button>

                  {shapesMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Shapes"
                      className="glass-popover absolute left-0 top-[calc(100%+8px)] z-50 flex min-w-[152px] flex-col rounded-xl p-1 text-[12px]"
                    >
                      {SHAPE_OPTIONS.map((opt) => {
                        const checked = subTool === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={checked}
                            onClick={() => {
                              setShapeVariant(opt.id);
                              setSubTool(opt.id);
                              setShapesMenuOpen(false);
                            }}
                            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-control)] cursor-pointer"
                            style={{ color: checked ? 'var(--accent)' : 'var(--text-primary)' }}
                          >
                            <span className="flex items-center gap-2">
                              <Icon name={opt.icon} size={15} />
                              <span className="font-medium">{opt.label}</span>
                            </span>
                            {checked && <Icon name="check" size={13} />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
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
            );
          })}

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
                className="flex h-7 w-7 items-center justify-center rounded-[2px] text-[13px] font-semibold cursor-pointer transition-colors focus-ring"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--on-accent)' : 'var(--text-primary)',
                }}
              >
                {sym.glyph}
              </button>
            );
          })}
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            void handleImagePick(e.target.files);
            e.target.value = '';
          }}
        />

        <span className="mx-1 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />

        <div className="flex items-center gap-2 px-1" role="group" aria-label="Color presets">
          {COLOR_PRESETS.map((c) => {
            const active = color.toUpperCase() === c.toUpperCase();
            return (
              <button
                key={c}
                type="button"
                aria-label={`Color ${c}`}
                onClick={() => handleColorChange(c)}
                className="h-[18px] w-[18px] shrink-0 rounded-full cursor-pointer transition-transform hover:scale-110 focus-ring"
                style={{
                  backgroundColor: c,
                  boxShadow: active
                    ? '0 0 0 2px var(--bg-shell), 0 0 0 3.5px var(--accent)'
                    : 'inset 0 0 0 1px rgba(128,128,128,0.35)',
                }}
              />
            );
          })}
          <ColorWheelPicker
            color={color}
            onChange={handleColorChange}
            isCustomActive={!COLOR_PRESETS.some((p) => p.toUpperCase() === color.toUpperCase())}
          />
        </div>

        <span className="mx-1 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />

        <div className="flex items-center gap-2 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Opacity</span>
          {(() => {
            const selectedOverlay =
              selectedOverlayIds.length === 1
                ? overlays.find((o) => o.id === selectedOverlayIds[0])
                : undefined;
            const effectiveOpacity = selectedOverlay?.opacity ?? opacity;
            return (
              <>
                <input
                  type="range"
                  aria-label="Opacity"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={effectiveOpacity}
                  onInput={(e) => handleOpacityChange(Number((e.target as HTMLInputElement).value))}
                  onChange={(e) => handleOpacityChange(Number(e.target.value))}
                  className="h-2 w-20 cursor-pointer accent-[var(--accent)]"
                />
                <span className="font-mono-tech w-8 text-[11px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  {Math.round(effectiveOpacity * 100)}%
                </span>
              </>
            );
          })()}
        </div>

        {subTool === 'stamp' && (
          <select
            value={stampLabel}
            onChange={(e) => setStampLabel(e.target.value)}
            aria-label="Stamp preset"
            className="ml-1 rounded-[2px] px-2 py-1 text-[11.5px]"
            style={{ backgroundColor: 'var(--bg-control)', border: '1px solid var(--hairline)' }}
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
          const newId = `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const state = useAppStore.getState();
          commitOverlaysChange('Add signature', [
            ...state.overlays,
            {
              id: newId,
              pageIndex: state.currentPage,
              kind: 'signature',
              x: 90,
              y: 160,
              width: w,
              height: h,
              rotation: 0,
              opacity: 1,
              dataUrl,
              aspectLocked: true,
            },
          ]);
          state.setSelectedOverlayIds([newId]);
          showToast('Signature placed — drag into position, then Apply Overlays');
        }}
      />
    </>
  );
};
