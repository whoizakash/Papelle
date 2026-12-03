import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { GraphicBarrier, OutlineNode, PageMeta, RawTextItem } from '../types/papelle';
import { clampRenderScale, sanitizeLinkUri } from './fileValidation';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/wasm/pdf.worker.min.mjs';

export type { PDFDocumentProxy, PDFPageProxy };

export async function loadPdfJsDocument(
  bytes: Uint8Array,
  password?: string
): Promise<PDFDocumentProxy> {
  const copy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    password,
    cMapUrl: '/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/standard_fonts/',
    useSystemFonts: false,
    enableXfa: false,
    disableRange: true,
    disableStream: true,
  });
  return await loadingTask.promise;
}

export async function getPagesMeta(doc: PDFDocumentProxy): Promise<PageMeta[]> {
  const metas: PageMeta[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    metas.push({
      index: i - 1,
      widthPt: viewport.width,
      heightPt: viewport.height,
      rotation: page.rotate ?? 0,
    });
  }
  return metas;
}

export async function renderPdfJsPage(
  doc: PDFDocumentProxy,
  pageIndex: number,
  scale: number,
  canvas: HTMLCanvasElement,
  dpr = Math.min(window.devicePixelRatio || 1, 2),
  shouldCancel?: () => boolean
): Promise<{ width: number; height: number; cancel: () => void }> {
  const page = await doc.getPage(pageIndex + 1);
  if (shouldCancel?.()) {
    return { width: 0, height: 0, cancel: () => {} };
  }
  const baseViewport = page.getViewport({ scale: 1 });
  const safeScale = clampRenderScale(baseViewport.width, baseViewport.height, scale);
  const safeCombined = clampRenderScale(baseViewport.width, baseViewport.height, safeScale * dpr);
  const viewport = page.getViewport({ scale: safeScale });
  const renderViewport = page.getViewport({ scale: safeCombined });

  const targetW = Math.max(1, Math.floor(renderViewport.width));
  const targetH = Math.max(1, Math.floor(renderViewport.height));
  const cssW = Math.floor(viewport.width);
  const cssH = Math.floor(viewport.height);

  // Double-buffer onto an offscreen canvas so the visible canvas never flashes blank white
  const offscreen = document.createElement('canvas');
  offscreen.width = targetW;
  offscreen.height = targetH;
  const offCtx = offscreen.getContext('2d', { alpha: false });
  if (!offCtx) {
    return { width: viewport.width, height: viewport.height, cancel: () => {} };
  }

  offCtx.fillStyle = '#FFFFFF';
  offCtx.fillRect(0, 0, targetW, targetH);

  let cancelled = false;
  const renderTask = page.render({
    canvasContext: offCtx,
    viewport: renderViewport,
    canvas: offscreen,
  });

  await renderTask.promise;
  if (!cancelled && !shouldCancel?.()) {
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx?.drawImage(offscreen, 0, 0);
  }

  return {
    width: viewport.width,
    height: viewport.height,
    cancel: () => {
      cancelled = true;
      renderTask.cancel();
    },
  };
}

export async function extractPageTextAndBarriers(
  doc: PDFDocumentProxy,
  pageIndex: number
): Promise<{ items: RawTextItem[]; barriers: GraphicBarrier[] }> {
  const page = await doc.getPage(pageIndex + 1);
  const vp1 = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent({ includeMarkedContent: false });
  const styles = textContent.styles ?? {};

  // Single operator-list pass extracts both text fill colors and graphic/icon bounding boxes
  const { itemColors, graphicBarriers } = await analyzePageOperators(page, vp1.transform, vp1.width, vp1.height);

  const rawItems: RawTextItem[] = [];
  const barriers: GraphicBarrier[] = [...graphicBarriers];
  let idx = 0;

  for (const item of textContent.items) {
    if (!('str' in item)) continue;

    const rawT = item.transform as [number, number, number, number, number, number];
    const vt = pdfjsLib.Util.transform(vp1.transform, rawT);
    const t: [number, number, number, number, number, number] = [
      vt[0],
      -vt[1],
      -vt[2],
      -vt[3],
      vt[4],
      vp1.height - vt[5],
    ];
    const fs = Math.max(4, Math.hypot(t[0], t[1]) || Math.hypot(t[2], t[3]) || item.height || 12);

    if (!item.str) {
      // Unmapped icon/glyph with positive width still occupies visual space between text spans
      if (item.width > 1) {
        barriers.push({
          x: t[4],
          y: vp1.height - t[5] - fs * 0.88,
          width: item.width,
          height: fs,
        });
      }
      continue;
    }

    const style = styles[item.fontName];
    const resolvedFont = style?.fontFamily || item.fontName || 'sans-serif';
    const lowerFont = `${item.fontName} ${resolvedFont}`.toLowerCase();

    const isBold =
      lowerFont.includes('bold') ||
      lowerFont.includes('black') ||
      lowerFont.includes('heavy') ||
      lowerFont.includes('semibold') ||
      lowerFont.includes('demi');
    const isItalic =
      lowerFont.includes('italic') ||
      lowerFont.includes('oblique') ||
      lowerFont.includes('slant');

    rawItems.push({
      id: `p${pageIndex}-t${idx}`,
      str: item.str,
      dir: (item.dir as 'ltr' | 'rtl' | 'ttb') || 'ltr',
      transform: t,
      width: item.width,
      height: item.height || Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 12,
      fontName: item.fontName,
      fontFamily: resolvedFont,
      fontWeight: isBold ? 700 : 400,
      isItalic,
      isMonospace: lowerFont.includes('mono') || lowerFont.includes('courier') || lowerFont.includes('consolas'),
      isSerif: lowerFont.includes('serif') || lowerFont.includes('times') || lowerFont.includes('garamond') || lowerFont.includes('cambria') || lowerFont.includes('georgia'),
      color: itemColors[idx] ?? '#000000',
      hasEOL: Boolean(item.hasEOL),
    });
    idx++;
  }

  return { items: rawItems, barriers };
}

export async function extractPageTextItems(
  doc: PDFDocumentProxy,
  pageIndex: number
): Promise<RawTextItem[]> {
  const { items } = await extractPageTextAndBarriers(doc, pageIndex);
  return items;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * (v <= 1 ? 255 : 1))));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(clamp(r))}${toHex(clamp(g))}${toHex(clamp(b))}`;
}

type Matrix6 = [number, number, number, number, number, number];

function transformRectBounds(ctm: Matrix6, x0: number, y0: number, x1: number, y1: number): GraphicBarrier {
  const pts: [number, number][] = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of pts) {
    const tx = ctm[0] * px + ctm[2] * py + ctm[4];
    const ty = ctm[1] * px + ctm[3] * py + ctm[5];
    if (tx < minX) minX = tx;
    if (ty < minY) minY = ty;
    if (tx > maxX) maxX = tx;
    if (ty > maxY) maxY = ty;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

async function analyzePageOperators(
  page: PDFPageProxy,
  vpTransform: number[],
  pageW: number,
  pageH: number
): Promise<{ itemColors: string[]; graphicBarriers: GraphicBarrier[] }> {
  const itemColors: string[] = [];
  const graphicBarriers: GraphicBarrier[] = [];
  try {
    const ops = await page.getOperatorList();
    let currentColor = '#000000';
    const OPS = pdfjsLib.OPS;
    const baseCtm = vpTransform.slice(0, 6) as Matrix6;
    const ctmStack: Matrix6[] = [baseCtm];
    let ctm: Matrix6 = baseCtm;
    let pendingBox: [number, number, number, number] | null = null;

    const pushPaintedBox = (box: GraphicBarrier) => {
      if (
        box.width > 0.5 &&
        box.height > 0.5 &&
        box.width < pageW * 0.45 &&
        box.height < pageH * 0.45
      ) {
        graphicBarriers.push(box);
      }
    };

    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];

      if (fn === OPS.save) {
        ctmStack.push([...ctm] as Matrix6);
      } else if (fn === OPS.restore) {
        if (ctmStack.length > 1) {
          ctm = ctmStack.pop()!;
        }
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = pdfjsLib.Util.transform(ctm, args.slice(0, 6) as Matrix6) as Matrix6;
      } else if (fn === OPS.paintFormXObjectBegin) {
        ctmStack.push([...ctm] as Matrix6);
        const m = args?.[0];
        if (Array.isArray(m) && m.length >= 6) {
          ctm = pdfjsLib.Util.transform(ctm, m.slice(0, 6) as Matrix6) as Matrix6;
        }
      } else if (fn === OPS.paintFormXObjectEnd) {
        if (ctmStack.length > 1) {
          ctm = ctmStack.pop()!;
        }
      } else if (fn === OPS.constructPath && args?.[2]?.length >= 4) {
        const mm = args[2];
        pendingBox = [mm[0], mm[1], mm[2], mm[3]];
      } else if (
        pendingBox &&
        (fn === OPS.stroke ||
          fn === OPS.closeStroke ||
          fn === OPS.fill ||
          fn === OPS.eoFill ||
          fn === OPS.fillStroke ||
          fn === OPS.eoFillStroke ||
          fn === OPS.closeFillStroke ||
          fn === OPS.closeEOFillStroke)
      ) {
        pushPaintedBox(transformRectBounds(ctm, pendingBox[0], pendingBox[1], pendingBox[2], pendingBox[3]));
        pendingBox = null;
      } else if (fn === OPS.endPath) {
        pendingBox = null;
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject
      ) {
        pushPaintedBox(transformRectBounds(ctm, 0, 0, 1, 1));
      } else if (fn === OPS.setFillRGBColor && args?.length >= 3) {
        if (typeof args[0] === 'string') {
          currentColor = args[0];
        } else {
          currentColor = rgbToHex(args[0], args[1], args[2]);
        }
      } else if (fn === OPS.setFillGray && args?.length >= 1) {
        const g = Number(args[0]);
        currentColor = rgbToHex(g, g, g);
      } else if (fn === OPS.setFillCMYKColor && args?.length >= 4) {
        const [c, m, y, k] = args.map(Number);
        const r = (1 - c) * (1 - k);
        const g = (1 - m) * (1 - k);
        const b = (1 - y) * (1 - k);
        currentColor = rgbToHex(r, g, b);
      } else if (fn === OPS.showText || fn === OPS.showSpacedText || fn === OPS.nextLineShowText) {
        itemColors.push(currentColor);
      }
    }
  } catch {
    // Fallback gracefully to default black / no graphic barriers
  }
  return { itemColors, graphicBarriers };
}

export async function getDocumentOutline(doc: PDFDocumentProxy): Promise<OutlineNode[]> {
  try {
    const outline = await doc.getOutline();
    if (!outline) return [];

    const mapNode = async (item: {
      title: string;
      dest: string | unknown[] | null;
      url?: string | null;
      items?: typeof outline;
    }): Promise<OutlineNode> => {
      let pageIndex: number | null = null;
      if (item.dest) {
        try {
          const destArr =
            typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
          if (Array.isArray(destArr) && destArr[0]) {
            pageIndex = await doc.getPageIndex(destArr[0] as never);
          }
        } catch {
          pageIndex = null;
        }
      }
      const children = item.items ? await Promise.all(item.items.map(mapNode)) : [];
      return {
        title: item.title,
        pageIndex,
        url: item.url ? (sanitizeLinkUri(item.url) ?? undefined) : undefined,
        items: children,
      };
    };

    return await Promise.all(outline.map(mapNode));
  } catch {
    return [];
  }
}
