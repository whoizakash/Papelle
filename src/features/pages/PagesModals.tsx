import React, { useRef, useState } from 'react';
import { IconButton, ModalSheet, PillButton } from '../../components/AppleUI';
import { mupdfClient } from '../../engine/mupdfClient';
import {
  clampPageDimensionPt,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  sanitizeDownloadFilename,
  triggerSafeBlobDownload,
  validateImageBytes,
  validatePdfInput,
} from '../../engine/fileValidation';
import { useAppStore } from '../../store/useAppStore';
import {
  applyHeaderFooterBates,
  computeBookmarkGroups,
  computeEveryNGroups,
  imageBytesToPdfBytes,
  parsePageRanges,
  splitPdfToZip,
} from './pageOps';

interface ModalProps {
  open: boolean;
  onClose: () => void;
}

interface MergeItem {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export const MergeModal: React.FC<ModalProps> = ({ open, onClose }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const fileName = useAppStore((s) => s.fileName);
  const currentPage = useAppStore((s) => s.currentPage);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [items, setItems] = useState<MergeItem[]>([]);
  const [insertPos, setInsertPos] = useState<'end' | 'after-current' | 'start'>('end');
  const [busy, setBusy] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    const added: MergeItem[] = [];
    for (const file of Array.from(files)) {
      try {
        const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
        if (file.size > (isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES)) {
          throw new Error(`"${file.name}" exceeds the allowed file size limit.`);
        }
        const raw = new Uint8Array(await file.arrayBuffer());
        let pdf: Uint8Array;
        if (isPdf) {
          validatePdfInput(raw, file.name);
          pdf = raw;
        } else {
          validateImageBytes(raw, file.name);
          pdf = await imageBytesToPdfBytes(raw, file.name || file.type);
        }
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: sanitizeDownloadFilename(file.name, 'file.pdf'),
          bytes: pdf,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : `Skipped unsupported file "${file.name}"`);
      }
    }
    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
  };

  const move = (idx: number, dir: -1 | 1) => {
    const next = [...items];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setItems(next);
  };

  const handleCombine = async () => {
    if (!pdfBytes || items.length === 0) return;
    setBusy(true);
    try {
      const insertAt =
        insertPos === 'start'
          ? 0
          : insertPos === 'after-current'
            ? Math.min(pagesMeta.length, currentPage + 1)
            : pagesMeta.length;
      const merged = await mupdfClient.mergeDocuments([pdfBytes, ...items.map((i) => i.bytes)], insertAt);
      await applyDocumentEdit(`Merge ${items.length} file(s)`, merged);
      setItems([]);
      onClose();
      showToast(`Merged ${items.length} file(s) into ${fileName}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Merge & Insert PDFs or Images" maxWidth="500px">
      <div className="flex flex-col gap-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFiles(e.dataTransfer.files);
          }}
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-6 text-center"
          style={{ borderColor: 'var(--hairline-strong)', backgroundColor: 'var(--bg-control)' }}
        >
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Drop PDFs or PNG/JPG/WebP images here
          </p>
          <PillButton size="sm" icon="upload" onClick={() => inputRef.current?.click()} className="mt-2.5">
            Choose Files
          </PillButton>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {items.length > 0 && (
          <div className="flex flex-col gap-2">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-[13px]"
                style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
              >
                <span className="truncate font-medium">{idx + 1}. {item.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => move(idx, -1)} className="px-1.5 text-[12px] cursor-pointer">↑</button>
                  <button type="button" onClick={() => move(idx, 1)} className="px-1.5 text-[12px] cursor-pointer">↓</button>
                  <IconButton
                    icon="close"
                    label="Remove"
                    size={14}
                    onClick={() => setItems(items.filter((x) => x.id !== item.id))}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <label className="flex items-center justify-between text-[13px]">
          <span style={{ color: 'var(--text-secondary)' }}>Insert position</span>
          <select
            value={insertPos}
            onChange={(e) => setInsertPos(e.target.value as 'end' | 'after-current' | 'start')}
            className="rounded-lg px-2.5 py-1.5 text-[13px]"
            style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)', color: 'var(--text-primary)' }}
          >
            <option value="end">End of document</option>
            <option value="after-current">After current page ({currentPage + 1})</option>
            <option value="start">Beginning of document</option>
          </select>
        </label>

        <div className="flex justify-end gap-2 pt-2 hairline-t">
          <PillButton variant="ghost" onClick={onClose}>Cancel</PillButton>
          <PillButton variant="primary" disabled={busy || items.length === 0} onClick={() => void handleCombine()}>
            {busy ? 'Combining…' : `Combine (${items.length})`}
          </PillButton>
        </div>
      </div>
    </ModalSheet>
  );
};

export const SplitModal: React.FC<ModalProps> = ({ open, onClose }) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const outline = useAppStore((s) => s.outline);
  const fileName = useAppStore((s) => s.fileName);
  const showToast = useAppStore((s) => s.showToast);

  const [mode, setMode] = useState<'ranges' | 'every-n' | 'bookmarks'>('ranges');
  const [rangeText, setRangeText] = useState('1-1, 2-2');
  const [everyN, setEveryN] = useState(1);
  const [busy, setBusy] = useState(false);

  const handleSplit = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    try {
      const total = pagesMeta.length;
      const groups =
        mode === 'ranges'
          ? parsePageRanges(rangeText, total)
          : mode === 'every-n'
            ? computeEveryNGroups(total, everyN)
            : computeBookmarkGroups(total, outline);
      if (groups.length === 0) {
        showToast('No valid page ranges specified');
        return;
      }
      const zipBytes = await splitPdfToZip(pdfBytes, groups, fileName);
      const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
      triggerSafeBlobDownload(blob, `${fileName.replace(/\.pdf$/i, '')}-split.zip`, 'split.zip');
      onClose();
      showToast(`Exported ${groups.length} split PDF(s) as ZIP`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Split PDF to ZIP" maxWidth="430px">
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'ranges'} onChange={() => setMode('ranges')} />
            <span>By page ranges (e.g. 1-2, 3-5)</span>
          </label>
          {mode === 'ranges' && (
            <input
              type="text"
              value={rangeText}
              onChange={(e) => setRangeText(e.target.value)}
              className="rounded-xl px-3 py-2 text-[13.5px]"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)', color: 'var(--text-primary)' }}
            />
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'every-n'} onChange={() => setMode('every-n')} />
            <span>Every N pages</span>
          </label>
          {mode === 'every-n' && (
            <input
              type="number"
              min={1}
              max={pagesMeta.length}
              value={everyN}
              onChange={(e) => setEveryN(Math.max(1, Number(e.target.value)))}
              className="w-28 rounded-xl px-3 py-2 text-[13.5px]"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)', color: 'var(--text-primary)' }}
            />
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={mode === 'bookmarks'} onChange={() => setMode('bookmarks')} />
            <span>By top-level bookmarks ({outline.length} found)</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2 hairline-t">
          <PillButton variant="ghost" onClick={onClose}>Cancel</PillButton>
          <PillButton variant="primary" disabled={busy} onClick={() => void handleSplit()}>
            {busy ? 'Splitting…' : 'Export ZIP'}
          </PillButton>
        </div>
      </div>
    </ModalSheet>
  );
};

export const CropResizeModal: React.FC<ModalProps> = ({ open, onClose }) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const currentPage = useAppStore((s) => s.currentPage);
  const selectedPages = useAppStore((s) => s.selectedPages);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const meta = pagesMeta[currentPage] ?? { widthPt: 612, heightPt: 792 };
  const [margin, setMargin] = useState(24);
  const [preset, setPreset] = useState<'letter' | 'a4' | 'custom'>('letter');
  const [customW, setCustomW] = useState(Math.round(meta.widthPt));
  const [customH, setCustomH] = useState(Math.round(meta.heightPt));

  const applyCrop = async () => {
    if (!pdfBytes) return;
    const safeMargin = Math.max(0, Math.min(200, Number.isFinite(margin) ? margin : 0));
    const rect: [number, number, number, number] = [
      safeMargin,
      safeMargin,
      Math.max(safeMargin + 72, meta.widthPt - safeMargin),
      Math.max(safeMargin + 72, meta.heightPt - safeMargin),
    ];
    const next = await mupdfClient.cropPage(pdfBytes, currentPage, rect);
    await applyDocumentEdit(`Crop page ${currentPage + 1}`, next);
    onClose();
    showToast(`Cropped page ${currentPage + 1}`);
  };

  const applyResize = async () => {
    if (!pdfBytes) return;
    const dims =
      preset === 'letter'
        ? [612, 792]
        : preset === 'a4'
          ? [595, 842]
          : [clampPageDimensionPt(customW, 612), clampPageDimensionPt(customH, 792)];
    const targets = selectedPages.length ? selectedPages : [currentPage];
    const next = await mupdfClient.resizePages(pdfBytes, targets, dims[0], dims[1]);
    await applyDocumentEdit(`Resize ${targets.length} page(s)`, next);
    onClose();
    showToast('Resized page(s)');
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Crop & Resize" maxWidth="420px">
      <div className="flex flex-col gap-5 text-[13px]">
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">Crop Current Page Margins (pt)</h3>
          <div className="flex items-center gap-3">
            <input
              type="number"
              min={0}
              max={200}
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
              className="w-24 rounded-xl px-3 py-1.5"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
            <PillButton size="sm" onClick={() => void applyCrop()}>Apply Crop</PillButton>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-3 hairline-t">
          <h3 className="font-semibold">Resize Selected Pages</h3>
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as 'letter' | 'a4' | 'custom')}
            className="rounded-xl px-3 py-2"
            style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)', color: 'var(--text-primary)' }}
          >
            <option value="letter">US Letter (612 × 792 pt)</option>
            <option value="a4">A4 (595 × 842 pt)</option>
            <option value="custom">Custom Dimensions</option>
          </select>
          {preset === 'custom' && (
            <div className="flex gap-2">
              <input type="number" min={36} max={14400} value={customW} onChange={(e) => setCustomW(Number(e.target.value))} className="w-24 rounded-xl px-3 py-1.5" style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }} />
              <input type="number" min={36} max={14400} value={customH} onChange={(e) => setCustomH(Number(e.target.value))} className="w-24 rounded-xl px-3 py-1.5" style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }} />
            </div>
          )}
          <div className="flex justify-end pt-1">
            <PillButton size="sm" variant="primary" onClick={() => void applyResize()}>Apply Resize</PillButton>
          </div>
        </div>
      </div>
    </ModalSheet>
  );
};

export const HeaderFooterModal: React.FC<ModalProps> = ({ open, onClose }) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [headerCenter, setHeaderCenter] = useState('');
  const [footerLeft, setFooterLeft] = useState('');
  const [addPageNumbers, setAddPageNumbers] = useState(true);
  const [batesPrefix, setBatesPrefix] = useState('');
  const [batesStart, setBatesStart] = useState(1);

  const apply = async () => {
    if (!pdfBytes) return;
    const next = await applyHeaderFooterBates(pdfBytes, {
      headerCenter,
      footerLeft,
      addPageNumbers,
      pageNumberPosition: 'bottom-center',
      batesPrefix,
      batesStart,
    });
    await applyDocumentEdit('Add page numbers / headers / Bates', next);
    onClose();
    showToast('Applied headers, footers & numbering');
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Page Numbers, Headers & Bates" maxWidth="430px">
      <div className="flex flex-col gap-3.5 text-[13px]">
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--text-secondary)' }}>Header (Center)</span>
          <input
            type="text"
            placeholder="e.g. Confidential Draft"
            value={headerCenter}
            onChange={(e) => setHeaderCenter(e.target.value)}
            className="rounded-xl px-3 py-2"
            style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--text-secondary)' }}>Footer (Left)</span>
          <input
            type="text"
            placeholder="e.g. Papelle Export"
            value={footerLeft}
            onChange={(e) => setFooterLeft(e.target.value)}
            className="rounded-xl px-3 py-2"
            style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
          />
        </label>
        <label className="flex items-center justify-between cursor-pointer">
          <span>Add "Page X of Y" numbers</span>
          <input type="checkbox" checked={addPageNumbers} onChange={(e) => setAddPageNumbers(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Bates Prefix</span>
            <input
              type="text"
              placeholder="PAPELLE-"
              value={batesPrefix}
              onChange={(e) => setBatesPrefix(e.target.value)}
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Start #</span>
            <input
              type="number"
              min={1}
              value={batesStart}
              onChange={(e) => setBatesStart(Number(e.target.value))}
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2 hairline-t">
          <PillButton variant="ghost" onClick={onClose}>Cancel</PillButton>
          <PillButton variant="primary" onClick={() => void apply()}>Apply to All Pages</PillButton>
        </div>
      </div>
    </ModalSheet>
  );
};
