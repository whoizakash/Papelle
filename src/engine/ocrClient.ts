import { createWorker } from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { renderPdfJsPage } from './pdfjsClient';
import type { TextBlock } from '../types/papelle';

function sampleBackgroundColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const pts = [
    [Math.max(0, x - 3), Math.max(0, y - 3)],
    [Math.min(cw - 1, x + w + 3), Math.max(0, y - 3)],
    [Math.max(0, x - 3), Math.min(ch - 1, y + h + 3)],
    [Math.min(cw - 1, x + w + 3), Math.min(ch - 1, y + h + 3)],
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const [px, py] of pts) {
    const data = ctx.getImageData(Math.floor(px), Math.floor(py), 1, 1).data;
    rSum += data[0];
    gSum += data[1];
    bSum += data[2];
    count++;
  }
  const toHex = (v: number) => Math.round(v / Math.max(1, count)).toString(16).padStart(2, '0');
  return `#${toHex(rSum)}${toHex(gSum)}${toHex(bSum)}`;
}

export async function runLocalOcrOnPage(
  doc: PDFDocumentProxy,
  pdfBytes: Uint8Array,
  pageIndex: number,
  widthPt: number,
  heightPt: number
): Promise<{ blocks: TextBlock[]; searchablePdfBytes: Uint8Array }> {
  const canvas = document.createElement('canvas');
  const ocrScale = 2.0;
  await renderPdfJsPage(doc, pageIndex, ocrScale, canvas, 1);

  const worker = await createWorker('eng', 1, {
    workerPath: '/wasm/tesseract-worker.min.js',
    corePath: '/wasm/tesseract-core-simd-lstm.wasm.js',
    langPath: '/tessdata',
    gzip: true,
    workerBlobURL: false,
  });

  try {
    const result = await worker.recognize(canvas, {}, { blocks: true });
    const ctx = canvas.getContext('2d')!;
    const pxToPtX = widthPt / Math.max(1, canvas.width);
    const pxToPtY = heightPt / Math.max(1, canvas.height);

    const blocks: TextBlock[] = [];
    const tesseractBlocks = result.data.blocks ?? [];
    let blkIdx = 0;

    for (const blk of tesseractBlocks) {
      for (const para of blk.paragraphs ?? []) {
        const lines = para.lines ?? [];
        if (lines.length === 0) continue;
        const text = lines.map((l) => l.text.trim()).filter(Boolean).join('\n');
        if (!text) continue;

        const bx = para.bbox.x0 * pxToPtX;
        const by = para.bbox.y0 * pxToPtY;
        const bw = Math.max(16, (para.bbox.x1 - para.bbox.x0) * pxToPtX);
        const bh = Math.max(10, (para.bbox.y1 - para.bbox.y0) * pxToPtY);
        const firstLineH = lines[0] ? (lines[0].bbox.y1 - lines[0].bbox.y0) * pxToPtY : 12;
        const fontSize = Math.max(8, Math.min(48, Math.round(firstLineH * 0.85 * 10) / 10));
        const bgColor = sampleBackgroundColor(
          ctx,
          para.bbox.x0,
          para.bbox.y0,
          para.bbox.x1 - para.bbox.x0,
          para.bbox.y1 - para.bbox.y0
        );

        blocks.push({
          id: `ocr-p${pageIndex}-b${blkIdx++}`,
          pageIndex,
          lines: lines.map((ln, li) => ({
            id: `ocr-p${pageIndex}-l${blkIdx}-${li}`,
            items: [],
            text: ln.text.trim(),
            x: ln.bbox.x0 * pxToPtX,
            y: ln.bbox.y0 * pxToPtY,
            baselineY: heightPt - ln.bbox.y1 * pxToPtY + fontSize * 0.15,
            width: Math.max(8, (ln.bbox.x1 - ln.bbox.x0) * pxToPtX),
            height: Math.max(8, (ln.bbox.y1 - ln.bbox.y0) * pxToPtY),
            fontSize,
            fontFamily: 'Liberation Sans',
            matchedFont: 'Liberation Sans',
            isSubstituted: true,
            fontWeight: 400,
            isItalic: false,
            color: '#1D1D1F',
            letterSpacing: 0,
            angleDeg: 0,
            dir: 'ltr',
          })),
          text,
          x: bx,
          y: by,
          width: bw,
          height: bh,
          fontSize,
          lineHeight: 1.25,
          fontFamily: 'Liberation Sans',
          matchedFont: 'Liberation Sans',
          isSubstituted: true,
          fontWeight: 400,
          isItalic: false,
          color: '#1D1D1F',
          letterSpacing: 0,
          align: 'left',
          angleDeg: 0,
          dir: 'ltr',
          isOcr: true,
          bgColor,
        });
      }
    }

    // Embed an invisible searchable text layer into the PDF
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.getPages()[pageIndex];
    if (page) {
      for (const blk of blocks) {
        for (const ln of blk.lines) {
          if (!ln.text.trim()) continue;
          try {
            page.drawText(ln.text, {
              x: ln.x,
              y: ln.baselineY,
              size: ln.fontSize,
              font,
              color: rgb(0, 0, 0),
              opacity: 0,
            });
          } catch {
            // Skip non-WinAnsi chars in invisible layer
          }
        }
      }
    }
    const searchablePdfBytes = new Uint8Array(await pdfDoc.save());

    return { blocks, searchablePdfBytes };
  } finally {
    await worker.terminate();
  }
}
