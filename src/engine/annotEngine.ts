import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { loadBundledFontBytes } from './fontMatcher';
import { hexToRgbColor } from './textEditor';
import { mupdfClient } from './mupdfClient';
import type { CustomFontEntry, OverlayObject } from '../types/folio';

export function hexToTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0, 0, 0];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

async function dataUrlToPngBytes(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  if (blob.type === 'image/png') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width || 400;
  canvas.height = bmp.height || 200;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  const pngBlob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
  return new Uint8Array(await pngBlob.arrayBuffer());
}

export async function commitOverlayObjectsToPdf(
  pdfBytes: Uint8Array,
  overlays: OverlayObject[],
  customFonts: CustomFontEntry[]
): Promise<Uint8Array> {
  if (overlays.length === 0) return pdfBytes;

  let workingBytes = pdfBytes;

  // Apply any pending true redaction overlays first via MuPDF
  const redactOverlays = overlays.filter((o) => o.kind === 'redact');
  const byPageRedact = new Map<number, [number, number, number, number][]>();
  for (const r of redactOverlays) {
    const list = byPageRedact.get(r.pageIndex) ?? [];
    list.push([r.x, r.y, r.x + r.width, r.y + r.height]);
    byPageRedact.set(r.pageIndex, list);
  }
  for (const [pageIdx, rects] of byPageRedact.entries()) {
    workingBytes = await mupdfClient.redactRects(workingBytes, pageIdx, rects, true);
  }

  // Commit text, images, signatures, stamps, whiteouts, callouts via pdf-lib
  const remaining = overlays.filter((o) => o.kind !== 'redact');
  if (remaining.length === 0) return workingBytes;

  const doc = await PDFDocument.load(workingBytes);
  doc.registerFontkit(fontkit);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const obj of remaining) {
    const page = doc.getPages()[obj.pageIndex];
    if (!page) continue;
    const { height: pageHeight } = page.getSize();
    const pdfY = pageHeight - obj.y - obj.height;
    const opacity = obj.opacity ?? 1;

    if (obj.kind === 'whiteout') {
      page.drawRectangle({
        x: obj.x,
        y: pdfY,
        width: obj.width,
        height: obj.height,
        color: rgb(1, 1, 1),
        opacity,
      });
    } else if (obj.kind === 'text' || obj.kind === 'callout') {
      if (obj.kind === 'callout') {
        page.drawRectangle({
          x: obj.x,
          y: pdfY,
          width: obj.width,
          height: obj.height,
          color: rgb(1, 0.99, 0.92),
          borderColor: hexToRgbColor(obj.color || '#007AFF'),
          borderWidth: 1.2,
          opacity,
        });
      }
      const text = obj.text || '';
      if (!text.trim()) continue;
      const trimmed = text.trim();
      const symColor = hexToRgbColor(obj.color || '#1D1D1F');
      if (obj.kind === 'text' && (trimmed === '✓' || trimmed === '✗' || trimmed === '●')) {
        const s = obj.fontSize ?? 15;
        const cx = obj.x + obj.width / 2;
        const cy = pdfY + obj.height / 2;
        const r = Math.max(4, s * 0.34);
        if (trimmed === '●') {
          page.drawCircle({ x: cx, y: cy, size: r * 0.72, color: symColor, opacity });
        } else if (trimmed === '✓') {
          page.drawLine({ start: { x: cx - r * 0.9, y: cy }, end: { x: cx - r * 0.2, y: cy - r * 0.75 }, thickness: Math.max(1.5, s * 0.13), color: symColor, opacity });
          page.drawLine({ start: { x: cx - r * 0.2, y: cy - r * 0.75 }, end: { x: cx + r, y: cy + r * 0.85 }, thickness: Math.max(1.5, s * 0.13), color: symColor, opacity });
        } else {
          page.drawLine({ start: { x: cx - r * 0.75, y: cy - r * 0.75 }, end: { x: cx + r * 0.75, y: cy + r * 0.75 }, thickness: Math.max(1.5, s * 0.13), color: symColor, opacity });
          page.drawLine({ start: { x: cx - r * 0.75, y: cy + r * 0.75 }, end: { x: cx + r * 0.75, y: cy - r * 0.75 }, thickness: Math.max(1.5, s * 0.13), color: symColor, opacity });
        }
        continue;
      }
      const fs = obj.fontSize ?? 14;
      const fontBytes = await loadBundledFontBytes(
        obj.fontFamily || 'Liberation Sans',
        obj.fontWeight ?? 400,
        Boolean(obj.isItalic),
        customFonts
      );
      const font = await doc.embedFont(fontBytes, { subset: true });
      const lines = text.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const yBaseline = pageHeight - obj.y - fs * 0.95 - idx * fs * 1.25 - (obj.kind === 'callout' ? 6 : 0);
        const xPos = obj.x + (obj.kind === 'callout' ? 8 : 0);
        page.drawText(line, {
          x: xPos,
          y: yBaseline,
          size: fs,
          font,
          color: hexToRgbColor(obj.color || '#1D1D1F'),
          opacity,
          rotate: obj.rotation ? degrees(obj.rotation) : undefined,
        });
      });
    } else if (obj.kind === 'stamp') {
      const color = hexToRgbColor(obj.color || '#FF3B30');
      page.drawRectangle({
        x: obj.x,
        y: pdfY,
        width: obj.width,
        height: obj.height,
        borderColor: color,
        borderWidth: 2,
        opacity,
      });
      const label = (obj.text || 'APPROVED').toUpperCase();
      const fs = Math.min(18, Math.max(9, obj.height * 0.45));
      const tw = helvBold.widthOfTextAtSize(label, fs);
      page.drawText(label, {
        x: obj.x + Math.max(6, (obj.width - tw) / 2),
        y: pdfY + (obj.height - fs) / 2 + 2,
        size: fs,
        font: helvBold,
        color,
        opacity,
      });
    } else if ((obj.kind === 'image' || obj.kind === 'signature') && obj.dataUrl) {
      const pngBytes = await dataUrlToPngBytes(obj.dataUrl);
      const img = await doc.embedPng(pngBytes);
      page.drawImage(img, {
        x: obj.x,
        y: pdfY,
        width: obj.width,
        height: obj.height,
        opacity,
        rotate: obj.rotation ? degrees(obj.rotation) : undefined,
      });
    }
  }

  return new Uint8Array(await doc.save());
}
