import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPdfJsPage } from '../../engine/pdfjsClient';
import { mupdfClient } from '../../engine/mupdfClient';
import { useAppStore } from '../../store/useAppStore';
import { IconButton } from '../../components/AppleUI';
import { computeDeletedIndices, computeDuplicatedIndices, computeReorderedIndices } from './pageOps';
import type { PageMeta } from '../../types/papelle';

interface SortableThumbProps {
  id: string;
  doc: PDFDocumentProxy;
  meta: PageMeta;
  isCurrent: boolean;
  isSelected: boolean;
  canDelete: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onRotate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const SortableThumbItem: React.FC<SortableThumbProps> = React.memo(({
  id,
  doc,
  meta,
  isCurrent,
  isSelected,
  canDelete,
  onSelect,
  onRotate,
  onDuplicate,
  onDelete,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: '250px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) {
      setRendered(false);
      return;
    }
    if (rendered || !canvasRef.current) return;
    let active = true;
    const thumbScale = 128 / Math.max(meta.widthPt, 1);
    void renderPdfJsPage(doc, meta.index, thumbScale, canvasRef.current, 1.5)
      .then(() => {
        if (active) setRendered(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [doc, meta.index, meta.widthPt, inView, rendered]);

  useEffect(() => {
    setRendered(false);
  }, [doc, meta.rotation, meta.widthPt, meta.heightPt]);

  const aspect = meta.heightPt / Math.max(meta.widthPt, 1);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.65 : 1,
      }}
      className="relative"
    >
      <div
        ref={containerRef}
        {...attributes}
        {...listeners}
        onClick={onSelect}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(e as unknown as React.MouseEvent);
          }
        }}
        aria-label={`Page ${meta.index + 1}`}
        aria-current={isCurrent ? 'page' : undefined}
        className="group relative flex w-full flex-col items-center gap-1.5 rounded-[4px] p-2 transition-colors duration-100 focus-ring cursor-grab active:cursor-grabbing"
        style={{
          backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
          border: isCurrent
            ? '2px solid var(--accent)'
            : isSelected
              ? '1px solid var(--accent)'
              : '1px solid var(--hairline)',
        }}
      >
        <div
          className="relative overflow-hidden rounded-[2px] bg-white"
          style={{
            width: 152,
            height: Math.round(152 * aspect),
            border: '1px solid var(--hairline)',
          }}
        >
          {inView && <canvas ref={canvasRef} className="block h-full w-full pointer-events-none" />}
          <div
            className="absolute top-1 right-1 flex items-center gap-0.5 rounded-[2px] px-1 py-0.5 opacity-0 transition-opacity group-hover:opacity-100 glass-popover"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <IconButton icon="rotate-cw" label="Rotate 90°" onClick={onRotate} size={13} className="!min-w-[24px] !min-h-[24px]" />
            <IconButton icon="duplicate" label="Duplicate page" onClick={onDuplicate} size={13} className="!min-w-[24px] !min-h-[24px]" />
            {canDelete && (
              <IconButton icon="trash" label="Delete page" onClick={onDelete} size={13} className="!min-w-[24px] !min-h-[24px] text-[var(--danger)]" />
            )}
          </div>
        </div>
        <div className="flex w-full items-center justify-between px-0.5">
          <span
            className="font-mono-tech text-[11px] font-medium"
            style={{
              color: isCurrent ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {String(meta.index + 1).padStart(2, '0')}
          </span>
        </div>
      </div>
    </div>
  );
});

interface ThumbnailSidebarProps {
  onJumpToPage: (pageIndex: number) => void;
}

export const ThumbnailSidebar: React.FC<ThumbnailSidebarProps> = ({ onJumpToPage }) => {
  const pdfDoc = useAppStore((s) => s.pdfDoc);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const currentPage = useAppStore((s) => s.currentPage);
  const selectedPages = useAppStore((s) => s.selectedPages);
  const togglePageSelection = useAppStore((s) => s.togglePageSelection);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  if (!pdfDoc || !pdfBytes) return null;

  const itemIds = pagesMeta.map((m) => `page-${m.index}`);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const fromIdx = itemIds.indexOf(String(active.id));
    const toIdx = itemIds.indexOf(String(over.id));
    if (fromIdx < 0 || toIdx < 0) return;
    const order = computeReorderedIndices(pagesMeta.length, fromIdx, toIdx);
    const nextBytes = await mupdfClient.rearrangePages(pdfBytes, order);
    await applyDocumentEdit(`Reorder page ${fromIdx + 1}`, nextBytes);
    showToast(`Moved page ${fromIdx + 1} to position ${toIdx + 1}`);
  };

  const handleRotate = async (idx: number) => {
    const nextBytes = await mupdfClient.rotatePages(pdfBytes, [idx], 90);
    await applyDocumentEdit('Rotate page', nextBytes);
  };

  const handleDuplicate = async (idx: number) => {
    const order = computeDuplicatedIndices(pagesMeta.length, [idx]);
    const nextBytes = await mupdfClient.rearrangePages(pdfBytes, order);
    await applyDocumentEdit('Duplicate page', nextBytes);
  };

  const handleDelete = async (idx: number) => {
    if (pagesMeta.length <= 1) return;
    const remaining = computeDeletedIndices(pagesMeta.length, [idx]);
    const nextBytes = await mupdfClient.rearrangePages(pdfBytes, remaining);
    await applyDocumentEdit('Delete page', nextBytes);
  };

  return (
    <aside
      aria-label="Page Thumbnails"
      className="hairline-r flex h-full w-[220px] shrink-0 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-surface-low)' }}
    >
      <div className="flex items-center justify-between px-3.5 py-2.5 hairline-b">
        <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          Pages ({pagesMeta.length})
        </span>
        {selectedPages.length > 1 ? (
          <span className="font-mono-tech text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
            {selectedPages.length} selected
          </span>
        ) : (
          <span className="font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {currentPage + 1} / {pagesMeta.length}
          </span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-2">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void handleDragEnd(e)}>
          <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
            {pagesMeta.map((meta) => (
              <SortableThumbItem
                key={`page-${meta.index}-${meta.rotation}-${meta.widthPt}`}
                id={`page-${meta.index}`}
                doc={pdfDoc}
                meta={meta}
                isCurrent={currentPage === meta.index}
                isSelected={selectedPages.includes(meta.index)}
                canDelete={pagesMeta.length > 1}
                onSelect={(e) => {
                  togglePageSelection(meta.index, e.metaKey || e.ctrlKey, e.shiftKey);
                  onJumpToPage(meta.index);
                }}
                onRotate={() => void handleRotate(meta.index)}
                onDuplicate={() => void handleDuplicate(meta.index)}
                onDelete={() => void handleDelete(meta.index)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </aside>
  );
};
