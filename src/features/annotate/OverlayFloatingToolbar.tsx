import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import type { OverlayObject } from '../../types/papelle';

const WIDTH_OPTIONS = [1, 2, 3, 4, 6, 8];
const STROKE_COLORS = ['#FF3B30', '#007AFF', '#34C759', '#FFCC00', '#AF52DE', '#FF9500', '#1D1D1F', '#FFFFFF'];
const FILL_COLORS = ['transparent', '#FFFFFF', '#FFCC00', '#007AFF', '#FF3B30', '#34C759', '#D1D5DB', '#1D1D1F'];

interface OverlayFloatingToolbarProps {
  overlay: OverlayObject;
  placeBelow?: boolean;
  alignLeft?: number;
  onUpdate: (patch: Partial<OverlayObject>, commitLabel: string) => void;
  onRotate?: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export const OverlayFloatingToolbar: React.FC<OverlayFloatingToolbarProps> = ({
  overlay,
  placeBelow = false,
  alignLeft = 0,
  onUpdate,
  onRotate,
  onDuplicate,
  onDelete,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [openMenu, setOpenMenu] = useState<'width' | 'fill' | 'color' | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const isImage = overlay.kind === 'image' || overlay.kind === 'signature';
  const isShape = overlay.kind === 'shape';
  const isSymbol = overlay.kind === 'symbol';
  const isClosedShape = isShape && (overlay.shapeType === 'rect' || overlay.shapeType === 'ellipse');
  const activeColor = overlay.color || '#1D1D1F';
  const activeFill = overlay.fillColor || 'transparent';
  const activeWidth = overlay.strokeWidth ?? 2.5;

  const menuVertStyle: React.CSSProperties = placeBelow
    ? { top: 'calc(100% + 6px)' }
    : { bottom: 'calc(100% + 6px)' };

  const btnClass =
    'flex h-8 min-w-[34px] items-center justify-center gap-0.5 px-2 text-[#1D8FE1] transition-colors hover:bg-blue-50 cursor-pointer';

  return (
    <div
      ref={wrapRef}
      data-testid={isImage ? 'image-action-popup' : isShape ? 'shape-action-popup' : 'symbol-action-popup'}
      role="toolbar"
      aria-label={isImage ? 'Image actions' : isShape ? 'Shape actions' : 'Symbol actions'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute z-30 flex items-center rounded-lg bg-white shadow-md"
      style={{
        left: alignLeft,
        ...menuVertStyle,
        border: '1px solid rgba(29, 143, 225, 0.78)',
      }}
    >
      {/* Shape: Line width dropdown */}
      {isShape && (
        <>
          <div className="relative flex items-center">
            <button
              type="button"
              aria-label="Shape line width"
              title="Line width"
              onClick={() => setOpenMenu((m) => (m === 'width' ? null : 'width'))}
              className={btnClass}
            >
              <span
                className="inline-block w-3.5 rounded-full"
                style={{
                  height: Math.max(2, Math.min(5, Math.round(activeWidth))),
                  backgroundColor: '#1D8FE1',
                }}
              />
              <Icon name="chevron-down" size={11} />
            </button>

            {openMenu === 'width' && (
              <div
                role="menu"
                aria-label="Line width options"
                className="absolute left-0 top-[calc(100%+6px)] z-40 flex min-w-[116px] flex-col rounded-xl bg-white p-1 shadow-lg"
                style={{ border: '1px solid rgba(29, 143, 225, 0.35)' }}
              >
                {WIDTH_OPTIONS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    role="menuitemradio"
                    aria-checked={Math.abs(activeWidth - w) < 0.3}
                    onClick={() => {
                      onUpdate({ strokeWidth: w }, 'Change shape line width');
                      setOpenMenu(null);
                    }}
                    className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12px] text-slate-800 hover:bg-blue-50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="inline-block w-8 rounded-full bg-slate-800"
                        style={{ height: Math.max(1.5, w) }}
                      />
                    </span>
                    <span className="tabular-nums text-[11px] font-medium text-slate-600">{w}px</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="h-5 w-[1px]" style={{ backgroundColor: 'rgba(29, 143, 225, 0.35)' }} />
        </>
      )}

      {/* Closed Shape: Fill color dropdown */}
      {isClosedShape && (
        <>
          <div className="relative flex items-center">
            <button
              type="button"
              aria-label="Shape fill color"
              title="Fill color"
              onClick={() => setOpenMenu((m) => (m === 'fill' ? null : 'fill'))}
              className={btnClass}
            >
              <span
                className="inline-block h-3.5 w-3.5 rounded-[3px]"
                style={{
                  border: '1.5px solid #1D8FE1',
                  backgroundColor: activeFill !== 'transparent' ? activeFill : 'transparent',
                }}
              />
              <Icon name="chevron-down" size={11} />
            </button>

            {openMenu === 'fill' && (
              <div
                role="dialog"
                aria-label="Fill color options"
                className="absolute left-0 top-[calc(100%+6px)] z-40 flex w-[148px] flex-wrap items-center gap-1.5 rounded-xl bg-white p-2 shadow-lg"
                style={{ border: '1px solid rgba(29, 143, 225, 0.35)' }}
              >
                {FILL_COLORS.map((fc) => {
                  const selected = activeFill.toLowerCase() === fc.toLowerCase();
                  return (
                    <button
                      key={fc}
                      type="button"
                      aria-label={fc === 'transparent' ? 'No fill' : `Fill ${fc}`}
                      onClick={() => {
                        onUpdate({ fillColor: fc }, 'Change shape fill');
                        setOpenMenu(null);
                      }}
                      className="h-5 w-5 rounded-full cursor-pointer transition-transform hover:scale-110"
                      style={{
                        backgroundColor: fc === 'transparent' ? '#FFFFFF' : fc,
                        backgroundImage:
                          fc === 'transparent'
                            ? 'linear-gradient(135deg, transparent 44%, #FF3B30 45%, #FF3B30 55%, transparent 56%)'
                            : undefined,
                        boxShadow: selected
                          ? '0 0 0 2px #FFFFFF, 0 0 0 3.5px #1D8FE1'
                          : 'inset 0 0 0 1px rgba(0,0,0,0.22)',
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
          <span className="h-5 w-[1px]" style={{ backgroundColor: 'rgba(29, 143, 225, 0.35)' }} />
        </>
      )}

      {/* Symbol: Rotate button */}
      {(isImage || isSymbol) && onRotate && (
        <>
          <button
            type="button"
            aria-label={isImage ? 'Rotate image 90°' : 'Rotate symbol 90°'}
            title="Rotate 90°"
            onClick={onRotate}
            className={btnClass}
          >
            <Icon name="rotate-cw" size={16} />
          </button>
          <span className="h-5 w-[1px]" style={{ backgroundColor: 'rgba(29, 143, 225, 0.35)' }} />
        </>
      )}

      {/* Shape or Symbol: Color dropdown */}
      {(isShape || isSymbol) && (
        <>
          <div className="relative flex items-center">
            <button
              type="button"
              aria-label={isShape ? 'Shape color' : 'Symbol color'}
              title="Color"
              onClick={() => setOpenMenu((m) => (m === 'color' ? null : 'color'))}
              className={btnClass}
            >
              <span
                className="inline-block h-3.5 w-3.5 rounded-full"
                style={{
                  backgroundColor: activeColor,
                  boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.25)',
                }}
              />
              <Icon name="chevron-down" size={11} />
            </button>

            {openMenu === 'color' && (
              <div
                role="dialog"
                aria-label="Color options"
                className="absolute left-0 top-[calc(100%+6px)] z-40 flex w-[148px] flex-wrap items-center gap-1.5 rounded-xl bg-white p-2 shadow-lg"
                style={{ border: '1px solid rgba(29, 143, 225, 0.35)' }}
              >
                {STROKE_COLORS.map((c) => {
                  const selected = activeColor.toLowerCase() === c.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Color ${c}`}
                      onClick={() => {
                        onUpdate({ color: c }, isShape ? 'Change shape color' : 'Change symbol color');
                        setOpenMenu(null);
                      }}
                      className="h-5 w-5 rounded-full cursor-pointer transition-transform hover:scale-110"
                      style={{
                        backgroundColor: c,
                        boxShadow: selected
                          ? '0 0 0 2px #FFFFFF, 0 0 0 3.5px #1D8FE1'
                          : 'inset 0 0 0 1px rgba(0,0,0,0.22)',
                      }}
                    />
                  );
                })}
                <label className="mt-1 flex w-full items-center justify-between border-t border-slate-200 pt-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <span>Custom</span>
                  <input
                    type="color"
                    aria-label="Custom overlay color"
                    value={activeColor}
                    onChange={(e) => onUpdate({ color: e.target.value }, 'Change color')}
                    className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            )}
          </div>
          <span className="h-5 w-[1px]" style={{ backgroundColor: 'rgba(29, 143, 225, 0.35)' }} />
        </>
      )}

      {/* Duplicate */}
      <button
        type="button"
        aria-label={isImage ? 'Duplicate image' : isShape ? 'Duplicate shape' : 'Duplicate symbol'}
        title="Duplicate"
        onClick={onDuplicate}
        className={btnClass}
      >
        <Icon name="duplicate" size={16} />
      </button>

      <span className="h-5 w-[1px]" style={{ backgroundColor: 'rgba(29, 143, 225, 0.35)' }} />

      {/* Delete */}
      <button
        type="button"
        aria-label={isImage ? 'Delete image' : isShape ? 'Delete shape' : 'Delete symbol'}
        title="Delete"
        onClick={onDelete}
        className="flex h-8 min-w-[34px] items-center justify-center px-2 text-[#1D8FE1] transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
      >
        <Icon name="trash" size={16} />
      </button>
    </div>
  );
};
