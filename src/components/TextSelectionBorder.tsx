import React, { useLayoutEffect, useState } from 'react';

export const SELECTION_BORDER_PAD_X = 4;
export const SELECTION_BORDER_PAD_Y = 3;

interface DashSegment {
  start: number;
  end: number;
}

function computeEdgeDashes(edgeLength: number, cornerArm: number): DashSegment[] {
  const available = edgeLength - cornerArm * 2;
  if (available < 6) return [];

  const targetDash = 5.5;
  const targetGap = 4.2;
  const minGap = 2.4;

  const count =
    available < targetDash + minGap * 2
      ? 1
      : Math.max(1, Math.round((available - targetGap) / (targetDash + targetGap)));

  let dashLen = targetDash;
  if (available - count * dashLen < (count + 1) * minGap) {
    dashLen = Math.max(2.2, (available - (count + 1) * minGap) / count);
  }

  const gapLen = (available - count * dashLen) / (count + 1);
  const segments: DashSegment[] = [];

  for (let i = 0; i < count; i++) {
    const start = cornerArm + gapLen + i * (dashLen + gapLen);
    segments.push({ start, end: start + dashLen });
  }

  return segments;
}

/**
 * Builds an SVG path with crisp 90° L-shaped outer corners and evenly
 * distributed symmetrical dashes along all four edges.
 */
export function buildDashedSelectionPath(width: number, height: number, inset = 0.75): string {
  const x0 = inset;
  const y0 = inset;
  const x1 = Math.max(x0 + 4, width - inset);
  const y1 = Math.max(y0 + 4, height - inset);
  const innerW = x1 - x0;
  const innerH = y1 - y0;

  const arm = Math.min(4, Math.max(2, Math.min(innerW, innerH) * 0.16));
  const f = (n: number) => n.toFixed(2);

  const d: string[] = [
    // Crisp 90° L-corner brackets
    `M ${f(x0)} ${f(y0 + arm)} L ${f(x0)} ${f(y0)} L ${f(x0 + arm)} ${f(y0)}`,
    `M ${f(x1 - arm)} ${f(y0)} L ${f(x1)} ${f(y0)} L ${f(x1)} ${f(y0 + arm)}`,
    `M ${f(x1)} ${f(y1 - arm)} L ${f(x1)} ${f(y1)} L ${f(x1 - arm)} ${f(y1)}`,
    `M ${f(x0 + arm)} ${f(y1)} L ${f(x0)} ${f(y1)} L ${f(x0)} ${f(y1 - arm)}`,
  ];

  for (const seg of computeEdgeDashes(innerW, arm)) {
    d.push(`M ${f(x0 + seg.start)} ${f(y0)} L ${f(x0 + seg.end)} ${f(y0)}`);
    d.push(`M ${f(x0 + seg.start)} ${f(y1)} L ${f(x0 + seg.end)} ${f(y1)}`);
  }

  for (const seg of computeEdgeDashes(innerH, arm)) {
    d.push(`M ${f(x0)} ${f(y0 + seg.start)} L ${f(x0)} ${f(y0 + seg.end)}`);
    d.push(`M ${f(x1)} ${f(y0 + seg.start)} L ${f(x1)} ${f(y0 + seg.end)}`);
  }

  return d.join(' ');
}

interface TextSelectionBorderProps {
  width: number;
  height: number;
  stroke?: string;
  strokeWidth?: number;
}

export const TextSelectionBorder: React.FC<TextSelectionBorderProps> = ({
  width,
  height,
  stroke = 'rgba(24, 24, 27, 0.9)',
  strokeWidth = 1.5,
}) => {
  const svgW = Math.max(14, Math.round(width + SELECTION_BORDER_PAD_X * 2));
  const svgH = Math.max(12, Math.round(height + SELECTION_BORDER_PAD_Y * 2));
  const pathData = buildDashedSelectionPath(svgW, svgH);

  return (
    <svg
      data-testid="text-selection-border"
      aria-hidden="true"
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      style={{
        position: 'absolute',
        left: -SELECTION_BORDER_PAD_X,
        top: -SELECTION_BORDER_PAD_Y,
        width: svgW,
        height: svgH,
        pointerEvents: 'none',
        overflow: 'visible',
      }}
    >
      <path
        d={pathData}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="miter"
        strokeLinecap="butt"
      />
    </svg>
  );
};

export type TextBoxResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface ObservedTextSelectionBorderProps {
  targetRef: React.RefObject<HTMLElement | null>;
  fallbackWidth: number;
  fallbackHeight: number;
  left: number;
  top: number;
  transform?: string;
  transformOrigin?: string;
  zIndex?: number;
  depsKey?: string;
  onMoveStart?: (e: React.PointerEvent) => void;
  onResizeStart?: (handle: TextBoxResizeHandle, e: React.PointerEvent) => void;
}

const TEXT_RESIZE_HANDLES: Array<{
  handle: TextBoxResizeHandle;
  style: React.CSSProperties;
  cursor: string;
}> = [
  { handle: 'nw', style: { left: -SELECTION_BORDER_PAD_X - 4, top: -SELECTION_BORDER_PAD_Y - 4 }, cursor: 'nwse-resize' },
  { handle: 'n', style: { left: '50%', top: -SELECTION_BORDER_PAD_Y - 4, transform: 'translateX(-50%)' }, cursor: 'ns-resize' },
  { handle: 'ne', style: { right: -SELECTION_BORDER_PAD_X - 4, top: -SELECTION_BORDER_PAD_Y - 4 }, cursor: 'nesw-resize' },
  { handle: 'e', style: { right: -SELECTION_BORDER_PAD_X - 4, top: '50%', transform: 'translateY(-50%)' }, cursor: 'ew-resize' },
  { handle: 'se', style: { right: -SELECTION_BORDER_PAD_X - 4, bottom: -SELECTION_BORDER_PAD_Y - 4 }, cursor: 'nwse-resize' },
  { handle: 's', style: { left: '50%', bottom: -SELECTION_BORDER_PAD_Y - 4, transform: 'translateX(-50%)' }, cursor: 'ns-resize' },
  { handle: 'sw', style: { left: -SELECTION_BORDER_PAD_X - 4, bottom: -SELECTION_BORDER_PAD_Y - 4 }, cursor: 'nesw-resize' },
  { handle: 'w', style: { left: -SELECTION_BORDER_PAD_X - 4, top: '50%', transform: 'translateY(-50%)' }, cursor: 'ew-resize' },
];

/**
 * Mirrors an active contentEditable text box via ResizeObserver so the dashed
 * selection border resizes live with typed text without injecting SVG nodes inside the editor.
 */
export const ObservedTextSelectionBorder: React.FC<ObservedTextSelectionBorderProps> = ({
  targetRef,
  fallbackWidth,
  fallbackHeight,
  left,
  top,
  transform,
  transformOrigin,
  zIndex,
  depsKey,
  onMoveStart,
  onResizeStart,
}) => {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const el = targetRef.current;
    if (!el) return;

    const sync = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 0 && h > 0) {
        setSize((prev) => (prev && prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };

    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [targetRef, depsKey]);

  const boxWidth = size?.width ?? fallbackWidth;
  const boxHeight = size?.height ?? fallbackHeight;

  return (
    <div
      style={{
        position: 'absolute',
        left,
        top,
        width: boxWidth,
        height: boxHeight,
        transform,
        transformOrigin,
        pointerEvents: 'none',
        zIndex,
      }}
    >
      <TextSelectionBorder width={boxWidth} height={boxHeight} />
      {onMoveStart && (
        <>
          <div
            data-text-move-handle="true"
            role="button"
            tabIndex={-1}
            aria-label="Move text block"
            title="Drag to move text anywhere"
            onPointerDown={onMoveStart}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              left: -SELECTION_BORDER_PAD_X,
              ...(top < 28 ? { bottom: -25 } : { top: -25 }),
              pointerEvents: 'auto',
              cursor: 'grab',
            }}
            className="flex h-5 items-center gap-1 rounded-md bg-zinc-900 px-1.5 text-[10.5px] font-medium text-white shadow-sm select-none hover:bg-zinc-800"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="5 9 2 12 5 15" />
              <polyline points="9 5 12 2 15 5" />
              <polyline points="15 19 12 22 9 19" />
              <polyline points="19 9 22 12 19 15" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <line x1="12" y1="2" x2="12" y2="22" />
            </svg>
            <span>Move</span>
          </div>
          {/* Draggable perimeter edges around contentEditable so grabbing the border also moves the text */}
          <div
            data-text-move-handle="true"
            onPointerDown={onMoveStart}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left: -6, right: -6, top: -7, height: 7, pointerEvents: 'auto', cursor: 'move' }}
          />
          <div
            data-text-move-handle="true"
            onPointerDown={onMoveStart}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left: -6, right: -6, bottom: -7, height: 7, pointerEvents: 'auto', cursor: 'move' }}
          />
          <div
            data-text-move-handle="true"
            onPointerDown={onMoveStart}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left: -7, top: 0, bottom: 0, width: 7, pointerEvents: 'auto', cursor: 'move' }}
          />
          <div
            data-text-move-handle="true"
            onPointerDown={onMoveStart}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', right: -7, top: 0, bottom: 0, width: 7, pointerEvents: 'auto', cursor: 'move' }}
          />
        </>
      )}
      {onResizeStart &&
        TEXT_RESIZE_HANDLES.map((h) => (
          <div
            key={h.handle}
            data-text-resize-handle={h.handle}
            role="button"
            tabIndex={-1}
            aria-label={`Resize text box ${h.handle}`}
            onPointerDown={(e) => onResizeStart(h.handle, e)}
            onClick={(e) => e.stopPropagation()}
            className="absolute z-10 h-2 w-2 bg-white shadow-xs"
            style={{
              ...h.style,
              cursor: h.cursor,
              pointerEvents: 'auto',
              border: '1.5px solid #1D8FE1',
            }}
          />
        ))}
    </div>
  );
};
