import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { CustomFontEntry, TextBlock, TextEditDraft } from '../types/papelle';
import { canEmbedTtfForText, loadBundledFontBytes } from './fontMatcher';
import { mupdfClient } from './mupdfClient';

export function hexToRgbColor(hex: string) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return rgb(0, 0, 0);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(
    Number.isNaN(r) ? 0 : r,
    Number.isNaN(g) ? 0 : g,
    Number.isNaN(b) ? 0 : b
  );
}

function createCharFontPicker(
  primaryFont: PDFFont,
  primaryRawBytes: Uint8Array | undefined,
  fallbackFont: PDFFont | null
) {
  let fkFont: ReturnType<typeof fontkit.create> | null = null;
  if (primaryRawBytes) {
    try {
      fkFont = fontkit.create(primaryRawBytes as Parameters<typeof fontkit.create>[0]);
    } catch {
      fkFont = null;
    }
  }

  return (ch: string): PDFFont => {
    if (!fkFont || !fallbackFont) return primaryFont;
    const cp = ch.codePointAt(0);
    if (cp === undefined) return primaryFont;
    try {
      if (fkFont.hasGlyphForCodePoint(cp)) return primaryFont;
    } catch {
      // fall through
    }
    return fallbackFont;
  };
}

function measureTextHybrid(
  pickFont: (ch: string) => PDFFont,
  text: string,
  size: number,
  letterSpacing: number
): number {
  if (!text) return 0;
  let total = 0;
  let i = 0;
  for (const ch of text) {
    const f = pickFont(ch);
    try {
      total += f.widthOfTextAtSize(ch, size);
    } catch {
      total += size * 0.5;
    }
    if (i > 0) total += letterSpacing;
    i++;
  }
  return total;
}

export function wrapTextToWidth(
  font: PDFFont,
  text: string,
  size: number,
  maxWidth: number,
  letterSpacing: number,
  pickFont?: (ch: string) => PDFFont
): string[] {
  const picker = pickFont ?? (() => font);
  const paragraphs = text.split(/\r?\n/);
  const outLines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      outLines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const candidate = current + token;
      const w = measureTextHybrid(picker, candidate.trimEnd(), size, letterSpacing);
      if (current.trim().length > 0 && w > maxWidth + 2) {
        outLines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current.length > 0) {
      outLines.push(current.trimEnd());
    }
  }
  return outLines.length > 0 ? outLines : [''];
}

function drawLineHybrid(
  page: ReturnType<PDFDocument['getPages']>[number],
  primaryFont: PDFFont,
  pickFont: (ch: string) => PDFFont,
  hasFallback: boolean,
  line: string,
  x: number,
  y: number,
  size: number,
  color: ReturnType<typeof rgb>,
  letterSpacing: number,
  angleDeg: number
) {
  if (!line) return;
  const rad = (angleDeg * Math.PI) / 180;

  // Fast path: uniform font and zero extra letter spacing
  if (!hasFallback && Math.abs(letterSpacing) < 0.05) {
    page.drawText(line, {
      x,
      y,
      size,
      font: primaryFont,
      color,
      rotate: angleDeg ? degrees(angleDeg) : undefined,
    });
    return;
  }

  let cursor = 0;
  for (const ch of line) {
    const f = pickFont(ch);
    const cx = x + cursor * Math.cos(rad);
    const cy = y + cursor * Math.sin(rad);
    try {
      page.drawText(ch, {
        x: cx,
        y: cy,
        size,
        font: f,
        color,
        rotate: angleDeg ? degrees(angleDeg) : undefined,
      });
    } catch {
      page.drawText('?', {
        x: cx,
        y: cy,
        size,
        font: primaryFont,
        color,
        rotate: angleDeg ? degrees(angleDeg) : undefined,
      });
    }
    let charW = size * 0.5;
    try {
      charW = f.widthOfTextAtSize(ch, size);
    } catch {
      // fallback width
    }
    cursor += charW + letterSpacing;
  }
}

export async function commitTextBlockEdit(
  pdfBytes: Uint8Array,
  block: TextBlock,
  draft: TextEditDraft,
  customFonts: CustomFontEntry[],
  embeddedPageFonts?: Record<string, Uint8Array>
): Promise<Uint8Array> {
  let workingBytes = pdfBytes;

  // Step 1: Remove original text cleanly via MuPDF redaction (or cover for OCR scanned pages)
  if (!block.isOcr && !block.isNew) {
    const lineRects: [number, number, number, number][] = block.lines.map((l) => [
      Math.max(0, l.x - 0.25),
      Math.max(0, l.y - 0.25),
      l.x + l.width + 0.35,
      l.y + l.height + 0.35,
    ]);
    workingBytes = await mupdfClient.redactRects(workingBytes, block.pageIndex, lineRects, false);
  }

  // Step 2: Insert replacement text with exact font, baseline, spacing, color, and alignment
  const doc = await PDFDocument.load(workingBytes);
  doc.registerFontkit(fontkit);

  const keptOriginalStyle =
    draft.fontFamily === block.fontFamily &&
    draft.fontWeight === block.fontWeight &&
    draft.isItalic === block.isItalic;

  let primaryFont: PDFFont | null = null;
  let primaryRawBytes: Uint8Array | undefined;
  let fallbackFont: PDFFont | null = null;

  const candidateEmb =
    keptOriginalStyle && draft.embeddedFontKey && embeddedPageFonts
      ? embeddedPageFonts[draft.embeddedFontKey]
      : undefined;

  // Use the PDF's own embedded font (repaired with /ToUnicode cmap if subsetted) whenever at least 1 glyph matches
  if (candidateEmb && canEmbedTtfForText(candidateEmb, ' ')) {
    try {
      primaryFont = await doc.embedFont(candidateEmb, { subset: true });
      primaryRawBytes = candidateEmb;
      // If any character in newText isn't covered by the subset, load matched fallback font ONLY for those glyphs
      if (!canEmbedTtfForText(candidateEmb, draft.newText)) {
        const fbBytes = await loadBundledFontBytes(
          draft.fontFamily,
          draft.fontWeight,
          draft.isItalic,
          customFonts
        );
        fallbackFont = await doc.embedFont(fbBytes, { subset: true });
      }
    } catch {
      primaryFont = null;
      primaryRawBytes = undefined;
      fallbackFont = null;
    }
  } else if (candidateEmb) {
    // Check if candidateEmb has at least some glyphs of newText (even if space wasn't in subset)
    const sampleChar = [...draft.newText].find((ch) => ch.trim() && canEmbedTtfForText(candidateEmb, ch));
    if (sampleChar) {
      try {
        primaryFont = await doc.embedFont(candidateEmb, { subset: true });
        primaryRawBytes = candidateEmb;
        if (!canEmbedTtfForText(candidateEmb, draft.newText)) {
          const fbBytes = await loadBundledFontBytes(
            draft.fontFamily,
            draft.fontWeight,
            draft.isItalic,
            customFonts
          );
          fallbackFont = await doc.embedFont(fbBytes, { subset: true });
        }
      } catch {
        primaryFont = null;
        primaryRawBytes = undefined;
        fallbackFont = null;
      }
    }
  }

  if (
    !primaryFont &&
    keptOriginalStyle &&
    draft.standard14Font &&
    draft.standard14Font in StandardFonts &&
    /^[\u0020-\u00FF\r\n\t]*$/.test(draft.newText)
  ) {
    primaryFont = await doc.embedFont(StandardFonts[draft.standard14Font as keyof typeof StandardFonts]);
  }

  if (!primaryFont) {
    const fontBytes = await loadBundledFontBytes(
      draft.fontFamily,
      draft.fontWeight,
      draft.isItalic,
      customFonts
    );
    primaryFont = await doc.embedFont(fontBytes, { subset: true });
  }

  const page = doc.getPages()[block.pageIndex];
  if (!page) {
    throw new Error(`Page ${block.pageIndex + 1} not found`);
  }

  const cropBox = page.getCropBox();
  const pageHeight = cropBox.height || page.getSize().height;

  if (block.isOcr) {
    const bgHex = block.bgColor || '#FFFFFF';
    page.drawRectangle({
      x: Math.max(cropBox.x, cropBox.x + block.x - 1.5),
      y: Math.max(cropBox.y, cropBox.y + pageHeight - (block.y + block.height) - 1.5),
      width: block.width + 3,
      height: block.height + 3,
      color: hexToRgbColor(bgHex),
    });
  }

  const trimmedNew = draft.newText;
  if (!trimmedNew.trim()) {
    return new Uint8Array(await doc.save());
  }

  const pickFont = createCharFontPicker(primaryFont, primaryRawBytes, fallbackFont);
  const widthResized = Boolean(draft.boxResized) || Math.abs(draft.width - block.width) > 2;
  const isSingleLine = !widthResized && block.lines.length === 1 && !trimmedNew.includes('\n');
  const wrapWidth = isSingleLine
    ? Math.max(block.width, (cropBox.width || page.getWidth()) - draft.x - 24)
    : Math.max(28, draft.width);

  const wrappedLines = wrapTextToWidth(
    primaryFont,
    trimmedNew,
    draft.fontSize,
    wrapWidth,
    draft.letterSpacing,
    pickFont
  );

  const deltaYTopDown = draft.y - block.y;
  const firstBaselineY =
    block.lines[0]?.baselineY !== undefined
      ? block.lines[0].baselineY - deltaYTopDown
      : pageHeight - draft.y - draft.fontSize * 0.85;
  const lineAdvance = draft.fontSize * draft.lineHeight;
  const textColor = hexToRgbColor(draft.color);
  const rad = (draft.angleDeg * Math.PI) / 180;

  wrappedLines.forEach((lineText, idx) => {
    const lineW = measureTextHybrid(pickFont, lineText, draft.fontSize, draft.letterSpacing);
    let offsetX = 0;
    if (draft.align === 'center') {
      offsetX = (draft.width - lineW) / 2;
    } else if (draft.align === 'right') {
      offsetX = draft.width - lineW;
    }

    const dx = offsetX * Math.cos(rad) + idx * lineAdvance * Math.sin(rad);
    const dy = offsetX * Math.sin(rad) - idx * lineAdvance * Math.cos(rad);
    const drawX = cropBox.x + draft.x + dx;
    const drawY = cropBox.y + firstBaselineY + dy;

    drawLineHybrid(
      page,
      primaryFont!,
      pickFont,
      Boolean(fallbackFont),
      lineText,
      drawX,
      drawY,
      draft.fontSize,
      textColor,
      draft.letterSpacing,
      draft.angleDeg
    );

    if (draft.isUnderline && lineText.trim()) {
      page.drawLine({
        start: { x: drawX, y: drawY - draft.fontSize * 0.12 },
        end: {
          x: drawX + lineW * Math.cos(rad),
          y: drawY - draft.fontSize * 0.12 + lineW * Math.sin(rad),
        },
        thickness: Math.max(0.6, draft.fontSize * 0.065),
        color: textColor,
      });
    }
  });

  return new Uint8Array(await doc.save());
}
