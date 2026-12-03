import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { zipSync } from 'fflate';
import { mupdfClient } from '../../engine/mupdfClient';
import { sanitizeDownloadFilename } from '../../engine/fileValidation';
import type { OutlineNode } from '../../types/papelle';

export function computeReorderedIndices(
  count: number,
  fromIndex: number,
  toIndex: number
): number[] {
  const arr = Array.from({ length: count }, (_, i) => i);
  if (fromIndex < 0 || fromIndex >= count || toIndex < 0 || toIndex >= count || fromIndex === toIndex) {
    return arr;
  }
  const [moved] = arr.splice(fromIndex, 1);
  arr.splice(toIndex, 0, moved);
  return arr;
}

export function computeDeletedIndices(count: number, toDelete: number[]): number[] {
  const delSet = new Set(toDelete);
  const remaining = Array.from({ length: count }, (_, i) => i).filter((i) => !delSet.has(i));
  return remaining;
}

export function computeDuplicatedIndices(count: number, toDuplicate: number[]): number[] {
  const dupSet = new Set(toDuplicate);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(i);
    if (dupSet.has(i)) out.push(i);
  }
  return out;
}

export function parsePageRanges(spec: string, totalPages: number): number[][] {
  const groups: number[][] = [];
  const parts = spec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-').map((s) => s.trim());
      const a = Math.max(1, Math.min(totalPages, parseInt(aStr, 10)));
      const b = Math.max(1, Math.min(totalPages, parseInt(bStr, 10)));
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        const start = Math.min(a, b);
        const end = Math.max(a, b);
        const pages: number[] = [];
        for (let p = start; p <= end; p++) pages.push(p - 1);
        if (pages.length) groups.push(pages);
      }
    } else {
      const p = parseInt(part, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= totalPages) {
        groups.push([p - 1]);
      }
    }
  }
  return groups;
}

export function computeEveryNGroups(totalPages: number, n: number): number[][] {
  const step = Math.max(1, Math.floor(n));
  const groups: number[][] = [];
  for (let i = 0; i < totalPages; i += step) {
    const chunk: number[] = [];
    for (let j = i; j < Math.min(totalPages, i + step); j++) chunk.push(j);
    groups.push(chunk);
  }
  return groups;
}

export function computeBookmarkGroups(totalPages: number, outline: OutlineNode[]): number[][] {
  const starts = Array.from(
    new Set(
      outline
        .map((n) => n.pageIndex)
        .filter((p): p is number => typeof p === 'number' && p >= 0 && p < totalPages)
    )
  ).sort((a, b) => a - b);

  if (starts.length === 0) return [Array.from({ length: totalPages }, (_, i) => i)];

  const groups: number[][] = [];
  if (starts[0] > 0) {
    groups.push(Array.from({ length: starts[0] }, (_, i) => i));
  }
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i];
    const e = i + 1 < starts.length ? starts[i + 1] : totalPages;
    const chunk: number[] = [];
    for (let p = s; p < e; p++) chunk.push(p);
    if (chunk.length) groups.push(chunk);
  }
  return groups;
}

export async function imageBytesToPdfBytes(
  bytes: Uint8Array,
  mimeOrName: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const lower = mimeOrName.toLowerCase();
  let embedded;
  if (lower.endsWith('.png') || lower.includes('png')) {
    embedded = await doc.embedPng(bytes);
  } else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.includes('jpeg')) {
    embedded = await doc.embedJpg(bytes);
  } else {
    // Convert WebP/SVG/etc. via OffscreenCanvas/Canvas in browser to PNG
    const blob = new Blob([new Uint8Array(bytes)]);
    const bmp = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    const pngBlob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/png'));
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    embedded = await doc.embedPng(pngBytes);
  }
  const page = doc.addPage([embedded.width, embedded.height]);
  page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
  return new Uint8Array(await doc.save());
}

export interface HeaderFooterBatesOptions {
  headerLeft?: string;
  headerCenter?: string;
  headerRight?: string;
  footerLeft?: string;
  footerCenter?: string;
  footerRight?: string;
  addPageNumbers?: boolean;
  pageNumberPosition?: 'bottom-center' | 'bottom-right' | 'top-right';
  batesPrefix?: string;
  batesStart?: number;
  batesDigits?: number;
  fontSize?: number;
}

export async function applyHeaderFooterBates(
  bytes: Uint8Array,
  opts: HeaderFooterBatesOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const size = opts.fontSize ?? 9.5;
  const marginX = 36;

  pages.forEach((page, i) => {
    const { width, height } = page.getSize();
    const numStr = `Page ${i + 1} of ${total}`;
    const batesStr = opts.batesPrefix
      ? `${opts.batesPrefix}${String((opts.batesStart ?? 1) + i).padStart(opts.batesDigits ?? 6, '0')}`
      : '';

    const drawAligned = (text: string, xAlign: 'left' | 'center' | 'right', y: number) => {
      if (!text) return;
      const w = font.widthOfTextAtSize(text, size);
      const x =
        xAlign === 'left'
          ? marginX
          : xAlign === 'center'
            ? (width - w) / 2
            : width - marginX - w;
      page.drawText(text, { x, y, size, font, color: rgb(0.25, 0.25, 0.28) });
    };

    const topY = height - 26;
    const botY = 18;

    drawAligned(opts.headerLeft ?? '', 'left', topY);
    drawAligned(opts.headerCenter ?? '', 'center', topY);
    drawAligned(opts.headerRight ?? '', 'right', topY);

    drawAligned(opts.footerLeft ?? '', 'left', botY);
    drawAligned(opts.footerCenter ?? '', 'center', botY);
    drawAligned(opts.footerRight ?? '', 'right', botY);

    if (opts.addPageNumbers) {
      if (opts.pageNumberPosition === 'top-right') drawAligned(numStr, 'right', topY);
      else if (opts.pageNumberPosition === 'bottom-right') drawAligned(numStr, 'right', botY);
      else drawAligned(numStr, 'center', botY);
    }

    if (batesStr) {
      drawAligned(batesStr, 'right', opts.addPageNumbers && opts.pageNumberPosition === 'bottom-right' ? botY + 12 : botY);
    }
  });

  return new Uint8Array(await doc.save());
}

export async function splitPdfToZip(
  bytes: Uint8Array,
  groups: number[][],
  baseName: string
): Promise<Uint8Array> {
  const cleanBase = sanitizeDownloadFilename(baseName.replace(/\.pdf$/i, ''), 'document');
  const files: Record<string, Uint8Array> = {};

  for (let i = 0; i < groups.length; i++) {
    const partBytes = await mupdfClient.extractPages(bytes, groups[i]);
    const label = `${cleanBase}-part-${String(i + 1).padStart(2, '0')}.pdf`;
    files[label] = partBytes;
  }

  return zipSync(files, { level: 6 });
}
