import { sanitizeLinkUri } from './fileValidation';
import type { PdfLinkInfo, TextBlock, TextLine } from '../types/papelle';

const LINK_PATTERNS: Array<{
  kind: 'url' | 'email' | 'phone';
  regex: RegExp;
  normalize: (raw: string) => string | null;
}> = [
  {
    kind: 'url',
    regex: /\b(?:https?:\/\/|www\.)[^\s<>"')\],;]+/gi,
    normalize: (raw) => {
      const cleaned = raw.replace(/[.,;:!?)]+$/, '');
      const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
      return sanitizeLinkUri(withScheme);
    },
  },
  {
    kind: 'email',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    normalize: (raw) => sanitizeLinkUri(`mailto:${raw}`),
  },
  {
    kind: 'phone',
    regex: /(?<![\dA-Za-z])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{3,4}(?![\dA-Za-z])/g,
    normalize: (raw) => sanitizeLinkUri(`tel:${raw}`),
  },
];

function rectOverlapRatio(a: [number, number, number, number], b: [number, number, number, number]): number {
  const ix0 = Math.max(a[0], b[0]);
  const iy0 = Math.max(a[1], b[1]);
  const ix1 = Math.min(a[2], b[2]);
  const iy1 = Math.min(a[3], b[3]);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const inter = (ix1 - ix0) * (iy1 - iy0);
  const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
  return inter / Math.min(areaA, areaB);
}

function substringRectInLine(line: TextLine, startIdx: number, endIdx: number): [number, number, number, number] {
  const totalLen = Math.max(1, line.text.length);
  const clampedStart = Math.max(0, Math.min(totalLen - 1, startIdx));
  const clampedEnd = Math.max(clampedStart + 1, Math.min(totalLen, endIdx));

  // If the line holds discrete RawTextItems matching the substring span, use exact item bounds
  if (line.items && line.items.length > 0) {
    let cursor = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < line.items.length; i++) {
      const it = line.items[i];
      const str = it.str || '';
      const itemStart = line.text.indexOf(str, cursor);
      if (itemStart === -1) continue;
      const itemEnd = itemStart + str.length;
      cursor = itemEnd;

      const ovStart = Math.max(clampedStart, itemStart);
      const ovEnd = Math.min(clampedEnd, itemEnd);
      if (ovEnd > ovStart && str.length > 0) {
        const ix = it.transform[4];
        const iw = Math.max(1, it.width);
        const sx0 = ix + ((ovStart - itemStart) / str.length) * iw;
        const sx1 = ix + ((ovEnd - itemStart) / str.length) * iw;
        minX = Math.min(minX, sx0);
        maxX = Math.max(maxX, sx1);
      }
    }
    if (Number.isFinite(minX) && maxX > minX) {
      return [minX, line.y, maxX, line.y + line.height];
    }
  }

  const ratio0 = clampedStart / totalLen;
  const ratio1 = clampedEnd / totalLen;
  return [
    line.x + ratio0 * line.width,
    line.y,
    line.x + ratio1 * line.width,
    line.y + line.height,
  ];
}

export function detectTextLinksOnPage(
  blocks: TextBlock[],
  pageIndex: number,
  embeddedLinks: PdfLinkInfo[] = []
): PdfLinkInfo[] {
  const out: PdfLinkInfo[] = [...embeddedLinks];
  let seq = 0;

  for (const blk of blocks) {
    if (blk.pageIndex !== pageIndex || blk.isNew) continue;
    for (const line of blk.lines) {
      if (!line.text) continue;
      const matchedSpans: Array<[number, number]> = [];

      for (const pat of LINK_PATTERNS) {
        pat.regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = pat.regex.exec(line.text)) !== null) {
          const start = m.index;
          const end = start + m[0].length;
          if (matchedSpans.some(([s, e]) => Math.max(s, start) < Math.min(e, end))) {
            continue;
          }
          const uri = pat.normalize(m[0]);
          if (!uri) continue;

          const rect = substringRectInLine(line, start, end);
          const duplicatesEmbedded = out.some(
            (existing) => rectOverlapRatio(existing.rect, rect) > 0.35
          );
          if (duplicatesEmbedded) continue;

          matchedSpans.push([start, end]);
          out.push({
            id: `det-link-p${pageIndex}-${seq++}`,
            pageIndex,
            rect,
            uri,
            source: 'detected',
          });
        }
      }
    }
  }

  return out;
}
