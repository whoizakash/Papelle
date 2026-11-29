import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { extractPageTextItems } from '../../engine/pdfjsClient';
import { mupdfClient } from '../../engine/mupdfClient';
import { registerEmbeddedFontInBrowser, stripSubsetPrefix } from '../../engine/fontMatcher';
import { groupTextItemsIntoBlocks } from '../../engine/textGrouper';
import { commitTextBlockEdit } from '../../engine/textEditor';
import { useAppStore } from '../../store/useAppStore';
import type { TextBlock } from '../../types/folio';
import { setActiveTextEditActions } from './textEditCallbacks';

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
    if (!val || list.includes(val)) return;
    list.push(val);
  };
  pushUnique(parts.cssFontFamily);
  pushUnique(parts.pdfJsFontName);
  pushUnique(parts.fontFamily);
  pushUnique('Inter');
  pushUnique('Liberation Sans');
  return `${list.map((f) => `"${f}"`).join(', ')}, sans-serif`;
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
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
  onRequestOcr?: (pageIndex: number) => void;
}

export const TextEditLayer: React.FC<TextEditLayerProps> = ({
  doc,
  pageIndex,
  widthPt,
  heightPt,
  scale,
  canvasRef,
  onRequestOcr,
}) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const activeTool = useAppStore((s) => s.activeTool);
  const customFonts = useAppStore((s) => s.customFonts);
  const ocrBlocks = useAppStore((s) => s.ocrBlocksByPage[pageIndex]);
  const activeTextDraft = useAppStore((s) => s.activeTextDraft);
  const setActiveTextDraft = useAppStore((s) => s.setActiveTextDraft);
  const setTextEditBusy = useAppStore((s) => s.setTextEditBusy);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [blocks, setBlocks] = useState<TextBlock[]>([]);
  const [newBlock, setNewBlock] = useState<TextBlock | null>(null);
  const [embeddedFonts, setEmbeddedFonts] = useState<Record<string, Uint8Array>>({});
  const [loaded, setLoaded] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const editableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setNewBlock(null);
    void Promise.all([
      extractPageTextItems(doc, pageIndex),
      pdfBytes ? mupdfClient.getPageFontHints(pdfBytes, pageIndex).catch(() => []) : Promise.resolve([]),
      pdfBytes ? mupdfClient.extractPageFonts(pdfBytes, pageIndex).catch(() => []) : Promise.resolve([]),
    ])
      .then(async ([items, hints, pageFonts]) => {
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
          let bestBaselineDist = Infinity;
          for (const h of hints) {
            const baselineDist = Math.abs(f - h.baselineY);
            if (baselineDist > Math.max(1.8, fs * 0.28)) continue;
            const overlapX = Math.min(itRight, h.x + h.w + 2) - Math.max(e, h.x - 2);
            if (overlapX <= 0) continue;
            if (baselineDist < bestBaselineDist) {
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
          'line'
        );
        setBlocks(grouped);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, pdfBytes, pageIndex, widthPt, heightPt, customFonts]);

  const allBlocks = useMemo(() => {
    const base = ocrBlocks && ocrBlocks.length > 0 ? ocrBlocks : blocks;
    return newBlock ? [...base, newBlock] : base;
  }, [blocks, ocrBlocks, newBlock]);

  const activeBlock = useMemo(() => {
    if (!activeTextDraft || activeTextDraft.pageIndex !== pageIndex) return null;
    return allBlocks.find((b) => b.id === activeTextDraft.blockId) ?? null;
  }, [activeTextDraft, allBlocks, pageIndex]);

  const actionsRef = useRef<{
    commit: () => Promise<void>;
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
      if (editableRef.current.innerText !== activeTextDraft?.newText) {
        editableRef.current.innerText = activeTextDraft?.newText ?? activeBlock.text;
      }
      editableRef.current.focus();
    }
  }, [activeBlock?.id]);

  useEffect(() => {
    if (!activeBlock || activeTool !== 'edit-text') return;
    setActiveTextEditActions({
      commit: () => actionsRef.current?.commit() ?? Promise.resolve(),
      duplicate: () => actionsRef.current?.duplicate() ?? Promise.resolve(),
      deleteLine: () => actionsRef.current?.deleteLine() ?? Promise.resolve(),
      makeLink: () => actionsRef.current?.makeLink() ?? Promise.resolve(),
      cancel: () => actionsRef.current?.cancel(),
    });
    return () => setActiveTextEditActions(null);
  }, [activeBlock?.id, activeTool]);

  if (activeTool !== 'edit-text') return null;

  const startEditing = (block: TextBlock) => {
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

  // Sejda UX: clicking blank page area adds a brand-new text box right where clicked
  const handleBlankAreaClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (activeBlock) {
      setActiveTextDraft(null);
      setNewBlock(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(12, Math.min(widthPt - 80, (e.clientX - rect.left) / scale));
    const clickY = Math.max(12, Math.min(heightPt - 24, (e.clientY - rect.top) / scale - 7));
    const fresh: TextBlock = {
      id: `new-p${pageIndex}-${Date.now()}`,
      pageIndex,
      lines: [
        {
          id: `new-line-${Date.now()}`,
          items: [],
          text: 'Type here',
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
      text: 'Type here',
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
    setNewBlock(fresh);
    startEditing(fresh);
  };

  const handleCommit = async () => {
    if (!pdfBytes || !activeBlock || !activeTextDraft || committing) return;
    setCommitting(true);
    try {
      const nextBytes = await commitTextBlockEdit(
        pdfBytes,
        activeBlock,
        activeTextDraft,
        customFonts,
        embeddedFonts
      );
      setNewBlock(null);
      await applyDocumentEdit(activeBlock.isNew ? 'Add text' : 'Edit text', nextBytes);
      showToast(activeBlock.isNew ? 'Text added' : 'Text updated');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update text';
      showToast(msg);
    } finally {
      setCommitting(false);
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
    const url = window.prompt('Enter URL (https://...) or #page=2:', 'https://');
    if (!url) return;
    setCommitting(true);
    try {
      const nextBytes = await mupdfClient.createAnnotation({
        bytes: pdfBytes,
        pageIndex,
        annotType: 'Link',
        rect: [activeBlock.x, activeBlock.y, activeBlock.x + activeBlock.width, activeBlock.y + activeBlock.height],
        color: [0, 0.48, 1],
        uri: url,
      });
      await applyDocumentEdit('Add link to text', nextBytes);
      showToast('Link added');
    } finally {
      setCommitting(false);
    }
  };

  actionsRef.current = {
    commit: handleCommit,
    duplicate: handleDuplicateLine,
    deleteLine: handleDeleteLine,
    makeLink: handleMakeLink,
    cancel: () => {
      setActiveTextDraft(null);
      setNewBlock(null);
    },
  };

  return (
    <div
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
          const formatChanged =
            activeTextDraft.fontFamily !== block.fontFamily ||
            Math.abs(activeTextDraft.fontSize - block.fontSize) > 0.05 ||
            activeTextDraft.fontWeight !== block.fontWeight ||
            activeTextDraft.isItalic !== block.isItalic ||
            activeTextDraft.isUnderline !== Boolean(block.isUnderline) ||
            activeTextDraft.color.toLowerCase() !== block.color.toLowerCase() ||
            Math.abs(activeTextDraft.lineHeight - block.lineHeight) > 0.01 ||
            activeTextDraft.align !== block.align ||
            Math.abs(activeTextDraft.letterSpacing - block.letterSpacing) > 0.05;
          const cssTrack = (activeTextDraft.letterSpacing + (calibratedSpacingRef.current ?? 0)) * scale;
          const isPristine =
            !block.isNew &&
            !formatChanged &&
            activeTextDraft.newText === activeTextDraft.originalText;

          return (
            <div
              key={`${block.id}-editing`}
              ref={editableRef}
              contentEditable
              suppressContentEditableWarning
              dir={activeTextDraft.dir}
              aria-label="Edit PDF text block"
              onClick={(e) => e.stopPropagation()}
              onInput={(e) => {
                setActiveTextDraft({
                  ...activeTextDraft,
                  newText: e.currentTarget.innerText,
                });
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleCommit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setActiveTextDraft(null);
                  setNewBlock(null);
                }
              }}
              style={{
                position: 'absolute',
                left: activeTextDraft.x * scale,
                top: activeTextDraft.y * scale,
                minWidth: Math.max(24, activeTextDraft.width * scale + 2),
                maxWidth: Math.max(activeTextDraft.width * scale + 24, (widthPt - activeTextDraft.x - 16) * scale),
                minHeight: activeTextDraft.height * scale,
                fontFamily: editFontStack,
                fontSize: activeTextDraft.fontSize * scale,
                fontWeight: activeTextDraft.fontWeight,
                fontStyle: activeTextDraft.isItalic ? 'italic' : 'normal',
                textDecoration: activeTextDraft.isUnderline ? 'underline' : 'none',
                lineHeight: 1.12,
                letterSpacing: cssTrack,
                color: isPristine ? 'transparent' : activeTextDraft.color,
                caretColor: activeTextDraft.color || '#007AFF',
                textAlign: activeTextDraft.align,
                transform: activeTextDraft.angleDeg ? `rotate(${-activeTextDraft.angleDeg}deg)` : undefined,
                transformOrigin: '0% 80%',
                backgroundColor: isPristine
                  ? 'transparent'
                  : activeTextDraft.bgColor || block.bgColor || '#FFFFFF',
                outline: '1.5px dashed rgba(0, 122, 255, 0.85)',
                borderRadius: '2px',
                padding: '0',
                whiteSpace: isPristine ? 'pre' : 'pre-wrap',
                boxShadow: 'none',
                zIndex: 25,
              }}
            />
          );
        }

        return (
          <div
            key={block.id}
            role="button"
            tabIndex={0}
            aria-label={`Edit text: ${block.text.slice(0, 40)}`}
            onMouseEnter={() => setHoveredId(block.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={(e) => {
              e.stopPropagation();
              setNewBlock(null);
              startEditing(block);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') startEditing(block);
            }}
            style={{
              position: 'absolute',
              left: block.x * scale - 1,
              top: block.y * scale - 1,
              width: block.width * scale + 2,
              height: block.height * scale + 2,
              transform: block.angleDeg ? `rotate(${-block.angleDeg}deg)` : undefined,
              transformOrigin: '0% 80%',
              borderRadius: '2px',
              cursor: 'text',
              border: isHovered ? '1.5px dashed rgba(0, 122, 255, 0.85)' : '1.5px dashed transparent',
              backgroundColor: 'transparent',
              transition: 'border-color 90ms ease',
            }}
          />
        );
      })}
    </div>
  );
};
