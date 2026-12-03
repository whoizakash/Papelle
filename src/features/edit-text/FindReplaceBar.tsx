import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { IconButton, PillButton, SPRING_CONFIG } from '../../components/AppleUI';
import { extractPageTextItems } from '../../engine/pdfjsClient';
import { mupdfClient } from '../../engine/mupdfClient';
import { stripSubsetPrefix } from '../../engine/fontMatcher';
import { groupTextItemsIntoBlocks } from '../../engine/textGrouper';
import { commitTextBlockEdit } from '../../engine/textEditor';
import { useAppStore } from '../../store/useAppStore';
import type { TextBlock } from '../../types/papelle';

interface FindMatch {
  pageIndex: number;
  block: TextBlock;
  preview: string;
}

interface FindReplaceBarProps {
  onJumpToPage: (pageIndex: number) => void;
}

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({ onJumpToPage }) => {
  const searchOpen = useAppStore((s) => s.searchOpen);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const pdfDoc = useAppStore((s) => s.pdfDoc);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const customFonts = useAppStore((s) => s.customFonts);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [matches, setMatches] = useState<FindMatch[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [busy, setBusy] = useState(false);

  const buildRegex = (q: string) => {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = wholeWord ? `\\b${escaped}\\b` : escaped;
    return new RegExp(pattern, matchCase ? 'g' : 'gi');
  };

  const runSearch = async () => {
    if (!pdfDoc || !query.trim()) {
      setMatches([]);
      return;
    }
    const regex = buildRegex(query);
    const found: FindMatch[] = [];
    for (let p = 0; p < pagesMeta.length; p++) {
      const [items, hints] = await Promise.all([
        extractPageTextItems(pdfDoc, p),
        pdfBytes ? mupdfClient.getPageFontHints(pdfBytes, p).catch(() => []) : Promise.resolve([]),
      ]);
      const enriched = items.map((it) => {
        const [, , , , e, f] = it.transform;
        const fs = Math.hypot(it.transform[0], it.transform[1]) || it.height || 12;
        const topY = pagesMeta[p].heightPt - f - fs * 0.85;
        const match = hints.find(
          (h) => e + it.width >= h.x - 4 && e <= h.x + h.w + 4 && topY + fs >= h.y - 4 && topY <= h.y + h.h + 4
        );
        return match
          ? {
              ...it,
              fontName: match.fontName || it.fontName,
              fontFamily: match.fontName || it.fontFamily,
              embeddedFontKey: stripSubsetPrefix(match.fontName),
              fontWeight: match.bold ? 700 : 400,
              isItalic: match.italic,
              isSerif: match.isSerif,
              isMonospace: match.isMono,
              letterSpacing: match.letterSpacing ?? 0,
              exactBaselineY: match.baselineY,
              exactFontSize: match.fontSize || undefined,
              color: match.color || it.color,
            }
          : it;
      });
      const blocks = groupTextItemsIntoBlocks(
        enriched,
        p,
        pagesMeta[p].widthPt,
        pagesMeta[p].heightPt,
        customFonts,
        'line'
      );
      for (const blk of blocks) {
        regex.lastIndex = 0;
        if (regex.test(blk.text)) {
          found.push({
            pageIndex: p,
            block: blk,
            preview: blk.text.replace(/\s+/g, ' ').slice(0, 80),
          });
        }
      }
    }
    setMatches(found);
    setActiveIdx(0);
    if (found.length > 0) {
      onJumpToPage(found[0].pageIndex);
    }
  };

  const replaceCurrent = async () => {
    if (!pdfBytes || matches.length === 0) return;
    const m = matches[activeIdx];
    if (!m) return;
    setBusy(true);
    try {
      const regex = buildRegex(query);
      const nextText = m.block.text.replace(regex, replacement);
      const pageFonts = await mupdfClient.extractPageFonts(pdfBytes, m.pageIndex).catch(() => []);
      const embMap: Record<string, Uint8Array> = {};
      for (const pf of pageFonts) embMap[pf.cleanName] = pf.bytes;

      const nextBytes = await commitTextBlockEdit(
        pdfBytes,
        m.block,
        {
          blockId: m.block.id,
          pageIndex: m.pageIndex,
          originalText: m.block.text,
          newText: nextText,
          x: m.block.x,
          y: m.block.y,
          width: m.block.width,
          height: m.block.height,
          fontSize: m.block.fontSize,
          lineHeight: m.block.lineHeight,
          fontFamily: m.block.fontFamily,
          embeddedFontKey: m.block.embeddedFontKey,
          standard14Font: m.block.standard14Font,
          fontWeight: m.block.fontWeight,
          isItalic: m.block.isItalic,
          isUnderline: false,
          color: m.block.color,
          align: m.block.align,
          letterSpacing: m.block.letterSpacing,
          angleDeg: m.block.angleDeg,
          dir: m.block.dir,
        },
        customFonts,
        embMap
      );
      await applyDocumentEdit(`Replace "${query}"`, nextBytes);
      showToast('Replaced match');
      setTimeout(() => void runSearch(), 150);
    } finally {
      setBusy(false);
    }
  };

  const replaceAll = async () => {
    if (!pdfBytes || !pdfDoc || matches.length === 0) return;
    setBusy(true);
    try {
      let currentBytes = pdfBytes;
      const regex = buildRegex(query);
      let count = 0;

      for (let p = 0; p < pagesMeta.length; p++) {
        const [items, hints, pageFonts] = await Promise.all([
          extractPageTextItems(pdfDoc, p),
          mupdfClient.getPageFontHints(currentBytes, p).catch(() => []),
          mupdfClient.extractPageFonts(currentBytes, p).catch(() => []),
        ]);
        const embMap: Record<string, Uint8Array> = {};
        for (const pf of pageFonts) embMap[pf.cleanName] = pf.bytes;

        const enriched = items.map((it) => {
          const [, , , , e, f] = it.transform;
          const fs = Math.hypot(it.transform[0], it.transform[1]) || it.height || 12;
          const topY = pagesMeta[p].heightPt - f - fs * 0.85;
          const match = hints.find(
            (h) => e + it.width >= h.x - 4 && e <= h.x + h.w + 4 && topY + fs >= h.y - 4 && topY <= h.y + h.h + 4
          );
          return match
            ? {
                ...it,
                fontName: match.fontName || it.fontName,
                fontFamily: match.fontName || it.fontFamily,
                embeddedFontKey: stripSubsetPrefix(match.fontName),
                fontWeight: match.bold ? 700 : 400,
                isItalic: match.italic,
                isSerif: match.isSerif,
                isMonospace: match.isMono,
                letterSpacing: match.letterSpacing ?? 0,
                exactBaselineY: match.baselineY,
                exactFontSize: match.fontSize || undefined,
                color: match.color || it.color,
              }
            : it;
        });
        const blocks = groupTextItemsIntoBlocks(
          enriched,
          p,
          pagesMeta[p].widthPt,
          pagesMeta[p].heightPt,
          customFonts,
          'line'
        );
        for (const blk of blocks) {
          regex.lastIndex = 0;
          if (!regex.test(blk.text)) continue;
          const nextText = blk.text.replace(regex, replacement);
          currentBytes = await commitTextBlockEdit(
            currentBytes,
            blk,
            {
              blockId: blk.id,
              pageIndex: p,
              originalText: blk.text,
              newText: nextText,
              x: blk.x,
              y: blk.y,
              width: blk.width,
              height: blk.height,
              fontSize: blk.fontSize,
              lineHeight: blk.lineHeight,
              fontFamily: blk.fontFamily,
              embeddedFontKey: blk.embeddedFontKey,
              standard14Font: blk.standard14Font,
              fontWeight: blk.fontWeight,
              isItalic: blk.isItalic,
              isUnderline: false,
              color: blk.color,
              align: blk.align,
              letterSpacing: blk.letterSpacing,
              angleDeg: blk.angleDeg,
              dir: blk.dir,
            },
            customFonts,
            embMap
          );
          count++;
        }
      }
      if (count > 0) {
        await applyDocumentEdit(`Replace all "${query}" (${count})`, currentBytes);
        showToast(`Replaced across ${count} text block(s)`);
        setMatches([]);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {searchOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={SPRING_CONFIG}
          className="glass-popover no-print fixed top-[64px] right-4 z-40 flex w-[340px] flex-col gap-2.5 rounded-[18px] p-3.5 text-[12.5px]"
          role="dialog"
          aria-label="Find and Replace"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold">Find &amp; Replace</span>
            <IconButton icon="close" label="Close search" size={14} onClick={() => setSearchOpen(false)} />
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Find text…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runSearch();
              }}
              className="flex-1 rounded-lg px-2.5 py-1.5 focus-ring"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
            <PillButton size="sm" onClick={() => void runSearch()}>Find</PillButton>
          </div>

          <input
            type="text"
            placeholder="Replace with…"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            className="rounded-lg px-2.5 py-1.5 focus-ring"
            style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
          />

          <div className="flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />
              Case
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} />
              Whole word
            </label>
            <span className="tabular-nums">
              {matches.length > 0 ? `${activeIdx + 1} / ${matches.length}` : '0 matches'}
            </span>
          </div>

          {matches[activeIdx] && (
            <div
              className="rounded-lg px-2.5 py-1.5 text-[11.5px] truncate"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--text-primary)' }}
            >
              p.{matches[activeIdx].pageIndex + 1}: {matches[activeIdx].preview}
            </div>
          )}

          <div className="flex items-center justify-between pt-1 hairline-t">
            <div className="flex gap-1">
              <IconButton
                icon="chevron-left"
                label="Previous match"
                size={14}
                disabled={matches.length === 0}
                onClick={() => {
                  const prev = (activeIdx - 1 + matches.length) % matches.length;
                  setActiveIdx(prev);
                  onJumpToPage(matches[prev].pageIndex);
                }}
              />
              <IconButton
                icon="chevron-right"
                label="Next match"
                size={14}
                disabled={matches.length === 0}
                onClick={() => {
                  const next = (activeIdx + 1) % matches.length;
                  setActiveIdx(next);
                  onJumpToPage(matches[next].pageIndex);
                }}
              />
            </div>
            <div className="flex gap-1.5">
              <PillButton size="sm" disabled={busy || matches.length === 0} onClick={() => void replaceCurrent()}>
                Replace
              </PillButton>
              <PillButton size="sm" variant="primary" disabled={busy || matches.length === 0} onClick={() => void replaceAll()}>
                Replace All
              </PillButton>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
