import type { CustomFontEntry, RawTextItem, TextBlock, TextLine } from '../types/folio';
import { matchPdfFont } from './fontMatcher';

const RTL_REGEX = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

export function normalizeLigatures(str: string): string {
  return str
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/\uFB05/g, 'st')
    .replace(/\uFB06/g, 'st');
}

interface PositionedItem {
  raw: RawTextItem;
  x: number; // left edge in top-down pts
  topY: number; // top edge in top-down pts
  baselineY: number; // PDF bottom-up baseline Y
  width: number;
  height: number;
  fontSize: number;
  angleDeg: number;
}

function toPositionedItem(raw: RawTextItem, pageHeightPt: number): PositionedItem {
  const [a, b, c, d, e, f] = raw.transform;
  const fontSize = raw.exactFontSize || Math.max(4, Math.hypot(a, b) || Math.hypot(c, d) || raw.height || 12);
  const angleRad = Math.atan2(b, a);
  const angleDeg = Math.round((angleRad * 180) / Math.PI * 10) / 10;
  const height = Math.max(fontSize, raw.height || fontSize);
  const width = Math.max(1, raw.width || raw.str.length * fontSize * 0.45);
  const baselineY = raw.exactBaselineY ?? f;
  const topY = pageHeightPt - baselineY - fontSize * 0.88;

  return {
    raw,
    x: e,
    topY,
    baselineY,
    width,
    height,
    fontSize,
    angleDeg,
  };
}

function angleDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

export function groupTextItemsIntoBlocks(
  rawItems: RawTextItem[],
  pageIndex: number,
  pageWidthPt: number,
  pageHeightPt: number,
  customFonts: CustomFontEntry[] = [],
  mode: 'line' | 'paragraph' = 'paragraph'
): TextBlock[] {
  if (rawItems.length === 0) return [];

  const positioned = rawItems
    .filter((r) => r.str.trim().length > 0)
    .map((r) => toPositionedItem(r, pageHeightPt));

  if (positioned.length === 0) return [];

  // 1. Group into logical lines
  // Sort roughly top-to-bottom (descending baselineY for standard horizontal, or by reading order)
  const sorted = [...positioned].sort((p1, p2) => {
    const dy = p2.baselineY - p1.baselineY;
    if (Math.abs(dy) > Math.min(p1.fontSize, p2.fontSize) * 0.35) {
      return dy;
    }
    return p1.x - p2.x;
  });

  const lineGroups: PositionedItem[][] = [];

  for (const item of sorted) {
    let placed = false;
    for (let i = lineGroups.length - 1; i >= 0; i--) {
      const group = lineGroups[i];
      const anchor = group[group.length - 1];
      if (angleDiff(anchor.angleDeg, item.angleDeg) > 2.5) continue;

      const avgFs = Math.max(anchor.fontSize, item.fontSize);
      const minFs = Math.min(anchor.fontSize, item.fontSize);
      const baselineClose = Math.abs(anchor.baselineY - item.baselineY) <= Math.max(1.2, minFs * 0.28);
      if (!baselineClose) continue;

      // Column separation check & wrap check: do not merge items separated by a wide gap or wrapped to the left on a shifted baseline
      const rightEdge = Math.max(...group.map((g) => g.x + g.width));
      const leftEdge = Math.min(...group.map((g) => g.x));
      if (Math.abs(anchor.baselineY - item.baselineY) > minFs * 0.12 && item.x + item.width <= rightEdge - minFs * 0.2) {
        continue;
      }
      const gap = item.x >= rightEdge ? item.x - rightEdge : leftEdge - (item.x + item.width);
      if (gap > avgFs * 2.4) continue;

      // Preserve inline style boundaries (bold/italic/color/font/size) so editing never overwrites style
      const sizeDelta = Math.abs(anchor.fontSize - item.fontSize) / Math.max(1, avgFs);
      if (sizeDelta > 0.1) continue;
      if ((anchor.raw.fontWeight ?? 400) !== (item.raw.fontWeight ?? 400)) continue;
      if (Boolean(anchor.raw.isItalic) !== Boolean(item.raw.isItalic)) continue;
      if ((anchor.raw.color || '#000000') !== (item.raw.color || '#000000')) continue;
      if (anchor.raw.fontName !== item.raw.fontName && gap >= minFs * 0.35) continue;

      group.push(item);
      placed = true;
      break;
    }
    if (!placed) {
      lineGroups.push([item]);
    }
  }

  // Convert each line group into a TextLine
  const lines: TextLine[] = lineGroups.map((group, lineIdx) => {
    const ordered = [...group].sort((a, b) => a.x - b.x);
    let lineText = '';
    for (let i = 0; i < ordered.length; i++) {
      const cur = ordered[i];
      const normalizedStr = normalizeLigatures(cur.raw.str);
      if (i > 0) {
        const prev = ordered[i - 1];
        const gap = cur.x - (prev.x + prev.width);
        if (gap > cur.fontSize * 0.18 && !lineText.endsWith(' ') && !normalizedStr.startsWith(' ')) {
          lineText += ' ';
        }
      }
      lineText += normalizedStr;
    }

    // Dominant style from widest item
    const dominant = ordered.reduce((best, cur) => (cur.width > best.width ? cur : best), ordered[0]);
    const match = matchPdfFont(dominant.raw.fontName, {
      resolvedFamily: dominant.raw.fontFamily,
      weight: dominant.raw.fontWeight,
      isItalic: dominant.raw.isItalic,
      isMonospace: dominant.raw.isMonospace,
      isSerif: dominant.raw.isSerif,
      customFonts,
      hasEmbeddedMatch: Boolean(dominant.raw.embeddedFontKey),
    });

    const minX = Math.min(...ordered.map((o) => o.x));
    const maxX = Math.max(...ordered.map((o) => o.x + o.width));
    const minY = Math.min(...ordered.map((o) => o.topY));
    const maxY = Math.max(...ordered.map((o) => o.topY + o.height));

    const hasRtl = ordered.some((o) => o.raw.dir === 'rtl') || RTL_REGEX.test(lineText);

    return {
      id: `p${pageIndex}-line-${lineIdx}`,
      items: ordered.map((o) => o.raw),
      text: lineText.trimEnd(),
      x: minX,
      y: minY,
      baselineY: dominant.baselineY,
      width: Math.max(8, maxX - minX),
      height: Math.max(dominant.fontSize, maxY - minY),
      fontSize: dominant.fontSize,
      fontFamily: match.matchedFamily,
      matchedFont: match.matchedFamily,
      embeddedFontKey: dominant.raw.embeddedFontKey,
      standard14Font: dominant.raw.standard14Font ?? match.standard14Font,
      cssFontFamily: dominant.raw.cssFontFamily ?? (match.cssFamily.includes('Inter') ? 'Inter' : undefined),
      pdfJsFontName: dominant.raw.pdfJsFontName ?? dominant.raw.fontName,
      isSubstituted: match.isSubstituted,
      fontWeight: match.weight,
      isItalic: match.isItalic,
      color: dominant.raw.color || '#000000',
      letterSpacing: dominant.raw.letterSpacing ?? 0,
      angleDeg: dominant.angleDeg,
      dir: hasRtl ? 'rtl' : 'ltr',
    };
  });

  // 2. Group adjacent lines into paragraphs (or keep tight individual lines in 'line' mode)
  const blocks: TextLine[][] = [];
  for (const line of lines) {
    if (!line.text.trim()) continue;
    if (mode === 'line') {
      blocks.push([line]);
      continue;
    }
    let merged = false;
    for (let i = blocks.length - 1; i >= 0; i--) {
      const blk = blocks[i];
      const prev = blk[blk.length - 1];

      if (angleDiff(prev.angleDeg, line.angleDeg) > 2.5) continue;
      if (Math.abs(line.angleDeg) > 10) continue; // Keep rotated stamps/watermarks independent

      const sizeRatio = Math.max(prev.fontSize, line.fontSize) / Math.max(1, Math.min(prev.fontSize, line.fontSize));
      if (sizeRatio > 1.15) continue;

      if (
        prev.fontFamily !== line.fontFamily ||
        prev.fontWeight !== line.fontWeight ||
        prev.isItalic !== line.isItalic ||
        prev.embeddedFontKey !== line.embeddedFontKey
      ) {
        continue;
      }
      if (prev.color !== line.color) continue;

      const verticalGap = prev.baselineY - line.baselineY;
      if (verticalGap <= 0 || verticalGap > prev.fontSize * 1.95) continue;

      // Column / horizontal overlap check
      const blkLeft = Math.min(...blk.map((l) => l.x));
      const blkRight = Math.max(...blk.map((l) => l.x + l.width));
      const horizontalOverlap = Math.min(blkRight, line.x + line.width) - Math.max(blkLeft, line.x);
      const alignedLeft = Math.abs(blkLeft - line.x) <= prev.fontSize * 1.5;
      const alignedCenter = Math.abs((blkLeft + blkRight) / 2 - (line.x + line.width / 2)) <= prev.fontSize * 1.5;

      if (horizontalOverlap <= 0 && !alignedLeft && !alignedCenter) continue;

      blk.push(line);
      merged = true;
      break;
    }
    if (!merged) {
      blocks.push([line]);
    }
  }

  return blocks.map((blkLines, bIdx) => {
    const first = blkLines[0];
    const minX = Math.min(...blkLines.map((l) => l.x));
    const maxX = Math.max(...blkLines.map((l) => l.x + l.width));
    const minY = Math.min(...blkLines.map((l) => l.y));
    const maxY = Math.max(...blkLines.map((l) => l.y + l.height));

    let lineHeight = 1.25;
    if (blkLines.length > 1) {
      const diffs: number[] = [];
      for (let i = 1; i < blkLines.length; i++) {
        diffs.push(blkLines[i - 1].baselineY - blkLines[i].baselineY);
      }
      const avgGap = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      lineHeight = Math.max(1.0, Math.min(2.2, avgGap / Math.max(1, first.fontSize)));
    }

    // Infer alignment
    let align: 'left' | 'center' | 'right' = 'left';
    if (blkLines.length > 1) {
      const leftSpread = Math.max(...blkLines.map((l) => l.x)) - Math.min(...blkLines.map((l) => l.x));
      const rightSpread =
        Math.max(...blkLines.map((l) => l.x + l.width)) -
        Math.min(...blkLines.map((l) => l.x + l.width));
      const centerSpread =
        Math.max(...blkLines.map((l) => l.x + l.width / 2)) -
        Math.min(...blkLines.map((l) => l.x + l.width / 2));
      if (centerSpread < leftSpread && centerSpread < rightSpread && centerSpread < 6) {
        align = 'center';
      } else if (rightSpread < leftSpread && rightSpread < 6) {
        align = 'right';
      }
    } else if (Math.abs(minX + (maxX - minX) / 2 - pageWidthPt / 2) < 18 && maxX - minX < pageWidthPt * 0.75) {
      // Single centered line heuristic stays left unless clearly centered
      align = 'left';
    }

    return {
      id: `p${pageIndex}-blk-${bIdx}`,
      pageIndex,
      lines: blkLines,
      text: blkLines.map((l) => l.text).join('\n'),
      x: minX,
      y: minY,
      width: Math.max(16, maxX - minX),
      height: Math.max(first.fontSize, maxY - minY),
      fontSize: first.fontSize,
      lineHeight: Math.round(lineHeight * 100) / 100,
      fontFamily: first.fontFamily,
      matchedFont: first.matchedFont,
      embeddedFontKey: first.embeddedFontKey,
      standard14Font: first.standard14Font,
      cssFontFamily: first.cssFontFamily,
      pdfJsFontName: first.pdfJsFontName,
      isSubstituted: first.isSubstituted,
      fontWeight: first.fontWeight,
      isItalic: first.isItalic,
      color: first.color,
      letterSpacing: first.letterSpacing,
      align,
      angleDeg: first.angleDeg,
      dir: first.dir,
    };
  });
}
