import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { OutlineNode, PageMeta, RawTextItem } from '../types/folio';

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
  dpr = Math.min(window.devicePixelRatio || 1, 2)
): Promise<{ width: number; height: number; cancel: () => void }> {
  const page = await doc.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });
  const renderViewport = page.getViewport({ scale: scale * dpr });

  canvas.width = Math.max(1, Math.floor(renderViewport.width));
  canvas.height = Math.max(1, Math.floor(renderViewport.height));
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    return { width: viewport.width, height: viewport.height, cancel: () => {} };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport: renderViewport,
    canvas,
  });

  await renderTask.promise;

  return {
    width: viewport.width,
    height: viewport.height,
    cancel: () => renderTask.cancel(),
  };
}

export async function extractPageTextItems(
  doc: PDFDocumentProxy,
  pageIndex: number
): Promise<RawTextItem[]> {
  const page = await doc.getPage(pageIndex + 1);
  const vp1 = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent({ includeMarkedContent: false });
  const styles = textContent.styles ?? {};

  // Attempt to extract fill colors from operator list when available
  const itemColors: string[] = await estimateItemColors(page);

  const rawItems: RawTextItem[] = [];
  let idx = 0;

  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    if (!item.str) continue;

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

  return rawItems;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * (v <= 1 ? 255 : 1))));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(clamp(r))}${toHex(clamp(g))}${toHex(clamp(b))}`;
}

async function estimateItemColors(page: PDFPageProxy): Promise<string[]> {
  const colors: string[] = [];
  try {
    const ops = await page.getOperatorList();
    let currentColor = '#000000';
    const OPS = pdfjsLib.OPS;

    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];
      if (fn === OPS.setFillRGBColor && args?.length >= 3) {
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
        colors.push(currentColor);
      }
    }
  } catch {
    // Fallback gracefully to default black
  }
  return colors;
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
        url: item.url ?? undefined,
        items: children,
      };
    };

    return await Promise.all(outline.map(mapNode));
  } catch {
    return [];
  }
}
