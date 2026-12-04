import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ObservedTextSelectionBorder,
  TextSelectionBorder,
  type TextBoxResizeHandle,
} from '../../components/TextSelectionBorder';
import { extractPageTextAndBarriers } from '../../engine/pdfjsClient';
import { mupdfClient } from '../../engine/mupdfClient';
import {
  registerEmbeddedFontInBrowser,
  resolveEditorFontCssStack,
  stripSubsetPrefix,
} from '../../engine/fontMatcher';
import { groupTextItemsIntoBlocks } from '../../engine/textGrouper';
import { commitTextBlockEdit } from '../../engine/textEditor';
import { sanitizeCssFontFamily } from '../../engine/fileValidation';
import { useAppStore } from '../../store/useAppStore';
import type { TextBlock } from '../../types/papelle';
import {
  flushActiveTextEdit,
  getActiveTextEditActions,
  hasInFlightTextCommit,
  hasTextDraftChanges,
  hasTextFormatChanged,
  hasTextPositionChanged,
  runSerializedFlush,
  setActiveTextEditActions,
} from './textEditCallbacks';

function normalizeFontKey(name: string): string {
  return stripSubsetPrefix(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sampleCanvasBackgroundHex(
  canvas: HTMLCanvasElement | null | undefined,
  xPt: number,
  yPt: number,
  wPt: number,
  hPt: number,
  pageWPt: number,
  pageHPt: number
): string | undefined {
  if (!canvas || canvas.width < 2 || canvas.height < 2) return undefined;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const sx = canvas.width / Math.max(1, pageWPt);
    const sy = canvas.height / Math.max(1, pageHPt);
    const pad = Math.max(2, Math.round(2 * sx));
    const px = Math.max(0, Math.round(xPt * sx));
    const py = Math.max(0, Math.round(yPt * sy));
    const pw = Math.max(1, Math.round(wPt * sx));
    const ph = Math.max(1, Math.round(hPt * sy));

    const pts: Array<[number, number]> = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const tx = Math.min(canvas.width - 1, Math.max(0, px + Math.round((pw * i) / steps)));
      pts.push([tx, Math.max(0, py - pad)]);
      pts.push([tx, Math.min(canvas.height - 1, py + ph + pad)]);
    }
    pts.push([Math.max(0, px - pad), Math.min(canvas.height - 1, py + Math.round(ph / 2))]);
    pts.push([Math.min(canvas.width - 1, px + pw + pad), Math.min(canvas.height - 1, py + Math.round(ph / 2))]);

    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (const [cx, cy] of pts) {
      const data = ctx.getImageData(cx, cy, 1, 1).data;
      rs.push(data[0]);
      gs.push(data[1]);
      bs.push(data[2]);
    }
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const mid = Math.floor(rs.length / 2);
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${hex(rs[mid])}${hex(gs[mid])}${hex(bs[mid])}`;
  } catch {
    return undefined;
  }
}

function buildCssFontStack(parts: {
  cssFontFamily?: string;
  pdfJsFontName?: string;
  fontFamily: string;
}): string {
  const list: string[] = [];
  const pushUnique = (val?: string) => {
    if (!val) return;
    const safe = sanitizeCssFontFamily(val, '');
    if (!safe || list.includes(safe)) return;
    list.push(safe);
  };
  pushUnique(parts.cssFontFamily);
  pushUnique(parts.pdfJsFontName);
  const baseStack = resolveEditorFontCssStack(parts.fontFamily);
  if (list.length === 0) return baseStack;
  return `${list.map((f) => `"${f}"`).join(', ')}, ${baseStack}`;
}

function calibrateCssLetterSpacing(
  text: string,
  targetWidthPt: number,
  fontSizePt: number,
  fontWeight: number,
  isItalic: boolean,
  fontStack: string,
  baseSpacing: number
): number {
  if (typeof document === 'undefined' || text.length < 2 || text.includes('\n')) return baseSpacing;
  if (Math.abs(baseSpacing) > 0.05) return baseSpacing;
  try {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    if (!ctx) return baseSpacing;
    ctx.font = `${isItalic ? 'italic ' : ''}${fontWeight} ${fontSizePt}px ${fontStack}`;
    const measured = ctx.measureText(text).width;
    const diff = targetWidthPt - measured;
    if (Math.abs(diff) <= 0.6) return baseSpacing;
    // Never crush words/spaces with extreme negative tracking when glyph metrics differ
    if (measured > targetWidthPt * 1.12) return baseSpacing;
    const perChar = diff / Math.max(1, text.length - 1);
    const minNeg = -Math.min(0.35, fontSizePt * 0.03);
    return Math.max(minNeg, Math.min(2.0, Math.round(perChar * 100) / 100));
  } catch {
    return baseSpacing;
  }
}

interface TextEditLayerProps {
  doc: PDFDocumentProxy;
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  scale: number;
  inView?: boolean;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  onRequestOcr?: (pageIndex: number) => void;
}

export const TextEditLayer: React.FC<TextEditLayerProps> = ({
  doc,
  pageIndex,
  widthPt,
  heightPt,
  scale,
  inView = true,
  canvasRef,
  onRequestOcr,
}) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const activeTool = useAppStore((s) => s.activeTool);
  const customFonts = useAppStore((s) => s.customFonts);
  const ocrBlocks = useAppStore((s) => s.ocrBlocksByPage[pageIndex]);
  const activeTextDraft = useAppStore(
    useCallback((s) => (s.activeTextDraft?.pageIndex === pageIndex ? s.activeTextDraft : null), [pageIndex])
  );
  const storeActiveBlock = useAppStore(
    useCallback((s) => (s.activeTextBlock?.id === s.activeTextDraft?.blockId ? s.activeTextBlock : null), [])
  );
  const setActiveTextDraft = useAppStore((s) => s.setActiveTextDraft);
  const pendingNewTextBox = useAppStore(
    useCallback((s) => (s.pendingNewTextBox?.pageIndex === pageIndex ? s.pendingNewTextBox : null), [pageIndex])
  );
  const clearPendingNewTextBox = useAppStore((s) => s.clearPendingNewTextBox);
  const setTextEditBusy = useAppStore((s) => s.setTextEditBusy);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const silentApplyTextEdit = useAppStore((s) => s.silentApplyTextEdit);
  const revertSilentTextEdit = useAppStore((s) => s.revertSilentTextEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [blocks, setBlocks] = useState<TextBlock[]>([]);
  const [newBlock, setNewBlock] = useState<TextBlock | null>(null);
  const [embeddedFonts, setEmbeddedFonts] = useState<Record<string, Uint8Array>>({});
  const [loaded, setLoaded] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const editableRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const committingRef = useRef(false);
  const resyncPendingRef = useRef(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editSessionRef = useRef<{
    cmdId: string;
    baseBytes: Uint8Array;
    baseBlock: TextBlock;
    lastSyncedSnapshot: string;
    didSync: boolean;
  } | null>(null);
  const pendingNextBlockRef = useRef<{ x: number; y: number; text: string } | null>(null);
  const startEditingRef = useRef<(block: TextBlock) => void>(() => {});
  const didDragBlockRef = useRef(false);
  const isDraggingRef = useRef(false);
  const lastExtractedRef = useRef<{
    doc: PDFDocumentProxy;
    pageIndex: number;
    widthPt: number;
    heightPt: number;
    customFonts: typeof customFonts;
  } | null>(null);

  useEffect(() => {
    if (!inView || activeTool !== 'edit-text') return;
    const prev = lastExtractedRef.current;
    if (
      prev &&
      prev.doc === doc &&
      prev.pageIndex === pageIndex &&
      prev.widthPt === widthPt &&
      prev.heightPt === heightPt &&
      prev.customFonts === customFonts
    ) {
      return;
    }

    let cancelled = false;
    if (!editSessionRef.current) {
      setNewBlock(null);
    }
    void Promise.all([
      extractPageTextAndBarriers(doc, pageIndex),
      pdfBytes ? mupdfClient.getPageFontHints(pdfBytes, pageIndex).catch(() => []) : Promise.resolve([]),
      pdfBytes ? mupdfClient.extractPageFonts(pdfBytes, pageIndex).catch(() => []) : Promise.resolve([]),
    ])
      .then(async ([{ items, barriers }, hints, pageFonts]) => {
        if (cancelled) return;
        const embMap: Record<string, Uint8Array> = {};
        const cssMap: Record<string, string> = {};
        const normEmb: Record<string, string> = {};
        const normCss: Record<string, string> = {};
        for (const pf of pageFonts) {
          embMap[pf.cleanName] = pf.bytes;
          const nk = normalizeFontKey(pf.cleanName);
          normEmb[nk] = pf.cleanName;
          const cssName = await registerEmbeddedFontInBrowser(pf.cleanName, pf.bytes);
          if (cssName) {
            cssMap[pf.cleanName] = cssName;
            normCss[nk] = cssName;
          }
        }
        if (cancelled) return;
        setEmbeddedFonts(embMap);

        const enriched = items.map((it) => {
          const [, , , , e, f] = it.transform;
          const fs = Math.hypot(it.transform[0], it.transform[1]) || it.height || 12;
          const itRight = e + Math.max(1, it.width);
          let match: (typeof hints)[number] | undefined;
          let bestOverlapX = 0;
          let bestBaselineDist = Infinity;
          for (const h of hints) {
            const baselineDist = Math.abs(f - h.baselineY);
            if (baselineDist > Math.max(1.8, fs * 0.28)) continue;
            const overlapX = Math.min(itRight, h.x + h.w + 0.8) - Math.max(e, h.x - 0.8);
            if (overlapX <= 0) continue;
            if (
              overlapX > bestOverlapX + 0.5 ||
              (Math.abs(overlapX - bestOverlapX) <= 0.5 && baselineDist < bestBaselineDist)
            ) {
              bestOverlapX = overlapX;
              bestBaselineDist = baselineDist;
              match = h;
            }
          }
          if (!match) {
            return { ...it, pdfJsFontName: it.fontName };
          }
          const clean = stripSubsetPrefix(match.fontName);
          const nk = normalizeFontKey(match.fontName);
          const embEntry = embMap[clean] ? clean : normEmb[nk];
          const cssMatched = cssMap[clean] ?? normCss[nk];
          return {
            ...it,
            pdfJsFontName: it.fontName,
            fontName: match.fontName || it.fontName,
            fontFamily: match.fontName || it.fontFamily,
            embeddedFontKey: embEntry,
            cssFontFamily: cssMatched,
            fontWeight: match.bold ? 700 : 400,
            isItalic: match.italic,
            isSerif: match.isSerif,
            isMonospace: match.isMono,
            letterSpacing: match.letterSpacing ?? 0,
            exactBaselineY: bestBaselineDist <= Math.max(1.5, fs * 0.22) ? match.baselineY : undefined,
            exactFontSize: match.fontSize || undefined,
            color: match.color || it.color,
          };
        });
        const grouped = groupTextItemsIntoBlocks(
          enriched,
          pageIndex,
          widthPt,
          heightPt,
          customFonts,
          'line',
          barriers
        );
        lastExtractedRef.current = { doc, pageIndex, widthPt, heightPt, customFonts };
        setBlocks(grouped);
        setLoaded(true);

        const pending = pendingNextBlockRef.current;
        if (pending && useAppStore.getState().activeTool === 'edit-text') {
          pendingNextBlockRef.current = null;
          const match =
            grouped.find(
              (b) =>
                b.text === pending.text &&
                Math.hypot(b.x - pending.x, b.y - pending.y) < 12
            ) ?? grouped.find((b) => Math.hypot(b.x - pending.x, b.y - pending.y) < 12);
          if (match) {
            startEditingRef.current(match);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, pdfBytes, pageIndex, widthPt, heightPt, customFonts, inView, activeTool]);

  const allBlocks = useMemo(() => {
    const base = ocrBlocks && ocrBlocks.length > 0 ? ocrBlocks : blocks;
    const list = newBlock && !base.some((b) => b.id === newBlock.id) ? [...base, newBlock] : [...base];
    const editingId = activeTextDraft?.pageIndex === pageIndex ? activeTextDraft.blockId : null;
    if (editingId && editSessionRef.current?.baseBlock.id === editingId) {
      const idx = list.findIndex((b) => b.id === editingId);
      if (idx >= 0) list[idx] = editSessionRef.current.baseBlock;
      else list.push(editSessionRef.current.baseBlock);
    }
    return list;
  }, [blocks, ocrBlocks, newBlock, activeTextDraft?.pageIndex, activeTextDraft?.blockId, pageIndex]);

  const activeBlock = useMemo(() => {
    if (!activeTextDraft || activeTextDraft.pageIndex !== pageIndex) return null;
    if (editSessionRef.current?.baseBlock.id === activeTextDraft.blockId) {
      return editSessionRef.current.baseBlock;
    }
    return allBlocks.find((b) => b.id === activeTextDraft.blockId) ?? storeActiveBlock;
  }, [activeTextDraft, allBlocks, pageIndex, storeActiveBlock]);

  const actionsRef = useRef<{
    commit: (textOverride?: string) => Promise<void>;
    flush: () => Promise<void>;
    duplicate: () => Promise<void>;
    deleteLine: () => Promise<void>;
    makeLink: () => Promise<void>;
    cancel: () => void;
  } | null>(null);
  const calibratedSpacingRef = useRef<number | null>(null);

  useEffect(() => {
    setTextEditBusy(committing);
  }, [committing, setTextEditBusy]);

  useEffect(() => {
    if (activeBlock && editableRef.current) {
      const targetText = activeTextDraft?.newText ?? activeBlock.text;
      if (editableRef.current.innerText !== targetText) {
        editableRef.current.innerText = targetText;
      }
      editableRef.current.focus();
      requestAnimationFrame(() => editableRef.current?.focus());
    }
  }, [activeBlock?.id]);

  useEffect(() => {
    if (!activeBlock || activeTool !== 'edit-text') return;
    setActiveTextEditActions({
      commit: () => actionsRef.current?.commit() ?? Promise.resolve(),
      flush: () => actionsRef.current?.flush() ?? Promise.resolve(),
      duplicate: () => actionsRef.current?.duplicate() ?? Promise.resolve(),
      deleteLine: () => actionsRef.current?.deleteLine() ?? Promise.resolve(),
      makeLink: () => actionsRef.current?.makeLink() ?? Promise.resolve(),
      cancel: () => actionsRef.current?.cancel(),
    });
    return () => setActiveTextEditActions(null);
  }, [activeBlock?.id, activeTool]);

  useEffect(() => {
    if (!activeBlock || activeTool !== 'edit-text') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (editableRef.current?.contains(target)) return;
      if (target.closest('[data-text-inspector="true"]')) return;
      if (target.closest('[data-text-move-handle="true"]')) return;
      if (target.closest('[data-text-resize-handle]')) return;
      if (target.closest('[role="dialog"][aria-label="Link properties"]')) return;
      if (target.closest('[data-pdf-link-box="true"], [data-pdf-link-badge="true"]')) return;
      if (layerRef.current?.contains(target)) return;
      if (target.closest('[data-text-edit-block="true"]')) return;
      if (target.closest('button[aria-label^="Undo"]')) return;
      void runSerializedFlush(() => actionsRef.current?.flush() ?? Promise.resolve());
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        actionsRef.current?.cancel();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onEscape);
    };
  }, [activeBlock?.id, activeTool]);

  useEffect(() => {
    if (!activeBlock || !activeTextDraft || activeTool !== 'edit-text') {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      return;
    }
    if (isDraggingRef.current) return;
    const session = editSessionRef.current;
    if (!session || session.baseBlock.id !== activeTextDraft.blockId) return;
    const liveText = editableRef.current?.innerText ?? activeTextDraft.newText;
    if (!hasTextDraftChanges(session.baseBlock, activeTextDraft, liveText)) return;

    const delayMs = hasTextFormatChanged(session.baseBlock, activeTextDraft) ? 10 : 120;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      void runSilentSync();
    }, delayMs);

    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [activeBlock?.id, activeTextDraft, activeTool]);

  useEffect(() => {
    if (!pendingNewTextBox || activeTool !== 'edit-text' || pendingNewTextBox.pageIndex !== pageIndex) {
      return;
    }
    const { x, y } = pendingNewTextBox;
    clearPendingNewTextBox();
    const fresh = buildEmptyNewTextBlock(x, y);
    setNewBlock(fresh);
    startEditingRef.current(fresh);
  }, [pendingNewTextBox, activeTool, pageIndex, widthPt, heightPt, clearPendingNewTextBox]);

  if (activeTool !== 'edit-text') return null;

  const getDraftSnapshotKey = (d: NonNullable<typeof activeTextDraft>, text: string) =>
    [
      text,
      d.x.toFixed(2),
      d.y.toFixed(2),
      d.width.toFixed(2),
      d.height.toFixed(2),
      d.fontSize.toFixed(2),
      d.fontFamily,
      d.fontWeight,
      d.isItalic,
      d.isUnderline,
      d.color,
      d.align,
      d.lineHeight.toFixed(2),
      d.letterSpacing.toFixed(2),
    ].join('|');

  const runSilentSync = async () => {
    const session = editSessionRef.current;
    const draft = useAppStore.getState().activeTextDraft;
    if (!session || !draft || draft.pageIndex !== pageIndex || draft.blockId !== session.baseBlock.id) return;
    const liveText = editableRef.current?.innerText ?? draft.newText;
    const draftToCommit = liveText === draft.newText ? draft : { ...draft, newText: liveText };
    if (!hasTextDraftChanges(session.baseBlock, draftToCommit, liveText)) return;

    const snap = getDraftSnapshotKey(draftToCommit, liveText);
    if (snap === session.lastSyncedSnapshot && session.didSync) return;

    if (committingRef.current) {
      resyncPendingRef.current = true;
      return;
    }
    committingRef.current = true;
    try {
      const nextBytes = await commitTextBlockEdit(
        session.baseBytes,
        session.baseBlock,
        draftToCommit,
        customFonts,
        embeddedFonts
      );
      if (editSessionRef.current !== session) return;
      await silentApplyTextEdit(
        session.cmdId,
        session.baseBlock.isNew ? 'Add text' : 'Edit text',
        nextBytes,
        session.baseBytes
      );
      session.lastSyncedSnapshot = snap;
      session.didSync = true;
    } catch {
      // Keep interactive draft open; final flush reports any error
    } finally {
      committingRef.current = false;
      if (resyncPendingRef.current) {
        resyncPendingRef.current = false;
        void runSilentSync();
      }
    }
  };

  const startEditing = (block: TextBlock) => {
    const currentBytes = useAppStore.getState().pdfBytes;
    if (currentBytes) {
      editSessionRef.current = {
        cmdId: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        baseBytes: currentBytes,
        baseBlock: block,
        lastSyncedSnapshot: '',
        didSync: false,
      };
    }
    const sampledBg =
      block.bgColor ??
      (block.isNew
        ? 'rgba(255, 255, 255, 0.96)'
        : sampleCanvasBackgroundHex(
            canvasRef?.current,
            block.x,
            block.y,
            block.width,
            block.height,
            widthPt,
            heightPt
          ) ?? '#FFFFFF');

    const fontStack = buildCssFontStack({
      cssFontFamily: block.cssFontFamily,
      pdfJsFontName: block.pdfJsFontName,
      fontFamily: block.fontFamily,
    });
    const calibrated = block.isNew
      ? block.letterSpacing
      : calibrateCssLetterSpacing(
          block.text,
          block.width,
          block.fontSize,
          block.fontWeight,
          block.isItalic,
          fontStack,
          block.letterSpacing
        );
    calibratedSpacingRef.current = calibrated - block.letterSpacing;

    setActiveTextDraft(
      {
        blockId: block.id,
        pageIndex,
        originalText: block.text,
        newText: block.text,
        x: block.x,
        y: block.y,
        width: block.width,
        height: block.height,
        fontSize: block.fontSize,
        lineHeight: block.lineHeight,
        fontFamily: block.fontFamily,
        embeddedFontKey: block.embeddedFontKey,
        standard14Font: block.standard14Font,
        cssFontFamily: block.cssFontFamily,
        pdfJsFontName: block.pdfJsFontName,
        fontWeight: block.fontWeight,
        isItalic: block.isItalic,
        isUnderline: Boolean(block.isUnderline),
        color: block.color,
        align: block.align,
        letterSpacing: block.letterSpacing,
        angleDeg: block.angleDeg,
        dir: block.dir,
        isOcr: block.isOcr,
        isNew: block.isNew,
        bgColor: sampledBg,
      },
      { ...block, bgColor: sampledBg }
    );
  };
  startEditingRef.current = startEditing;

  const buildEmptyNewTextBlock = (rawX: number, rawY: number): TextBlock => {
    const clickX = Math.max(12, Math.min(widthPt - 80, rawX));
    const clickY = Math.max(12, Math.min(heightPt - 24, rawY - 7));
    const stamp = Date.now();
    return {
      id: `new-p${pageIndex}-${stamp}`,
      pageIndex,
      lines: [
        {
          id: `new-line-${stamp}`,
          items: [],
          text: '',
          x: clickX,
          y: clickY,
          baselineY: heightPt - clickY - 11,
          width: 120,
          height: 14,
          fontSize: 12,
          fontFamily: 'Liberation Sans',
          matchedFont: 'Liberation Sans',
          isSubstituted: false,
          fontWeight: 400,
          isItalic: false,
          color: '#1D1D1F',
          letterSpacing: 0,
          angleDeg: 0,
          dir: 'ltr',
        },
      ],
      text: '',
      x: clickX,
      y: clickY,
      width: 120,
      height: 15,
      fontSize: 12,
      lineHeight: 1.25,
      fontFamily: 'Liberation Sans',
      matchedFont: 'Liberation Sans',
      isSubstituted: false,
      fontWeight: 400,
      isItalic: false,
      color: '#1D1D1F',
      letterSpacing: 0,
      align: 'left',
      angleDeg: 0,
      dir: 'ltr',
      isNew: true,
    };
  };

  // Clicking blank area commits any active edit, or creates a new text box when idle
  const handleBlankAreaClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (activeBlock) {
      void runSerializedFlush(() => actionsRef.current?.flush() ?? Promise.resolve());
      return;
    }
    if (useAppStore.getState().activeTextDraft || hasInFlightTextCommit()) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const fresh = buildEmptyNewTextBlock((e.clientX - rect.left) / scale, (e.clientY - rect.top) / scale);
    setNewBlock(fresh);
    startEditing(fresh);
  };

  const handleCommit = async (textOverride?: string) => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (!pdfBytes || !activeBlock || !activeTextDraft) return;
    while (committingRef.current) {
      await new Promise((r) => setTimeout(r, 15));
    }

    const session = editSessionRef.current;
    const baseBytes = session?.baseBytes ?? pdfBytes;
    const baseBlock = session?.baseBlock ?? activeBlock;
    const latestText = textOverride ?? editableRef.current?.innerText ?? activeTextDraft.newText;
    const draftToCommit =
      latestText === activeTextDraft.newText
        ? activeTextDraft
        : { ...activeTextDraft, newText: latestText };
    const snap = getDraftSnapshotKey(draftToCommit, latestText);

    if (session?.didSync && session.lastSyncedSnapshot === snap) {
      editSessionRef.current = null;
      setNewBlock(null);
      setActiveTextDraft(null);
      showToast(baseBlock.isNew ? 'Text added' : 'Text updated');
      return;
    }

    committingRef.current = true;
    setCommitting(true);
    useAppStore.getState().setTextEditBusy(true);
    try {
      const nextBytes = await commitTextBlockEdit(
        baseBytes,
        baseBlock,
        draftToCommit,
        customFonts,
        embeddedFonts
      );
      if (session) {
        await silentApplyTextEdit(
          session.cmdId,
          baseBlock.isNew ? 'Add text' : 'Edit text',
          nextBytes,
          session.baseBytes
        );
        editSessionRef.current = null;
        setNewBlock(null);
        setActiveTextDraft(null);
      } else {
        setNewBlock(null);
        await applyDocumentEdit(baseBlock.isNew ? 'Add text' : 'Edit text', nextBytes);
      }
      showToast(baseBlock.isNew ? 'Text added' : 'Text updated');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update text';
      showToast(msg);
    } finally {
      committingRef.current = false;
      setCommitting(false);
      useAppStore.getState().setTextEditBusy(false);
    }
  };

  const handleFlush = async () => {
    if (!activeBlock || !activeTextDraft) {
      setActiveTextDraft(null);
      setNewBlock(null);
      return;
    }
    const liveText = editableRef.current?.innerText ?? activeTextDraft.newText;
    if (hasTextDraftChanges(activeBlock, activeTextDraft, liveText)) {
      await handleCommit(liveText);
    } else {
      setActiveTextDraft(null);
      setNewBlock(null);
    }
  };

  const handleDeleteLine = async () => {
    if (!pdfBytes || !activeBlock || !activeTextDraft || committing) return;
    setCommitting(true);
    try {
      const nextBytes = await commitTextBlockEdit(
        pdfBytes,
        activeBlock,
        { ...activeTextDraft, newText: '' },
        customFonts,
        embeddedFonts
      );
      await applyDocumentEdit('Delete text line', nextBytes);
      showToast('Deleted text line');
    } finally {
      setCommitting(false);
    }
  };

  const handleDuplicateLine = async () => {
    if (!pdfBytes || !activeBlock || !activeTextDraft || committing) return;
    setCommitting(true);
    try {
      const step = activeBlock.fontSize * 1.45;
      let dy = step;
      while (
        dy < heightPt - activeBlock.y - 20 &&
        blocks.some(
          (b) =>
            b.id !== activeBlock.id &&
            Math.abs(b.y - (activeBlock.y + dy)) < activeBlock.fontSize * 0.9 &&
            b.x < activeBlock.x + activeBlock.width &&
            b.x + b.width > activeBlock.x
        )
      ) {
        dy += step;
      }
      const cloneBlock: TextBlock = {
        ...activeBlock,
        isNew: true,
        y: activeBlock.y + dy,
        lines: activeBlock.lines.map((l) => ({
          ...l,
          y: l.y + dy,
          baselineY: l.baselineY - dy,
        })),
      };
      const cloneDraft = {
        ...activeTextDraft,
        y: activeTextDraft.y + dy,
      };
      const nextBytes = await commitTextBlockEdit(
        pdfBytes,
        cloneBlock,
        cloneDraft,
        customFonts,
        embeddedFonts
      );
      await applyDocumentEdit('Duplicate text line', nextBytes);
      showToast('Duplicated text line');
    } finally {
      setCommitting(false);
    }
  };

  const handleMakeLink = async () => {
    if (!pdfBytes || !activeBlock || committing) return;
    useAppStore
      .getState()
      .openLinkCreator(pageIndex, [
        activeBlock.x,
        activeBlock.y,
        activeBlock.x + activeBlock.width,
        activeBlock.y + activeBlock.height,
      ]);
  };

  const startDragMove = (
    startClientX: number,
    startClientY: number,
    origX: number,
    origY: number,
    blockToOpen?: TextBlock
  ) => {
    let activated = !blockToOpen;
    if (activated) isDraggingRef.current = true;
    const onMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
      if (!activated) {
        if (dist < 6) return;
        activated = true;
        isDraggingRef.current = true;
        didDragBlockRef.current = true;
        if (blockToOpen) {
          setNewBlock(null);
          startEditing(blockToOpen);
        }
      }
      const dxPt = (ev.clientX - startClientX) / Math.max(0.1, scale);
      const dyPt = (ev.clientY - startClientY) / Math.max(0.1, scale);
      const nx = Math.max(4, Math.min(widthPt - 16, origX + dxPt));
      const ny = Math.max(4, Math.min(heightPt - 12, origY + dyPt));
      useAppStore.setState((s) =>
        s.activeTextDraft ? { activeTextDraft: { ...s.activeTextDraft, x: nx, y: ny } } : s
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      isDraggingRef.current = false;
      if (activated) {
        void runSilentSync();
      }
      if (activated && blockToOpen) {
        setTimeout(() => {
          didDragBlockRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  const startResizeBox = (handle: TextBoxResizeHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const draft = useAppStore.getState().activeTextDraft;
    if (!draft) return;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = draft.x;
    const origY = draft.y;
    const origW = Math.max(28, draft.width);
    const origH = Math.max(14, editableRef.current ? editableRef.current.offsetHeight / Math.max(0.1, scale) : draft.height);
    const minW = 28;
    const minH = 14;
    isDraggingRef.current = true;

    const onMove = (ev: PointerEvent) => {
      const dxPt = (ev.clientX - startClientX) / Math.max(0.1, scale);
      const dyPt = (ev.clientY - startClientY) / Math.max(0.1, scale);
      let nx = origX;
      let ny = origY;
      let nw = origW;
      let nh = origH;

      if (handle.includes('e')) {
        nw = Math.max(minW, Math.min(widthPt - origX - 4, origW + dxPt));
      } else if (handle.includes('w')) {
        nw = Math.max(minW, Math.min(origX + origW - 4, origW - dxPt));
        nx = origX + (origW - nw);
      }

      if (handle.includes('s')) {
        nh = Math.max(minH, Math.min(heightPt - origY - 4, origH + dyPt));
      } else if (handle.includes('n')) {
        nh = Math.max(minH, Math.min(origY + origH - 4, origH - dyPt));
        ny = origY + (origH - nh);
      }

      useAppStore.setState((s) =>
        s.activeTextDraft
          ? {
              activeTextDraft: {
                ...s.activeTextDraft,
                x: nx,
                y: ny,
                width: nw,
                height: nh,
                boxResized: true,
              },
            }
          : s
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      isDraggingRef.current = false;
      void runSilentSync();
      editableRef.current?.focus();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  actionsRef.current = {
    commit: handleCommit,
    flush: handleFlush,
    duplicate: handleDuplicateLine,
    deleteLine: handleDeleteLine,
    makeLink: handleMakeLink,
    cancel: () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      const session = editSessionRef.current;
      editSessionRef.current = null;
      pendingNextBlockRef.current = null;
      setActiveTextDraft(null);
      setNewBlock(null);
      if (session?.didSync) {
        void revertSilentTextEdit(session.cmdId, session.baseBytes);
      }
    },
  };

  return (
    <div
      ref={layerRef}
      className="absolute inset-0 z-10"
      style={{ cursor: 'text' }}
      onClick={handleBlankAreaClick}
    >
      {loaded && allBlocks.length === 0 && onRequestOcr && (
        <div className="absolute top-3 left-1/2 z-20 -translate-x-1/2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestOcr(pageIndex);
            }}
            className="glass-popover rounded-full px-3.5 py-1.5 text-[12px] font-medium shadow-md cursor-pointer hover:scale-[1.02] transition-transform"
            style={{ color: 'var(--accent)' }}
          >
            Scanned page detected — Make text editable (OCR)
          </button>
        </div>
      )}

      {allBlocks.map((block) => {
        const isEditing = activeBlock?.id === block.id;
        const isHovered = hoveredId === block.id;

        if (isEditing && activeTextDraft) {
          const editFontStack = buildCssFontStack(activeTextDraft);
          const formatChanged = hasTextFormatChanged(block, activeTextDraft);
          const positionChanged = hasTextPositionChanged(block, activeTextDraft);
          const sizeChanged = Boolean(activeTextDraft.boxResized);
          const cssTrack = (activeTextDraft.letterSpacing + (calibratedSpacingRef.current ?? 0)) * scale;
          const isPristine =
            !block.isNew &&
            !formatChanged &&
            !positionChanged &&
            !sizeChanged &&
            activeTextDraft.newText === activeTextDraft.originalText;

          return (
            <React.Fragment key={`${block.id}-editing`}>
              {!block.isNew && (positionChanged || sizeChanged) && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none"
                  style={{
                    position: 'absolute',
                    left: block.x * scale - 1,
                    top: block.y * scale - 1,
                    width: block.width * scale + 2,
                    height: block.height * scale + 2,
                    backgroundColor: activeTextDraft.bgColor || block.bgColor || '#FFFFFF',
                    zIndex: 24,
                  }}
                />
              )}
              <div
                ref={editableRef}
                contentEditable
                suppressContentEditableWarning
                dir={activeTextDraft.dir}
                data-placeholder={block.isNew ? 'Type here' : undefined}
                className={block.isNew ? 'papelle-editable-box' : undefined}
                aria-label="Edit PDF text block"
                onClick={(e) => e.stopPropagation()}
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
                  setActiveTextDraft({
                    ...activeTextDraft,
                    newText: e.currentTarget.innerText,
                  });
                }}
              onInput={(e) => {
                let raw = e.currentTarget.innerText;
                if (raw === '\n') {
                  e.currentTarget.replaceChildren();
                  raw = '';
                }
                setActiveTextDraft({
                  ...activeTextDraft,
                  newText: raw,
                });
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void runSerializedFlush(() => actionsRef.current?.flush() ?? Promise.resolve());
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  actionsRef.current?.cancel();
                }
              }}
              style={{
                position: 'absolute',
                left: activeTextDraft.x * scale,
                top: activeTextDraft.y * scale,
                ...(activeTextDraft.boxResized
                  ? {
                      width: activeTextDraft.width * scale,
                      minHeight: activeTextDraft.height * scale,
                      wordBreak: 'break-word',
                    }
                  : {
                      minWidth: Math.max(24, activeTextDraft.width * scale + 2),
                      maxWidth: Math.max(activeTextDraft.width * scale + 24, (widthPt - activeTextDraft.x - 16) * scale),
                      minHeight: activeTextDraft.height * scale,
                    }),
                fontFamily: editFontStack,
                fontSize: activeTextDraft.fontSize * scale,
                fontWeight: activeTextDraft.fontWeight,
                fontStyle: activeTextDraft.isItalic ? 'italic' : 'normal',
                textDecoration: activeTextDraft.isUnderline ? 'underline' : 'none',
                lineHeight:
                  block.lines.length > 1 ||
                  activeTextDraft.newText.includes('\n') ||
                  activeTextDraft.boxResized ||
                  Math.abs(activeTextDraft.lineHeight - block.lineHeight) > 0.01
                    ? activeTextDraft.lineHeight
                    : 1.12,
                letterSpacing: cssTrack,
                color: isPristine ? 'transparent' : activeTextDraft.color,
                caretColor: activeTextDraft.color || '#007AFF',
                textAlign: activeTextDraft.align,
                transform: activeTextDraft.angleDeg ? `rotate(${-activeTextDraft.angleDeg}deg)` : undefined,
                transformOrigin: '0% 80%',
                backgroundColor: isPristine
                  ? 'transparent'
                  : activeTextDraft.bgColor || block.bgColor || '#FFFFFF',
                outline: 'none',
                borderRadius: '0',
                padding: '0',
                whiteSpace: isPristine ? 'pre' : 'pre-wrap',
                boxShadow: 'none',
                zIndex: 25,
              }}
            />
              <ObservedTextSelectionBorder
                targetRef={editableRef}
                fallbackWidth={Math.max(24, activeTextDraft.width * scale + 2)}
                fallbackHeight={activeTextDraft.height * scale}
                left={activeTextDraft.x * scale}
                top={activeTextDraft.y * scale}
                transform={activeTextDraft.angleDeg ? `rotate(${-activeTextDraft.angleDeg}deg)` : undefined}
                transformOrigin="0% 80%"
                zIndex={25}
                depsKey={`${block.id}|${activeTextDraft.fontSize}|${scale}|${activeTextDraft.align}|${activeTextDraft.width.toFixed(1)}|${activeTextDraft.height.toFixed(1)}`}
                onMoveStart={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  startDragMove(e.clientX, e.clientY, activeTextDraft.x, activeTextDraft.y);
                }}
                onResizeStart={startResizeBox}
              />
            </React.Fragment>
          );
        }

        const boxWidth = block.width * scale + 2;
        const boxHeight = block.height * scale + 2;

        return (
          <div
            key={block.id}
            role="button"
            tabIndex={0}
            data-text-edit-block="true"
            aria-label={`Edit text: ${(block.text || 'New text').slice(0, 40)}`}
            onMouseEnter={() => setHoveredId(block.id)}
            onMouseLeave={() => setHoveredId(null)}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              // Allow direct drag-to-move from hovered blocks when no dirty active box is pending commit
              const dirtyActive =
                activeBlock &&
                activeTextDraft &&
                hasTextDraftChanges(
                  activeBlock,
                  activeTextDraft,
                  editableRef.current?.innerText ?? activeTextDraft.newText
                );
              if (!dirtyActive && !getActiveTextEditActions() && !hasInFlightTextCommit()) {
                startDragMove(e.clientX, e.clientY, block.x, block.y, block);
              }
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (didDragBlockRef.current) {
                didDragBlockRef.current = false;
                return;
              }
              void (async () => {
                if (activeBlock && activeTextDraft) {
                  const liveText = editableRef.current?.innerText ?? activeTextDraft.newText;
                  if (hasTextDraftChanges(activeBlock, activeTextDraft, liveText)) {
                    pendingNextBlockRef.current = { x: block.x, y: block.y, text: block.text };
                    await runSerializedFlush(() => actionsRef.current?.flush() ?? Promise.resolve());
                    return;
                  }
                } else if (getActiveTextEditActions() || hasInFlightTextCommit()) {
                  await flushActiveTextEdit();
                }
                setNewBlock(null);
                startEditing(block);
              })();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') startEditing(block);
            }}
            style={{
              position: 'absolute',
              left: block.x * scale - 1,
              top: block.y * scale - 1,
              width: boxWidth,
              height: boxHeight,
              transform: block.angleDeg ? `rotate(${-block.angleDeg}deg)` : undefined,
              transformOrigin: '0% 80%',
              cursor: 'move',
              border: 'none',
              backgroundColor: 'transparent',
            }}
          >
            {isHovered && <TextSelectionBorder width={boxWidth} height={boxHeight} />}
          </div>
        );
      })}
    </div>
  );
};
