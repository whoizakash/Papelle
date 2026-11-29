import React, { useEffect, useRef, useState } from 'react';
import { hexToTuple } from '../../engine/annotEngine';
import { mupdfClient } from '../../engine/mupdfClient';
import { useAppStore } from '../../store/useAppStore';
import type { OverlayObject } from '../../types/folio';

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
  const [moving, setMoving] = useState<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: OverlayObject;
  } | null>(null);

  const pageOverlays = overlays.filter((o) => o.pageIndex === pageIndex);

  useEffect(() => {
    let cancelled = false;
    if (activeTool !== 'annotate' || subTool !== 'delete-image' || !pdfBytes) {
      setImageRects([]);
      return;
    }
    void mupdfClient.getPageImageRects(pdfBytes, pageIndex).then((rects) => {
      if (!cancelled) setImageRects(rects);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTool, subTool, pdfBytes, pageIndex]);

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
    setSelectedOverlayIds([]);
    const pt = getPt(e);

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
      const symChar = subTool === 'symbol-check' ? '✓' : subTool === 'symbol-cross' ? '✗' : '●';
      commitOverlaysChange(`Place ${symChar}`, [
        ...overlays,
        {
          id: `sym-${Date.now()}`,
          pageIndex,
          kind: 'text',
          x: Math.max(0, pt.x - 9),
          y: Math.max(0, pt.y - 9),
          width: 18,
          height: 18,
          text: symChar,
          fontFamily: 'Liberation Sans',
          fontSize: 15,
          color: color === '#FFCC00' ? '#1D1D1F' : color,
          opacity: 1,
        },
      ]);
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
          return { ...o, x: nx, y: ny };
        } else {
          const nw = Math.max(24, moving.orig.width + dx);
          const nh = o.aspectLocked
            ? Math.max(20, nw * (moving.orig.height / Math.max(1, moving.orig.width)))
            : Math.max(20, moving.orig.height + dy);
          return { ...o, width: nw, height: nh };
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

    if (x1 - x0 < 6 && y1 - y0 < 6) return;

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
      const url = window.prompt('Enter URL (e.g. https://example.com) or #page=2:', 'https://');
      if (!url) return;
      const next = await mupdfClient.createAnnotation({
        bytes: pdfBytes,
        pageIndex,
        annotType: 'Link',
        rect: [x0, y0, x1, y1],
        color: [0, 0.48, 1],
        uri: url,
      });
      await applyDocumentEdit('Add link', next);
      showToast('Link annotation added');
      return;
    }

    const annotMap: Partial<Record<typeof subTool, 'Highlight' | 'Underline' | 'StrikeOut' | 'Squiggly' | 'Square' | 'Circle' | 'Line'>> = {
      highlight: 'Highlight',
      underline: 'Underline',
      strikeout: 'StrikeOut',
      squiggly: 'Squiggly',
      rect: 'Square',
      ellipse: 'Circle',
      line: 'Line',
      arrow: 'Line',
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
        linePoints: annotType === 'Line' ? [startPt, endPt] : undefined,
        arrowEnd: subTool === 'arrow',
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

      {/* Existing PDF Images Highlighted for Deletion */}
      {activeTool === 'annotate' &&
        subTool === 'delete-image' &&
        imageRects.map((rect, idx) => {
          const [x0, y0, x1, y1] = rect;
          return (
            <button
              key={`pdf-img-${idx}`}
              type="button"
              aria-label={`Delete image ${idx + 1}`}
              title="Click to permanently delete this image from the PDF"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                if (!pdfBytes) return;
                void mupdfClient.redactImageRect(pdfBytes, pageIndex, rect).then(async (next) => {
                  await applyDocumentEdit('Delete existing image', next);
                  showToast('Image deleted from PDF');
                });
              }}
              className="group absolute cursor-pointer transition-colors hover:bg-red-500/20"
              style={{
                left: x0 * scale,
                top: y0 * scale,
                width: Math.max(8, (x1 - x0) * scale),
                height: Math.max(8, (y1 - y0) * scale),
                border: '1.5px dashed #FF3B30',
                backgroundColor: 'rgba(255, 59, 48, 0.08)',
              }}
            >
              <span className="pointer-events-none rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white opacity-0 shadow group-hover:opacity-100">
                Delete Image
              </span>
            </button>
          );
        })}

      {/* Drag Preview */}
      {dragBox && (() => {
        const [dr, dg, db] = hexToTuple(color);
        const previewBg =
          subTool === 'redact'
            ? 'rgba(0,0,0,0.85)'
            : subTool === 'whiteout'
              ? 'rgba(255,255,255,0.92)'
              : `rgba(${Math.round(dr * 255)}, ${Math.round(dg * 255)}, ${Math.round(db * 255)}, ${opacity})`;
        return (
          <div
            className="pointer-events-none absolute rounded-sm"
            style={{
              left: Math.min(dragBox.x0, dragBox.x1) * scale,
              top: Math.min(dragBox.y0, dragBox.y1) * scale,
              width: Math.abs(dragBox.x1 - dragBox.x0) * scale,
              height: Math.abs(dragBox.y1 - dragBox.y0) * scale,
              backgroundColor: previewBg,
              border: `1.5px solid ${subTool === 'redact' ? '#000' : color}`,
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
        return (
          <div
            key={ov.id}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (subTool === 'eraser') return;
              setSelectedOverlayIds(e.shiftKey ? [...selectedOverlayIds, ov.id] : [ov.id]);
              const pt = getPt(e);
              setMoving({ id: ov.id, mode: 'move', startX: pt.x, startY: pt.y, orig: ov });
            }}
            style={{
              position: 'absolute',
              left: ov.x * scale,
              top: ov.y * scale,
              width: ov.width * scale,
              height: ov.height * scale,
              opacity: ov.opacity ?? 1,
              outline: selected ? '1.5px solid var(--accent)' : '1px dashed transparent',
              pointerEvents: activeTool === 'annotate' && subTool !== 'eraser' ? 'auto' : 'none',
              cursor: 'move',
              backgroundColor:
                ov.kind === 'whiteout'
                  ? '#FFFFFF'
                  : ov.kind === 'callout'
                    ? '#FFFCEB'
                    : 'transparent',
              border:
                ov.kind === 'stamp'
                  ? `2px solid ${ov.color || '#FF3B30'}`
                  : ov.kind === 'callout'
                    ? `1.5px solid ${ov.color || '#007AFF'}`
                    : undefined,
              borderRadius: ov.kind === 'callout' ? 8 : 2,
              display: 'flex',
              alignItems: ov.kind === 'stamp' ? 'center' : 'flex-start',
              justifyContent: ov.kind === 'stamp' ? 'center' : 'flex-start',
              padding: ov.kind === 'callout' ? 6 : 2,
            }}
          >
            {(ov.kind === 'text' || ov.kind === 'callout') && (
              <div
                contentEditable
                suppressContentEditableWarning
                onPointerDown={(e) => e.stopPropagation()}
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
                  fontFamily: `"${ov.fontFamily || 'Liberation Sans'}", sans-serif`,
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

            {(ov.kind === 'image' || ov.kind === 'signature') && ov.dataUrl && (
              <img
                src={ov.dataUrl}
                alt={ov.kind}
                className="h-full w-full object-contain pointer-events-none select-none"
              />
            )}

            {selected && (
              <div
                role="button"
                aria-label="Resize overlay"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const pt = getPt(e);
                  setMoving({ id: ov.id, mode: 'resize', startX: pt.x, startY: pt.y, orig: ov });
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
