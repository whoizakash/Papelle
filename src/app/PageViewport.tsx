import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { extractPageTextItems, renderPdfJsPage } from '../engine/pdfjsClient';
import { mupdfClient } from '../engine/mupdfClient';
import { useAppStore } from '../store/useAppStore';
import { IconButton } from '../components/AppleUI';
import { computeDeletedIndices, computeDuplicatedIndices } from '../features/pages/pageOps';
import { TextEditLayer } from '../features/edit-text/TextEditLayer';
import { AnnotationLayer } from '../features/annotate/AnnotationLayer';
import { FormLayer } from '../features/forms/FormLayer';
import type { PageMeta, RawTextItem } from '../types/folio';

interface PageCanvasProps {
  doc: PDFDocumentProxy;
  meta: PageMeta;
  totalPages: number;
  scale: number;
  registerPageEl: (index: number, el: HTMLDivElement | null) => void;
  onBecomeVisible: (index: number) => void;
  onRequestOcr?: (pageIndex: number) => void;
}

const PageCard: React.FC<PageCanvasProps> = ({
  doc,
  meta,
  totalPages,
  scale,
  registerPageEl,
  onBecomeVisible,
  onRequestOcr,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(false);
  const activeTool = useAppStore((s) => s.activeTool);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);
  const [selectItems, setSelectItems] = useState<RawTextItem[]>([]);

  const widthPx = Math.round(meta.widthPt * scale);
  const heightPx = Math.round(meta.heightPt * scale);

  useEffect(() => {
    const el = wrapperRef.current;
    registerPageEl(meta.index, el);
    if (!el) return;

    const renderObserver = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: '700px 0px' }
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onBecomeVisible(meta.index);
        }
      },
      { threshold: 0.45 }
    );

    renderObserver.observe(el);
    activeObserver.observe(el);

    return () => {
      renderObserver.disconnect();
      activeObserver.disconnect();
      registerPageEl(meta.index, null);
    };
  }, [meta.index, registerPageEl, onBecomeVisible]);

  useEffect(() => {
    if (!inView || !canvasRef.current) return;
    let cancelled = false;
    let cancelRender: (() => void) | null = null;

    void renderPdfJsPage(doc, meta.index, scale, canvasRef.current)
      .then((res) => {
        if (cancelled) res.cancel();
        else cancelRender = res.cancel;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (cancelRender) cancelRender();
    };
  }, [doc, meta.index, meta.rotation, meta.widthPt, meta.heightPt, scale, inView]);

  useEffect(() => {
    if (!inView || activeTool !== 'select') return;
    let cancelled = false;
    void extractPageTextItems(doc, meta.index).then((items) => {
      if (!cancelled) setSelectItems(items);
    });
    return () => {
      cancelled = true;
    };
  }, [doc, meta.index, inView, activeTool]);

  return (
    <div className="flex flex-col items-center gap-1.5">
      {/* Sejda-style subtle per-page quick controls bar */}
      <div className="no-print flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
        <span className="font-semibold tabular-nums px-1.5" style={{ color: 'var(--accent)' }}>
          {meta.index + 1}
        </span>
        <div
          className="inline-flex items-center gap-0.5 rounded-full px-1 py-0.5"
          style={{ backgroundColor: 'var(--bg-glass)', border: '0.5px solid var(--hairline)' }}
        >
          <IconButton
            icon="rotate-ccw"
            label={`Rotate page ${meta.index + 1} left`}
            size={13}
            className="!min-w-[26px] !min-h-[26px]"
            onClick={async () => {
              if (!pdfBytes) return;
              const next = await mupdfClient.rotatePages(pdfBytes, [meta.index], -90);
              await applyDocumentEdit(`Rotate page ${meta.index + 1}`, next);
            }}
          />
          <IconButton
            icon="rotate-cw"
            label={`Rotate page ${meta.index + 1} right`}
            size={13}
            className="!min-w-[26px] !min-h-[26px]"
            onClick={async () => {
              if (!pdfBytes) return;
              const next = await mupdfClient.rotatePages(pdfBytes, [meta.index], 90);
              await applyDocumentEdit(`Rotate page ${meta.index + 1}`, next);
            }}
          />
          <IconButton
            icon="duplicate"
            label={`Duplicate page ${meta.index + 1}`}
            size={13}
            className="!min-w-[26px] !min-h-[26px]"
            onClick={async () => {
              if (!pdfBytes) return;
              const order = computeDuplicatedIndices(totalPages, [meta.index]);
              const next = await mupdfClient.rearrangePages(pdfBytes, order);
              await applyDocumentEdit(`Duplicate page ${meta.index + 1}`, next);
            }}
          />
          {totalPages > 1 && (
            <IconButton
              icon="trash"
              label={`Delete page ${meta.index + 1}`}
              size={13}
              className="!min-w-[26px] !min-h-[26px]"
              style={{ color: 'var(--danger)' }}
              onClick={async () => {
                if (!pdfBytes) return;
                const remaining = computeDeletedIndices(totalPages, [meta.index]);
                const next = await mupdfClient.rearrangePages(pdfBytes, remaining);
                await applyDocumentEdit(`Delete page ${meta.index + 1}`, next);
              }}
            />
          )}
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!pdfBytes) return;
            const next = await mupdfClient.insertBlankPage(pdfBytes, meta.index, meta.widthPt, meta.heightPt);
            await applyDocumentEdit(`Insert page after ${meta.index + 1}`, next);
            showToast(`Inserted blank page after page ${meta.index + 1}`);
          }}
          className="rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-control)] cursor-pointer"
          style={{ border: '0.5px solid var(--hairline)', backgroundColor: 'var(--bg-glass)' }}
        >
          + Insert page here
        </button>
      </div>

      <div
        ref={wrapperRef}
        data-page-index={meta.index}
        className="relative mx-auto rounded-[6px] bg-white transition-shadow"
        style={{
          width: widthPx,
          height: heightPx,
          boxShadow: 'var(--shadow-page)',
        }}
      >
        {inView ? (
          <>
            <canvas ref={canvasRef} className="block rounded-[6px]" />
            {activeTool === 'select' && (
              <div className="papelle-text-layer">
                {selectItems.map((it) => {
                  const [a, b, , , e, f] = it.transform;
                  const fs = Math.hypot(a, b) || it.height || 12;
                  const top = (meta.heightPt - f - fs * 0.85) * scale;
                  const left = e * scale;
                  return (
                    <span
                      key={it.id}
                      style={{
                        left,
                        top,
                        fontSize: fs * scale,
                        fontFamily: `"${it.fontFamily || 'sans-serif'}", sans-serif`,
                      }}
                    >
                      {it.str}
                    </span>
                  );
                })}
              </div>
            )}
            <TextEditLayer
              doc={doc}
              pageIndex={meta.index}
              widthPt={meta.widthPt}
              heightPt={meta.heightPt}
              scale={scale}
              canvasRef={canvasRef}
              onRequestOcr={onRequestOcr}
            />
            <AnnotationLayer
              pageIndex={meta.index}
              widthPt={meta.widthPt}
              heightPt={meta.heightPt}
              scale={scale}
            />
            <FormLayer pageIndex={meta.index} scale={scale} />
          </>
        ) : (
          <div
            className="flex h-full w-full items-center justify-center rounded-[6px] text-[12px]"
            style={{ backgroundColor: '#FFFFFF', color: '#8E8E93' }}
          >
            Page {meta.index + 1}
          </div>
        )}
      </div>
    </div>
  );
};

interface PageViewportProps {
  viewportRef: React.RefObject<HTMLDivElement | null>;
  registerPageEl: (index: number, el: HTMLDivElement | null) => void;
  onRequestOcr?: (pageIndex: number) => void;
  onFitWidth?: () => void;
}

export const PageViewport: React.FC<PageViewportProps> = ({
  viewportRef,
  registerPageEl,
  onRequestOcr,
  onFitWidth,
}) => {
  const pdfDoc = useAppStore((s) => s.pdfDoc);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const scale = useAppStore((s) => s.scale);
  const setZoom = useAppStore((s) => s.setZoom);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const currentPage = useAppStore((s) => s.currentPage);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);

  const pinchStartDist = useRef<number | null>(null);
  const pinchStartScale = useRef<number>(1);
  const lastTapRef = useRef<number>(0);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; pageIndex: number } | null>(null);

  // Handle Ctrl/Cmd + mouse wheel & trackpad pinch inside the PDF viewport so only the PDF zooms (never the browser UI)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !pdfDoc) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();

      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 200 : e.deltaY;
      if (dy === 0) return;

      const s0 = useAppStore.getState().scale;
      const clampedDy = Math.max(-140, Math.min(140, dy));
      const factor = Math.exp(-clampedDy * 0.0014);
      const s1 = Math.max(0.25, Math.min(4, Math.round(s0 * factor * 1000) / 1000));
      if (s1 === s0) return;

      const rect = el.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;
      const contentX = el.scrollLeft + offsetX;
      const contentY = el.scrollTop + offsetY;
      const ratio = s1 / s0;

      setZoom(s1, 'custom');
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, contentX * ratio - offsetX);
        el.scrollTop = Math.max(0, contentY * ratio - offsetY);
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [viewportRef, pdfDoc, setZoom]);

  if (!pdfDoc) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist.current = Math.hypot(dx, dy);
      pinchStartScale.current = scale;
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        onFitWidth?.();
      }
      lastTapRef.current = now;
      const tx = e.touches[0].clientX;
      const ty = e.touches[0].clientY;
      longPressTimer.current = setTimeout(() => {
        setContextMenu({ x: tx, y: ty, pageIndex: currentPage });
      }, 550);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    if (e.touches.length === 2 && pinchStartDist.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDist.current;
      setZoom(pinchStartScale.current * ratio, 'custom');
    }
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    pinchStartDist.current = null;
  };

  return (
    <div
      ref={viewportRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={() => contextMenu && setContextMenu(null)}
      onContextMenu={(e) => {
        const card = (e.target as HTMLElement).closest('[data-page-index]');
        if (card) {
          e.preventDefault();
          const idx = Number(card.getAttribute('data-page-index') || 0);
          setContextMenu({ x: e.clientX, y: e.clientY, pageIndex: idx });
        }
      }}
      className="relative flex-1 overflow-auto px-3 py-4 sm:px-8 sm:py-8 pb-24 md:pb-12"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <div className="flex flex-col items-center gap-6 pb-20">
        {pagesMeta.map((meta) => (
          <PageCard
            key={`${meta.index}-${meta.rotation}-${meta.widthPt}-${meta.heightPt}`}
            doc={pdfDoc}
            meta={meta}
            totalPages={pagesMeta.length}
            scale={scale}
            registerPageEl={registerPageEl}
            onBecomeVisible={setCurrentPage}
            onRequestOcr={onRequestOcr}
          />
        ))}
      </div>

      {contextMenu && (
        <div
          role="menu"
          className="glass-popover fixed z-50 flex min-w-[170px] flex-col rounded-2xl p-1.5 text-[13px]"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 190),
            top: Math.min(contextMenu.y, window.innerHeight - 160),
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setContextMenu(null);
              onFitWidth?.();
            }}
            className="rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-control)] cursor-pointer"
          >
            Fit Width
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              const idx = contextMenu.pageIndex;
              setContextMenu(null);
              if (!pdfBytes) return;
              const next = await mupdfClient.rotatePages(pdfBytes, [idx], 90);
              await applyDocumentEdit(`Rotate page ${idx + 1}`, next);
            }}
            className="rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-control)] cursor-pointer"
          >
            Rotate Page 90°
          </button>
          {onRequestOcr && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const idx = contextMenu.pageIndex;
                setContextMenu(null);
                onRequestOcr(idx);
              }}
              className="rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-control)] cursor-pointer"
            >
              Run OCR on Page
            </button>
          )}
        </div>
      )}
    </div>
  );
};
