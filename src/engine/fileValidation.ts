export const MAX_PDF_BYTES = 150 * 1024 * 1024; // 150 MB
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_FONT_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_CANVAS_DIM = 8192;
export const MAX_CANVAS_PIXELS = 33_554_432;
export const MIN_PAGE_PT = 36;
export const MAX_PAGE_PT = 14_400; // PDF spec max 200 inches = 14,400 pt

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i <= limit - 5; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export function validatePdfInput(bytes: Uint8Array, fileName = 'document.pdf'): void {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error(`"${fileName}" is empty.`);
  }
  if (bytes.byteLength > MAX_PDF_BYTES) {
    throw new Error(`"${fileName}" exceeds the 150 MB size limit.`);
  }
  if (!hasPdfMagicHeader(bytes)) {
    throw new Error(`"${fileName}" does not appear to be a valid PDF file.`);
  }
}

export function detectImageFormat(bytes: Uint8Array): 'png' | 'jpeg' | 'webp' | 'gif' | null {
  if (bytes.length < 4) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  // GIF: GIF87a / GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'gif';
  }
  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

export function validateImageBytes(bytes: Uint8Array, fileName = 'image'): 'png' | 'jpeg' | 'webp' | 'gif' {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error(`"${fileName}" is empty.`);
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`"${fileName}" exceeds the 25 MB image size limit.`);
  }
  const fmt = detectImageFormat(bytes);
  if (!fmt) {
    throw new Error(`"${fileName}" is not a supported raster image (PNG, JPEG, WebP, GIF).`);
  }
  return fmt;
}

export function validateFontBytes(bytes: Uint8Array, fileName = 'font'): void {
  if (!bytes || bytes.byteLength < 4) {
    throw new Error(`"${fileName}" is not a valid font file.`);
  }
  if (bytes.byteLength > MAX_FONT_BYTES) {
    throw new Error(`"${fileName}" exceeds the 15 MB font size limit.`);
  }
  const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const isTtfSfnt = bytes[0] === 0x00 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x00;
  const isKnownTag = tag === 'OTTO' || tag === 'true' || tag === 'ttcf' || tag === 'wOFF' || tag === 'wOF2';
  if (!isTtfSfnt && !isKnownTag) {
    throw new Error(`"${fileName}" does not match a valid TTF/OTF/WOFF font header.`);
  }
}

export function sanitizeLinkUri(rawUri: string): string | null {
  const trimmed = rawUri.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return null;
  }
  if (/^#page=\d+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^tel:/i.test(trimmed)) {
    const telBody = trimmed.slice(4).trim();
    if (/^\+?[0-9().\-\s]{3,30}$/.test(telBody) && /\d{3,}/.test(telBody)) {
      return `tel:${telBody.replace(/\s+/g, '')}`;
    }
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_LINK_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeDownloadFilename(rawName: string, fallback = 'document.pdf'): string {
  const leaf = rawName.split(/[\\/]/).pop() ?? '';
  const cleaned = leaf
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return (cleaned || fallback).slice(0, 120);
}

export function decodeImageDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Unsupported or invalid image data URL.');
  }
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  validateImageBytes(bytes, 'embedded-image');
  return { mime: match[1] === 'image/jpg' ? 'image/jpeg' : match[1], bytes };
}

export function sanitizeCssFontFamily(rawName: string, fallback = 'Liberation Sans'): string {
  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f"'\\;{}()]/g, '')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function clampPageDimensionPt(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(MIN_PAGE_PT, Math.min(MAX_PAGE_PT, value));
}

export function clampRenderScale(widthPt: number, heightPt: number, desiredScale: number): number {
  const safeW = Math.max(1, Number.isFinite(widthPt) ? widthPt : 612);
  const safeH = Math.max(1, Number.isFinite(heightPt) ? heightPt : 792);
  const baseScale = Number.isFinite(desiredScale) && desiredScale > 0 ? desiredScale : 1;
  const maxByDim = Math.min(MAX_CANVAS_DIM / safeW, MAX_CANVAS_DIM / safeH);
  const maxByArea = Math.sqrt(MAX_CANVAS_PIXELS / (safeW * safeH));
  return Math.max(0.05, Math.min(baseScale, maxByDim, maxByArea));
}

export function triggerSafeBlobDownload(blob: Blob, filename: string, fallback = 'download.pdf'): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeDownloadFilename(filename, fallback);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
