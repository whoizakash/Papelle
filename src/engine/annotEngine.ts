import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { loadBundledFontBytes } from './fontMatcher';
import { hexToRgbColor } from './textEditor';
import { decodeImageDataUrl } from './fileValidation';
import { mupdfClient } from './mupdfClient';
import type { CustomFontEntry, OverlayObject } from '../types/papelle';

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
  const { mime, bytes } = decodeImageDataUrl(dataUrl);
  if (mime === 'image/png') {
    return bytes;
  }
  const blob = new Blob([new Uint8Array(bytes)], { type: mime });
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
    } else if (obj.kind === 'symbol') {
      const symColor = hexToRgbColor(obj.color || '#1D1D1F');
      const cx = obj.x + obj.width / 2;
      const cy = pdfY + obj.height / 2;
      const minDim = Math.min(obj.width, obj.height);
      const r = Math.max(4, minDim * 0.34);
      const thickness = Math.max(1.5, minDim * 0.13);
      const rotRad = -((obj.rotation ?? 0) * Math.PI) / 180;
      const rotPt = (dx: number, dy: number) => ({
        x: cx + dx * Math.cos(rotRad) - dy * Math.sin(rotRad),
        y: cy + dx * Math.sin(rotRad) + dy * Math.cos(rotRad),
      });

      const sym = obj.symbolType ?? 'check';
      if (sym === 'dot') {
        page.drawCircle({ x: cx, y: cy, size: r * 0.72, color: symColor, opacity });
      } else if (sym === 'check') {
        const p1 = rotPt(-r * 0.9, 0);
        const p2 = rotPt(-r * 0.2, -r * 0.75);
        const p3 = rotPt(r, r * 0.85);
        page.drawLine({ start: p1, end: p2, thickness, color: symColor, opacity });
        page.drawLine({ start: p2, end: p3, thickness, color: symColor, opacity });
      } else {
        page.drawLine({ start: rotPt(-r * 0.75, -r * 0.75), end: rotPt(r * 0.75, r * 0.75), thickness, color: symColor, opacity });
        page.drawLine({ start: rotPt(-r * 0.75, r * 0.75), end: rotPt(r * 0.75, -r * 0.75), thickness, color: symColor, opacity });
      }
    } else if (obj.kind === 'shape') {
      const strokeColor = hexToRgbColor(obj.color || '#007AFF');
      const bw = obj.strokeWidth ?? 2;
      const fillColor =
        obj.fillColor && obj.fillColor !== 'transparent'
          ? hexToRgbColor(obj.fillColor)
          : undefined;

      if (obj.shapeType === 'rect') {
        page.drawRectangle({
          x: obj.x,
          y: pdfY,
          width: obj.width,
          height: obj.height,
          borderColor: strokeColor,
          borderWidth: bw,
          color: fillColor,
          opacity,
        });
      } else if (obj.shapeType === 'ellipse') {
        page.drawEllipse({
          x: obj.x + obj.width / 2,
          y: pdfY + obj.height / 2,
          xScale: obj.width / 2,
          yScale: obj.height / 2,
          borderColor: strokeColor,
          borderWidth: bw,
          color: fillColor,
          opacity,
        });
      } else if (obj.shapeType === 'line' || obj.shapeType === 'arrow') {
        const sx = obj.x1 ?? obj.x;
        const sy = pageHeight - (obj.y1 ?? obj.y);
        const ex = obj.x2 ?? obj.x + obj.width;
        const ey = pageHeight - (obj.y2 ?? obj.y + obj.height);
        page.drawLine({
          start: { x: sx, y: sy },
          end: { x: ex, y: ey },
          thickness: bw,
          color: strokeColor,
          opacity,
        });
        if (obj.shapeType === 'arrow') {
          const angle = Math.atan2(ey - sy, ex - sx);
          const headLen = Math.max(8, bw * 3.4);
          const wingA = {
            x: ex - headLen * Math.cos(angle - Math.PI / 6),
            y: ey - headLen * Math.sin(angle - Math.PI / 6),
          };
          const wingB = {
            x: ex - headLen * Math.cos(angle + Math.PI / 6),
            y: ey - headLen * Math.sin(angle + Math.PI / 6),
          };
          page.drawLine({ start: { x: ex, y: ey }, end: wingA, thickness: bw, color: strokeColor, opacity });
          page.drawLine({ start: { x: ex, y: ey }, end: wingB, thickness: bw, color: strokeColor, opacity });
        }
      }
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
      const rot = (((obj.rotation ?? 0) % 360) + 360) % 360;
      let drawX = obj.x;
      let drawY = pdfY;
      let drawW = obj.width;
      let drawH = obj.height;
      let pdfRotateDeg: number | undefined;

      if (rot === 90) {
        drawX = obj.x;
        drawY = pdfY + obj.height;
        drawW = obj.height;
        drawH = obj.width;
        pdfRotateDeg = -90;
      } else if (rot === 180) {
        drawX = obj.x + obj.width;
        drawY = pdfY + obj.height;
        pdfRotateDeg = -180;
      } else if (rot === 270) {
        drawX = obj.x + obj.width;
        drawY = pdfY;
        drawW = obj.height;
        drawH = obj.width;
        pdfRotateDeg = 90;
      } else if (rot !== 0) {
        pdfRotateDeg = -rot;
      }

      page.drawImage(img, {
        x: drawX,
        y: drawY,
        width: drawW,
        height: drawH,
        opacity,
        rotate: pdfRotateDeg !== undefined ? degrees(pdfRotateDeg) : undefined,
      });
    }
  }

  return new Uint8Array(await doc.save());
}
