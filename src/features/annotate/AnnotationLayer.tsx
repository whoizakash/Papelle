import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { hexToTuple } from '../../engine/annotEngine';
import { sanitizeCssFontFamily, sanitizeLinkUri } from '../../engine/fileValidation';
import { mupdfClient } from '../../engine/mupdfClient';
import { useAppStore } from '../../store/useAppStore';
import type { OverlayObject } from '../../types/papelle';
import { OverlayFloatingToolbar } from './OverlayFloatingToolbar';

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'p1' | 'p2';

const RESIZE_HANDLES: Array<{
  handle: Exclude<ResizeHandle, 'p1' | 'p2'>;
  style: React.CSSProperties;
  cursor: string;
}> = [
  { handle: 'nw', style: { left: -5, top: -5 }, cursor: 'nwse-resize' },
  { handle: 'n', style: { left: '50%', top: -5, transform: 'translateX(-50%)' }, cursor: 'ns-resize' },
  { handle: 'ne', style: { right: -5, top: -5 }, cursor: 'nesw-resize' },
  { handle: 'e', style: { right: -5, top: '50%', transform: 'translateY(-50%)' }, cursor: 'ew-resize' },
  { handle: 'se', style: { right: -5, bottom: -5 }, cursor: 'nwse-resize' },
  { handle: 's', style: { left: '50%', bottom: -5, transform: 'translateX(-50%)' }, cursor: 'ns-resize' },
  { handle: 'sw', style: { left: -5, bottom: -5 }, cursor: 'nesw-resize' },
  { handle: 'w', style: { left: -5, top: '50%', transform: 'translateY(-50%)' }, cursor: 'ew-resize' },
];

const CARDINAL_HANDLES = RESIZE_HANDLES.filter((h) => ['n', 'e', 's', 'w'].includes(h.handle));
const CORNER_HANDLES = RESIZE_HANDLES.filter((h) => ['nw', 'ne', 'se', 'sw'].includes(h.handle));

interface AnnotationLayerProps {
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  scale: number;
}

export const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  pageIndex,
  widthPt,
  heightPt,
  scale,
}) => {
  const activeTool = useAppStore((s) => s.activeTool);
  const subTool = useAppStore((s) => s.annotateSubTool);
  const color = useAppStore((s) => s.annotateColor);
  const opacity = useAppStore((s) => s.annotateOpacity);
  const strokeWidth = useAppStore((s) => s.annotateStrokeWidth);
  const eraserSize = useAppStore((s) => s.annotateEraserSize);
  const stampLabel = useAppStore((s) => s.stampLabel);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const overlays = useAppStore((s) => s.overlays);
  const selectedOverlayIds = useAppStore((s) => s.selectedOverlayIds);
  const setSelectedOverlayIds = useAppStore((s) => s.setSelectedOverlayIds);
  const commitOverlaysChange = useAppStore((s) => s.commitOverlaysChange);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const layerRef = useRef<HTMLDivElement>(null);
  const [dragBox, setDragBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [inkPoints, setInkPoints] = useState<[number, number][]>([]);
  const [eraserPoints, setEraserPoints] = useState<[number, number][]>([]);
  const [eraserCursor, setEraserCursor] = useState<{ xPx: number; yPx: number } | null>(null);
  const [snapGuide, setSnapGuide] = useState<{ x?: number; y?: number }>({});
  const [imageRects, setImageRects] = useState<Array<[number, number, number, number]>>([]);
  const [selectedPdfImageIdx, setSelectedPdfImageIdx] = useState<number | null>(null);
  const [moving, setMoving] = useState<{
    id: string;
    mode: 'move' | 'resize';
    handle?: ResizeHandle;
    startX: number;
    startY: number;
    orig: OverlayObject;
  } | null>(null);

  const pageOverlays = overlays.filter((o) => o.pageIndex === pageIndex);

  useEffect(() => {
    let cancelled = false;
    setSelectedPdfImageIdx(null);
    if (activeTool !== 'annotate' || !pdfBytes) {
      setImageRects([]);
      return;
    }
    void mupdfClient.getPageImageRects(pdfBytes, pageIndex).then((rects) => {
      if (!cancelled) setImageRects(rects);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTool, pdfBytes, pageIndex]);

  useEffect(() => {
    if (activeTool !== 'annotate') return;
    const onKey = (e: KeyboardEvent) => {
      if (selectedOverlayIds.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        commitOverlaysChange(
          'Delete overlay',
          overlays.filter((o) => !selectedOverlayIds.includes(o.id))
        );
        setSelectedOverlayIds([]);
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        commitOverlaysChange(
          'Nudge overlay',
          overlays.map((o) =>
            selectedOverlayIds.includes(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o
          )
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, selectedOverlayIds, overlays, commitOverlaysChange, setSelectedOverlayIds]);

  const getPt = (e: React.PointerEvent) => {
    const rect = layerRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(widthPt, (e.clientX - rect.left) / scale)),
      y: Math.max(0, Math.min(heightPt, (e.clientY - rect.top) / scale)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (activeTool !== 'annotate') return;
    if (e.target !== layerRef.current) return;
    const hadSelection = selectedOverlayIds.length > 0 || selectedPdfImageIdx !== null;
    setSelectedOverlayIds([]);
    const pt = getPt(e);

    if (subTool === 'add-image') {
      const hitIdx = imageRects.findIndex(
        ([x0, y0, x1, y1]) => pt.x >= x0 && pt.x <= x1 && pt.y >= y0 && pt.y <= y1
      );
      setSelectedPdfImageIdx(hitIdx >= 0 ? hitIdx : null);
      return;
    }

    setSelectedPdfImageIdx(null);

    if (subTool === 'pen') {
      setInkPoints([[pt.x, pt.y]]);
      layerRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    if (subTool === 'eraser') {
      setEraserPoints([[pt.x, pt.y]]);
      layerRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    if (subTool === 'delete-image') {
      return;
    }

    if (subTool === 'symbol-check' || subTool === 'symbol-cross' || subTool === 'symbol-dot') {
      if (hadSelection) return;
      const symbolType =
        subTool === 'symbol-check' ? 'check' : subTool === 'symbol-cross' ? 'cross' : 'dot';
      const symId = `sym-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      commitOverlaysChange(`Place ${symbolType}`, [
        ...overlays,
        {
          id: symId,
          pageIndex,
          kind: 'symbol',
          symbolType,
          x: Math.max(0, pt.x - 12),
          y: Math.max(0, pt.y - 12),
          width: 24,
          height: 24,
          rotation: 0,
          color: color === '#FFCC00' ? '#1D1D1F' : color,
          opacity: 1,
          aspectLocked: true,
        },
      ]);
      setSelectedOverlayIds([symId]);
      return;
    }

    if (subTool === 'add-text' || subTool === 'stamp' || subTool === 'note') {
      if (subTool === 'note' && pdfBytes) {
        const text = window.prompt('Sticky note comment:', 'Review this section');
        if (!text) return;
        void mupdfClient
          .createAnnotation({
            bytes: pdfBytes,
            pageIndex,
            annotType: 'Text',
            rect: [pt.x, pt.y, pt.x + 22, pt.y + 22],
            color: hexToTuple(color),
            contents: text,
          })
          .then((next) => applyDocumentEdit('Add sticky note', next));
        return;
      }

      if (subTool === 'stamp') {
        commitOverlaysChange('Add stamp', [
          ...overlays,
          {
            id: `ov-${Date.now()}`,
            pageIndex,
            kind: 'stamp',
            x: pt.x,
            y: pt.y,
            width: 130,
            height: 38,
            color: color === '#FFCC00' ? '#FF3B30' : color,
            opacity: 0.9,
            text: stampLabel,
          },
        ]);
        return;
      }

      commitOverlaysChange('Add text box', [
        ...overlays,
        {
          id: `ov-${Date.now()}`,
          pageIndex,
          kind: 'text',
          x: pt.x,
          y: pt.y,
          width: 180,
          height: 36,
          text: 'Double-click to edit',
          fontFamily: 'Liberation Sans',
          fontSize: 13,
          color: '#1D1D1F',
          opacity: 1,
        },
      ]);
      return;
    }

    setDragBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
    layerRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (moving) {
      const pt = getPt(e);
      const dx = pt.x - moving.startX;
      const dy = pt.y - moving.startY;
      const next = overlays.map((o) => {
        if (o.id !== moving.id) return o;
        if (moving.mode === 'move') {
          let nx = moving.orig.x + dx;
          let ny = moving.orig.y + dy;
          const guides: { x?: number; y?: number } = {};
          const centerX = widthPt / 2;
          const centerY = heightPt / 2;
          if (Math.abs(nx + o.width / 2 - centerX) < 6) {
            nx = centerX - o.width / 2;
            guides.x = centerX;
          }
          if (Math.abs(ny + o.height / 2 - centerY) < 6) {
            ny = centerY - o.height / 2;
            guides.y = centerY;
          }
          setSnapGuide(guides);
          if (
            moving.orig.x1 !== undefined &&
            moving.orig.y1 !== undefined &&
            moving.orig.x2 !== undefined &&
            moving.orig.y2 !== undefined
          ) {
            const shiftX = nx - moving.orig.x;
            const shiftY = ny - moving.orig.y;
            return {
              ...o,
              x: nx,
              y: ny,
              x1: moving.orig.x1 + shiftX,
              y1: moving.orig.y1 + shiftY,
              x2: moving.orig.x2 + shiftX,
              y2: moving.orig.y2 + shiftY,
            };
          }
          return { ...o, x: nx, y: ny };
        } else if (moving.handle === 'p1' || moving.handle === 'p2') {
          const origX1 = moving.orig.x1 ?? moving.orig.x;
          const origY1 = moving.orig.y1 ?? moving.orig.y;
          const origX2 = moving.orig.x2 ?? moving.orig.x + moving.orig.width;
          const origY2 = moving.orig.y2 ?? moving.orig.y + moving.orig.height;
          const nx1 = moving.handle === 'p1' ? pt.x : origX1;
          const ny1 = moving.handle === 'p1' ? pt.y : origY1;
          const nx2 = moving.handle === 'p2' ? pt.x : origX2;
          const ny2 = moving.handle === 'p2' ? pt.y : origY2;
          return {
            ...o,
            x1: nx1,
            y1: ny1,
            x2: nx2,
            y2: ny2,
            x: Math.min(nx1, nx2),
            y: Math.min(ny1, ny2),
            width: Math.max(8, Math.abs(nx2 - nx1)),
            height: Math.max(8, Math.abs(ny2 - ny1)),
          };
        } else {
          const handle = moving.handle ?? 'se';
          let nx = moving.orig.x;
          let ny = moving.orig.y;
          let nw = moving.orig.width;
          let nh = moving.orig.height;
          const minSize = o.kind === 'symbol' ? 12 : 16;

          if (handle.includes('e')) {
            nw = Math.max(minSize, moving.orig.width + dx);
          } else if (handle.includes('w')) {
            nw = Math.max(minSize, moving.orig.width - dx);
            nx = moving.orig.x + (moving.orig.width - nw);
          }

          if (handle.includes('s')) {
            nh = Math.max(minSize, moving.orig.height + dy);
          } else if (handle.includes('n')) {
            nh = Math.max(minSize, moving.orig.height - dy);
            ny = moving.orig.y + (moving.orig.height - nh);
          }

          if (o.aspectLocked) {
            const ratio = moving.orig.height / Math.max(1, moving.orig.width);
            if (handle === 'n' || handle === 's') {
              nw = Math.max(minSize, nh / ratio);
            } else {
              nh = Math.max(minSize, nw * ratio);
              if (handle.includes('n')) {
                ny = moving.orig.y + (moving.orig.height - nh);
              }
            }
          }
          return { ...o, x: nx, y: ny, width: nw, height: nh };
        }
      });
      useAppStore.setState({ overlays: next });
      return;
    }

    if (subTool === 'eraser' && layerRef.current) {
      const rect = layerRef.current.getBoundingClientRect();
      setEraserCursor({ xPx: e.clientX - rect.left, yPx: e.clientY - rect.top });
    }

    if (eraserPoints.length > 0) {
      const pt = getPt(e);
      setEraserPoints((prev) => [...prev, [pt.x, pt.y]]);
      return;
    }

    if (inkPoints.length > 0) {
      const pt = getPt(e);
      setInkPoints((prev) => [...prev, [pt.x, pt.y]]);
      return;
    }

    if (dragBox) {
      const pt = getPt(e);
      setDragBox({ ...dragBox, x1: pt.x, y1: pt.y });
    }
  };

  const handlePointerUp = async () => {
    if (moving) {
      setSnapGuide({});
      commitOverlaysChange(moving.mode === 'move' ? 'Move annotation' : 'Resize annotation', overlays);
      setMoving(null);
      return;
    }

    if (eraserPoints.length > 0 && pdfBytes) {
      const pts = eraserPoints;
      setEraserPoints([]);
      const radiusPt = Math.max(2, (eraserSize / 2) / Math.max(0.1, scale));
      const { bytes, removedCount } = await mupdfClient.eraseMarkups(
        pdfBytes,
        pageIndex,
        pts,
        radiusPt,
        ['Highlight', 'Underline', 'StrikeOut', 'Squiggly']
      );
      if (removedCount > 0) {
        await applyDocumentEdit(`Erase ${removedCount} markup${removedCount > 1 ? 's' : ''}`, bytes);
        showToast(`Erased ${removedCount} markup${removedCount > 1 ? 's' : ''}`);
      }
      return;
    }
    setEraserPoints([]);

    if (inkPoints.length > 1 && pdfBytes) {
      const pts = inkPoints;
      setInkPoints([]);
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const next = await mupdfClient.createAnnotation({
        bytes: pdfBytes,
        pageIndex,
        annotType: 'Ink',
        rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        color: hexToTuple(color),
        opacity,
        borderWidth: strokeWidth,
        strokes: [pts],
      });
      await applyDocumentEdit('Freehand ink', next);
      return;
    }
    setInkPoints([]);

    if (!dragBox || !pdfBytes) {
      setDragBox(null);
      return;
    }

    const x0 = Math.min(dragBox.x0, dragBox.x1);
    const y0 = Math.min(dragBox.y0, dragBox.y1);
    const x1 = Math.max(dragBox.x0, dragBox.x1);
    const y1 = Math.max(dragBox.y0, dragBox.y1);
    const startPt: [number, number] = [dragBox.x0, dragBox.y0];
    const endPt: [number, number] = [dragBox.x1, dragBox.y1];
    setDragBox(null);

    if (x1 - x0 < 6 && y1 - y0 < 6) {
      const clickX = (dragBox?.x0 ?? startPt[0]);
      const clickY = (dragBox?.y0 ?? startPt[1]);
      const hitIdx = imageRects.findIndex(
        ([rx0, ry0, rx1, ry1]) => clickX >= rx0 && clickX <= rx1 && clickY >= ry0 && clickY <= ry1
      );
      if (hitIdx >= 0) {
        setSelectedPdfImageIdx(hitIdx);
      }
      return;
    }

    if (subTool === 'redact') {
      const next = await mupdfClient.redactRects(pdfBytes, pageIndex, [[x0, y0, x1, y1]], true);
      await applyDocumentEdit('True redaction', next);
      showToast('Redaction applied permanently');
      return;
    }

    if (subTool === 'whiteout') {
      commitOverlaysChange('Add whiteout', [
        ...overlays,
        {
          id: `wo-${Date.now()}`,
          pageIndex,
          kind: 'whiteout',
          x: x0,
          y: y0,
          width: x1 - x0,
          height: y1 - y0,
          opacity: 1,
        },
      ]);
      return;
    }

    if (subTool === 'callout') {
      commitOverlaysChange('Add callout', [
        ...overlays,
        {
          id: `co-${Date.now()}`,
          pageIndex,
          kind: 'callout',
          x: x0,
          y: y0,
          width: Math.max(120, x1 - x0),
          height: Math.max(48, y1 - y0),
          color,
          text: 'Callout note',
          fontSize: 12,
          opacity: 1,
        },
      ]);
      return;
    }

    if (subTool === 'link') {
      const rawUrl = window.prompt('Enter URL (e.g. https://example.com) or #page=2:', 'https://');
      if (!rawUrl) return;
      const safeUrl = sanitizeLinkUri(rawUrl);
      if (!safeUrl) {
        showToast('Enter a valid http(s), mailto, or #page= link');
        return;
      }
      const next = await mupdfClient.createAnnotation({
        bytes: pdfBytes,
        pageIndex,
        annotType: 'Link',
        rect: [x0, y0, x1, y1],
        color: [0, 0.48, 1],
        uri: safeUrl,
      });
      await applyDocumentEdit('Add link', next);
      showToast('Link annotation added');
      return;
    }

    if (subTool === 'rect' || subTool === 'ellipse' || subTool === 'line' || subTool === 'arrow') {
      const shapeId = `shp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const baseShape: OverlayObject =
        subTool === 'line' || subTool === 'arrow'
          ? {
              id: shapeId,
              pageIndex,
              kind: 'shape',
              shapeType: subTool,
              x: x0,
              y: y0,
              width: Math.max(8, x1 - x0),
              height: Math.max(8, y1 - y0),
              x1: startPt[0],
              y1: startPt[1],
              x2: endPt[0],
              y2: endPt[1],
              color,
              strokeWidth: Math.max(1.5, strokeWidth),
              opacity,
            }
          : {
              id: shapeId,
              pageIndex,
              kind: 'shape',
              shapeType: subTool,
              x: x0,
              y: y0,
              width: Math.max(12, x1 - x0),
              height: Math.max(12, y1 - y0),
              color,
              fillColor: 'transparent',
              strokeWidth: Math.max(1.5, strokeWidth),
              opacity,
            };
      commitOverlaysChange(`Add ${subTool}`, [...overlays, baseShape]);
      setSelectedOverlayIds([shapeId]);
      return;
    }

    const annotMap: Partial<Record<typeof subTool, 'Highlight' | 'Underline' | 'StrikeOut' | 'Squiggly'>> = {
      highlight: 'Highlight',
      underline: 'Underline',
      strikeout: 'StrikeOut',
      squiggly: 'Squiggly',
    };

    const annotType = annotMap[subTool];
    if (annotType) {
      const next = await mupdfClient.createAnnotation({
        bytes: pdfBytes,
        pageIndex,
        annotType,
        rect: [x0, y0, x1, y1],
        color: hexToTuple(color),
        opacity,
        borderWidth: strokeWidth,
      });
      await applyDocumentEdit(`Add ${annotType}`, next);
    }
  };

  if (activeTool !== 'annotate' && pageOverlays.length === 0) return null;

  return (
    <div
      ref={layerRef}
      className="absolute inset-0 z-20"
      style={{
        pointerEvents: activeTool === 'annotate' ? 'auto' : 'none',
        cursor:
          activeTool !== 'annotate'
            ? 'default'
            : subTool === 'eraser'
              ? eraserCursor
                ? 'none'
                : 'cell'
              : subTool === 'add-image'
                ? 'default'
                : 'crosshair',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => void handlePointerUp()}
      onPointerLeave={() => setEraserCursor(null)}
    >
      {/* Snap Guides */}
      {snapGuide.x !== undefined && (
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-[1px]"
          style={{ left: snapGuide.x * scale, backgroundColor: 'var(--accent)' }}
        />
      )}
      {snapGuide.y !== undefined && (
        <div
          className="pointer-events-none absolute left-0 right-0 h-[1px]"
          style={{ top: snapGuide.y * scale, backgroundColor: 'var(--accent)' }}
        />
      )}

      {/* Selected Existing Embedded PDF Image with Delete Popup */}
      {activeTool === 'annotate' &&
        selectedPdfImageIdx !== null &&
        imageRects[selectedPdfImageIdx] &&
        (() => {
          const rect = imageRects[selectedPdfImageIdx];
          const [x0, y0, x1, y1] = rect;
          const placeBelow = y0 * scale < 42;
          return (
            <div
              key={`selected-pdf-img-${selectedPdfImageIdx}`}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute z-25"
              style={{
                left: x0 * scale,
                top: y0 * scale,
                width: Math.max(8, (x1 - x0) * scale),
                height: Math.max(8, (y1 - y0) * scale),
                border: '1.5px dashed #1D8FE1',
                backgroundColor: 'rgba(29, 143, 225, 0.06)',
              }}
            >
              <div
                role="toolbar"
                aria-label="Embedded image actions"
                onPointerDown={(e) => e.stopPropagation()}
                className="absolute left-0 z-30 flex items-center overflow-hidden rounded-lg bg-white shadow-md"
                style={{
                  ...(placeBelow ? { top: 'calc(100% + 6px)' } : { bottom: 'calc(100% + 6px)' }),
                  border: '1px solid rgba(29, 143, 225, 0.78)',
                }}
              >
                <button
                  type="button"
                  aria-label="Delete PDF image"
                  title="Delete image from PDF"
                  onClick={() => {
                    if (!pdfBytes) return;
                    void mupdfClient.redactImageRect(pdfBytes, pageIndex, rect).then(async (next) => {
                      setSelectedPdfImageIdx(null);
                      await applyDocumentEdit('Delete existing image', next);
                      showToast('Image deleted from PDF');
                    });
                  }}
                  className="flex h-8 w-9 items-center justify-center text-[#1D8FE1] transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </div>
          );
        })()}

      {/* Drag Preview */}
      {dragBox && (subTool === 'line' || subTool === 'arrow') && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <line
            x1={dragBox.x0 * scale}
            y1={dragBox.y0 * scale}
            x2={dragBox.x1 * scale}
            y2={dragBox.y1 * scale}
            stroke={color}
            strokeWidth={Math.max(1.5, strokeWidth) * scale}
            strokeOpacity={opacity}
            strokeLinecap="round"
          />
          {subTool === 'arrow' && (() => {
            const x1p = dragBox.x0 * scale;
            const y1p = dragBox.y0 * scale;
            const x2p = dragBox.x1 * scale;
            const y2p = dragBox.y1 * scale;
            const ang = Math.atan2(y2p - y1p, x2p - x1p);
            const hl = Math.max(8, strokeWidth * 3.4 * scale);
            return (
              <polyline
                fill="none"
                stroke={color}
                strokeWidth={Math.max(1.5, strokeWidth) * scale}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={`${x2p - hl * Math.cos(ang - Math.PI / 6)},${y2p - hl * Math.sin(ang - Math.PI / 6)} ${x2p},${y2p} ${x2p - hl * Math.cos(ang + Math.PI / 6)},${y2p - hl * Math.sin(ang + Math.PI / 6)}`}
              />
            );
          })()}
        </svg>
      )}
      {dragBox && subTool !== 'line' && subTool !== 'arrow' && (() => {
        const [dr, dg, db] = hexToTuple(color);
        const isClosedShapePreview = subTool === 'rect' || subTool === 'ellipse';
        const previewBg =
          subTool === 'redact'
            ? 'rgba(0,0,0,0.85)'
            : subTool === 'whiteout'
              ? 'rgba(255,255,255,0.92)'
              : isClosedShapePreview
                ? 'transparent'
                : `rgba(${Math.round(dr * 255)}, ${Math.round(dg * 255)}, ${Math.round(db * 255)}, ${opacity})`;
        return (
          <div
            className="pointer-events-none absolute"
            style={{
              left: Math.min(dragBox.x0, dragBox.x1) * scale,
              top: Math.min(dragBox.y0, dragBox.y1) * scale,
              width: Math.abs(dragBox.x1 - dragBox.x0) * scale,
              height: Math.abs(dragBox.y1 - dragBox.y0) * scale,
              backgroundColor: previewBg,
              border: `${isClosedShapePreview ? Math.max(1.5, strokeWidth) : 1.5}px solid ${subTool === 'redact' ? '#000' : color}`,
              borderRadius: subTool === 'ellipse' ? '50%' : subTool === 'highlight' ? 4 : 2,
            }}
          />
        );
      })()}

      {/* Live Ink Stroke */}
      {inkPoints.length > 1 && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <polyline
            fill="none"
            stroke={color}
            strokeOpacity={opacity}
            strokeWidth={strokeWidth * scale}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={inkPoints.map((p) => `${p[0] * scale},${p[1] * scale}`).join(' ')}
          />
        </svg>
      )}

      {/* Live Eraser Trail */}
      {eraserPoints.length > 1 && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <polyline
            fill="none"
            stroke="rgba(255, 59, 48, 0.25)"
            strokeWidth={eraserSize}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={eraserPoints.map((p) => `${p[0] * scale},${p[1] * scale}`).join(' ')}
          />
        </svg>
      )}

      {/* Custom Eraser Cursor */}
      {activeTool === 'annotate' && subTool === 'eraser' && eraserCursor && (
        <div
          data-testid="eraser-cursor"
          aria-hidden="true"
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center"
          style={{
            left: eraserCursor.xPx,
            top: eraserCursor.yPx,
            width: eraserSize,
            height: eraserSize,
            backgroundColor: 'rgba(255, 255, 255, 0.55)',
            border: '1.5px solid #FF3B30',
            boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.28)',
            zIndex: 35,
          }}
        >
          <span
            className="block rounded-sm"
            style={{
              width: Math.max(4, Math.round(eraserSize * 0.28)),
              height: Math.max(4, Math.round(eraserSize * 0.28)),
              backgroundColor: 'rgba(255, 59, 48, 0.45)',
              transform: 'rotate(-20deg)',
            }}
          />
        </div>
      )}

      {/* Overlay Objects */}
      {pageOverlays.map((ov) => {
        const selected = selectedOverlayIds.includes(ov.id);
        const isImageOverlay = ov.kind === 'image' || ov.kind === 'signature';
        const isLineShape =
          ov.kind === 'shape' && (ov.shapeType === 'line' || ov.shapeType === 'arrow');
        const isClosedShape =
          ov.kind === 'shape' && (ov.shapeType === 'rect' || ov.shapeType === 'ellipse');
        const isSymbol = ov.kind === 'symbol';
        const hasFloatingBar = isImageOverlay || ov.kind === 'shape' || isSymbol;

        const boxW = ov.width * scale;
        const boxH = ov.height * scale;
        const rot = (((ov.rotation ?? 0) % 360) + 360) % 360;
        const placePopupBelow = ov.y * scale < 46;

        const startMoveOverlay = (e: React.PointerEvent) => {
          e.stopPropagation();
          if (subTool === 'eraser') return;
          setSelectedPdfImageIdx(null);
          setSelectedOverlayIds(e.shiftKey ? [...selectedOverlayIds, ov.id] : [ov.id]);
          const pt = getPt(e);
          setMoving({ id: ov.id, mode: 'move', startX: pt.x, startY: pt.y, orig: ov });
        };

        const handleRotateOverlay = () => {
          const cx = ov.x + ov.width / 2;
          const cy = ov.y + ov.height / 2;
          const nextW = ov.height;
          const nextH = ov.width;
          const nextX = Math.max(0, Math.min(widthPt - nextW, cx - nextW / 2));
          const nextY = Math.max(0, Math.min(heightPt - nextH, cy - nextH / 2));
          const nextRot = (rot + 90) % 360;
          commitOverlaysChange(
            `Rotate ${ov.kind}`,
            overlays.map((item) =>
              item.id === ov.id
                ? { ...item, x: nextX, y: nextY, width: nextW, height: nextH, rotation: nextRot }
                : item
            )
          );
        };

        const handleDuplicateOverlay = () => {
          const copyId = `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const dx = Math.min(18, Math.max(0, widthPt - (ov.x + ov.width) - 8));
          const dy = Math.min(18, Math.max(0, heightPt - (ov.y + ov.height) - 8));
          const copy: OverlayObject = {
            ...ov,
            id: copyId,
            x: ov.x + dx,
            y: ov.y + dy,
            ...(ov.x1 !== undefined && ov.y1 !== undefined && ov.x2 !== undefined && ov.y2 !== undefined
              ? { x1: ov.x1 + dx, y1: ov.y1 + dy, x2: ov.x2 + dx, y2: ov.y2 + dy }
              : {}),
          };
          commitOverlaysChange(`Duplicate ${ov.kind}`, [...overlays, copy]);
          setSelectedOverlayIds([copyId]);
        };

        const handleDeleteOverlay = () => {
          commitOverlaysChange(
            `Delete ${ov.kind}`,
            overlays.filter((item) => item.id !== ov.id)
          );
          setSelectedOverlayIds(selectedOverlayIds.filter((id) => id !== ov.id));
        };

        const handleUpdateOverlay = (patch: Partial<OverlayObject>, label: string) => {
          commitOverlaysChange(
            label,
            overlays.map((item) => (item.id === ov.id ? { ...item, ...patch } : item))
          );
        };

        if (isLineShape) {
          const x1Pt = ov.x1 ?? ov.x;
          const y1Pt = ov.y1 ?? ov.y;
          const x2Pt = ov.x2 ?? ov.x + ov.width;
          const y2Pt = ov.y2 ?? ov.y + ov.height;
          const minXPt = Math.min(x1Pt, x2Pt);
          const minYPt = Math.min(y1Pt, y2Pt);
          const padPt = 12;
          const wrapW = (Math.abs(x2Pt - x1Pt) + padPt * 2) * scale;
          const wrapH = (Math.abs(y2Pt - y1Pt) + padPt * 2) * scale;
          const lx1 = (x1Pt - minXPt + padPt) * scale;
          const ly1 = (y1Pt - minYPt + padPt) * scale;
          const lx2 = (x2Pt - minXPt + padPt) * scale;
          const ly2 = (y2Pt - minYPt + padPt) * scale;
          const swPx = Math.max(1.5, (ov.strokeWidth ?? 2.5) * scale);
          const ang = Math.atan2(ly2 - ly1, lx2 - lx1);
          const headLen = Math.max(8, (ov.strokeWidth ?? 2.5) * 3.4 * scale);

          return (
            <div
              key={ov.id}
              data-overlay-id={ov.id}
              style={{
                position: 'absolute',
                left: (minXPt - padPt) * scale,
                top: (minYPt - padPt) * scale,
                width: wrapW,
                height: wrapH,
                pointerEvents: 'none',
              }}
            >
              <svg
                width={wrapW}
                height={wrapH}
                className="overflow-visible"
                style={{ opacity: ov.opacity ?? 1 }}
              >
                <line
                  x1={lx1}
                  y1={ly1}
                  x2={lx2}
                  y2={ly2}
                  stroke={ov.color || '#FF3B30'}
                  strokeWidth={swPx}
                  strokeLinecap="round"
                />
                {ov.shapeType === 'arrow' && (
                  <polyline
                    fill="none"
                    stroke={ov.color || '#FF3B30'}
                    strokeWidth={swPx}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={`${lx2 - headLen * Math.cos(ang - Math.PI / 6)},${ly2 - headLen * Math.sin(ang - Math.PI / 6)} ${lx2},${ly2} ${lx2 - headLen * Math.cos(ang + Math.PI / 6)},${ly2 - headLen * Math.sin(ang + Math.PI / 6)}`}
                  />
                )}
                <line
                  x1={lx1}
                  y1={ly1}
                  x2={lx2}
                  y2={ly2}
                  stroke="transparent"
                  strokeWidth={Math.max(14, swPx + 10)}
                  style={{
                    pointerEvents: activeTool === 'annotate' && subTool !== 'eraser' ? 'stroke' : 'none',
                    cursor: 'move',
                  }}
                  onPointerDown={startMoveOverlay}
                />
              </svg>

              {selected && activeTool === 'annotate' && subTool !== 'eraser' && (
                <>
                  <div
                    role="button"
                    aria-label="Stretch start endpoint"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = getPt(e);
                      setMoving({ id: ov.id, mode: 'resize', handle: 'p1', startX: pt.x, startY: pt.y, orig: ov });
                    }}
                    className="pointer-events-auto absolute h-2.5 w-2.5 bg-white cursor-crosshair"
                    style={{
                      left: lx1 - 5,
                      top: ly1 - 5,
                      border: '1.5px solid #1D8FE1',
                    }}
                  />
                  <div
                    role="button"
                    aria-label="Stretch end endpoint"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = getPt(e);
                      setMoving({ id: ov.id, mode: 'resize', handle: 'p2', startX: pt.x, startY: pt.y, orig: ov });
                    }}
                    className="pointer-events-auto absolute h-2.5 w-2.5 bg-white cursor-crosshair"
                    style={{
                      left: lx2 - 5,
                      top: ly2 - 5,
                      border: '1.5px solid #1D8FE1',
                    }}
                  />
                  <OverlayFloatingToolbar
                    overlay={ov}
                    alignLeft={Math.min(lx1, lx2)}
                    placeBelow={minYPt * scale < 46}
                    onUpdate={handleUpdateOverlay}
                    onDuplicate={handleDuplicateOverlay}
                    onDelete={handleDeleteOverlay}
                  />
                </>
              )}
            </div>
          );
        }

        const shapeHandles =
          ov.shapeType === 'ellipse'
            ? CARDINAL_HANDLES
            : isSymbol
              ? CORNER_HANDLES
              : RESIZE_HANDLES;

        return (
          <div
            key={ov.id}
            data-overlay-id={ov.id}
            onPointerDown={startMoveOverlay}
            style={{
              position: 'absolute',
              left: ov.x * scale,
              top: ov.y * scale,
              width: boxW,
              height: boxH,
              outline: hasFloatingBar
                ? 'none'
                : selected
                  ? '1.5px solid var(--accent)'
                  : '1px dashed transparent',
              pointerEvents: activeTool === 'annotate' && subTool !== 'eraser' ? 'auto' : 'none',
              cursor: 'move',
              border: hasFloatingBar
                ? selected && !isClosedShape
                  ? '1.5px dashed #1D8FE1'
                  : selected && ov.shapeType === 'rect'
                    ? '1px dashed rgba(29, 143, 225, 0.55)'
                    : 'none'
                : undefined,
            }}
          >
            <div
              className="relative flex h-full w-full"
              style={{
                opacity: ov.opacity ?? 1,
                backgroundColor:
                  ov.kind === 'whiteout'
                    ? '#FFFFFF'
                    : ov.kind === 'callout'
                      ? '#FFFCEB'
                      : 'transparent',
                border: !hasFloatingBar
                  ? ov.kind === 'stamp'
                    ? `2px solid ${ov.color || '#FF3B30'}`
                    : ov.kind === 'callout'
                      ? `1.5px solid ${ov.color || '#007AFF'}`
                      : undefined
                  : undefined,
                borderRadius: hasFloatingBar ? 0 : ov.kind === 'callout' ? 8 : 2,
                alignItems: ov.kind === 'stamp' || isSymbol ? 'center' : 'flex-start',
                justifyContent: ov.kind === 'stamp' || isSymbol ? 'center' : 'flex-start',
                padding: hasFloatingBar ? 0 : ov.kind === 'callout' ? 6 : 2,
              }}
            >
              {(ov.kind === 'text' || ov.kind === 'callout') && (
                <div
                  contentEditable
                  suppressContentEditableWarning
                  onPointerDown={(e) => e.stopPropagation()}
                  onPaste={(e) => {
                    e.preventDefault();
                    const plain = e.clipboardData.getData('text/plain');
                    if (!plain) return;
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0) {
                      const range = sel.getRangeAt(0);
                      range.deleteContents();
                      const node = document.createTextNode(plain);
                      range.insertNode(node);
                      range.setStartAfter(node);
                      range.collapse(true);
                      sel.removeAllRanges();
                      sel.addRange(range);
                    }
                  }}
                  onBlur={(e) => {
                    const text = e.currentTarget.innerText;
                    commitOverlaysChange(
                      'Edit overlay text',
                      overlays.map((x) => (x.id === ov.id ? { ...x, text } : x))
                    );
                  }}
                  style={{
                    width: '100%',
                    fontSize: (ov.fontSize ?? 13) * scale,
                    fontFamily: `"${sanitizeCssFontFamily(ov.fontFamily || 'Liberation Sans')}", sans-serif`,
                    color: ov.color || '#1D1D1F',
                    outline: 'none',
                  }}
                >
                  {ov.text}
                </div>
              )}

              {ov.kind === 'stamp' && (
                <span
                  style={{
                    color: ov.color || '#FF3B30',
                    fontWeight: 700,
                    fontSize: Math.max(10, ov.height * 0.45 * scale),
                    letterSpacing: '0.06em',
                  }}
                >
                  {ov.text}
                </span>
              )}

              {isClosedShape && (() => {
                const swPx = Math.max(1.5, (ov.strokeWidth ?? 2.5) * scale);
                const fill = ov.fillColor && ov.fillColor !== 'transparent' ? ov.fillColor : 'none';
                return (
                  <svg width={boxW} height={boxH} className="pointer-events-none block overflow-visible">
                    {ov.shapeType === 'rect' ? (
                      <rect
                        x={swPx / 2}
                        y={swPx / 2}
                        width={Math.max(1, boxW - swPx)}
                        height={Math.max(1, boxH - swPx)}
                        stroke={ov.color || '#FF3B30'}
                        strokeWidth={swPx}
                        fill={fill}
                      />
                    ) : (
                      <ellipse
                        cx={boxW / 2}
                        cy={boxH / 2}
                        rx={Math.max(1, boxW / 2 - swPx / 2)}
                        ry={Math.max(1, boxH / 2 - swPx / 2)}
                        stroke={ov.color || '#FF3B30'}
                        strokeWidth={swPx}
                        fill={fill}
                      />
                    )}
                  </svg>
                );
              })()}

              {isSymbol && (
                <svg
                  width={boxW}
                  height={boxH}
                  viewBox="0 0 24 24"
                  className="pointer-events-none select-none"
                  style={{
                    transform: rot ? `rotate(${rot}deg)` : undefined,
                    transformOrigin: 'center center',
                  }}
                >
                  {ov.symbolType === 'dot' ? (
                    <circle cx="12" cy="12" r="7.5" fill={ov.color || '#1D1D1F'} />
                  ) : ov.symbolType === 'cross' ? (
                    <g stroke={ov.color || '#1D1D1F'} strokeWidth="3.2" strokeLinecap="round">
                      <line x1="5.5" y1="5.5" x2="18.5" y2="18.5" />
                      <line x1="18.5" y1="5.5" x2="5.5" y2="18.5" />
                    </g>
                  ) : (
                    <polyline
                      fill="none"
                      stroke={ov.color || '#1D1D1F'}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points="4.5,12.5 9.5,17.5 19.5,6.5"
                    />
                  )}
                </svg>
              )}

              {isImageOverlay && ov.dataUrl && (
                rot === 90 || rot === 270 ? (
                  <img
                    src={ov.dataUrl}
                    alt={ov.kind}
                    className="pointer-events-none select-none object-contain"
                    style={{
                      position: 'absolute',
                      left: (boxW - boxH) / 2,
                      top: (boxH - boxW) / 2,
                      width: boxH,
                      height: boxW,
                      transform: `rotate(${rot}deg)`,
                      transformOrigin: 'center center',
                    }}
                  />
                ) : (
                  <img
                    src={ov.dataUrl}
                    alt={ov.kind}
                    className="h-full w-full object-contain pointer-events-none select-none"
                    style={{
                      transform: rot === 180 ? 'rotate(180deg)' : undefined,
                      transformOrigin: 'center center',
                    }}
                  />
                )
              )}
            </div>

            {selected && hasFloatingBar && (
              <OverlayFloatingToolbar
                overlay={ov}
                placeBelow={placePopupBelow}
                onUpdate={handleUpdateOverlay}
                onRotate={isImageOverlay || isSymbol ? handleRotateOverlay : undefined}
                onDuplicate={handleDuplicateOverlay}
                onDelete={handleDeleteOverlay}
              />
            )}

            {selected && hasFloatingBar && shapeHandles.map((h) => (
              <div
                key={h.handle}
                role="button"
                aria-label={`Resize ${h.handle}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const pt = getPt(e);
                  setMoving({ id: ov.id, mode: 'resize', handle: h.handle, startX: pt.x, startY: pt.y, orig: ov });
                }}
                className="absolute h-2.5 w-2.5 bg-white"
                style={{
                  ...h.style,
                  cursor: h.cursor,
                  border: '1.5px solid #1D8FE1',
                }}
              />
            ))}

            {selected && !hasFloatingBar && (
              <div
                role="button"
                aria-label="Resize overlay"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const pt = getPt(e);
                  setMoving({ id: ov.id, mode: 'resize', handle: 'se', startX: pt.x, startY: pt.y, orig: ov });
                }}
                className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 rounded-full bg-white cursor-nwse-resize"
                style={{ border: '2px solid var(--accent)' }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
