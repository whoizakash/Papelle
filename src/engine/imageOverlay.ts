import {
  decodeImageDataUrl,
  MAX_IMAGE_BYTES,
  sanitizeDownloadFilename,
  validateImageBytes,
} from './fileValidation';
import type { OverlayObject, PageMeta } from '../types/papelle';

export async function bytesToDataUrl(bytes: Uint8Array, mime: string): Promise<string> {
  const blob = new Blob([new Uint8Array(bytes)], { type: mime });
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode image'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to encode image'));
    reader.readAsDataURL(blob);
  });
}

export async function measureImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  const { mime, bytes } = decodeImageDataUrl(dataUrl);
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
      const width = bmp.width || 180;
      const height = bmp.height || 120;
      bmp.close();
      return { width, height };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }
  return await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 180,
        height: img.naturalHeight || img.height || 120,
      });
    };
    img.onerror = () => reject(new Error('Could not decode image dimensions'));
    img.src = dataUrl;
  });
}

export async function imageFileToOverlay(
  file: File,
  pageIndex: number,
  pageMeta?: PageMeta,
  existingCountOnPage = 0
): Promise<OverlayObject> {
  const safeName = sanitizeDownloadFilename(file.name || 'image.png', 'image.png');
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`"${safeName}" exceeds the 25 MB image size limit.`);
  }
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const fmt = validateImageBytes(rawBytes, safeName);
  const mime = fmt === 'jpeg' ? 'image/jpeg' : `image/${fmt}`;
  const dataUrl = await bytesToDataUrl(rawBytes, mime);
  const { width: natW, height: natH } = await measureImageDimensions(dataUrl);

  const pageW = pageMeta?.widthPt ?? 612;
  const pageH = pageMeta?.heightPt ?? 792;
  const maxW = Math.max(80, Math.min(260, pageW * 0.55));
  const maxH = Math.max(80, Math.min(360, pageH * 0.55));

  const aspect = natH / Math.max(1, natW);
  let w = Math.min(maxW, Math.max(64, natW * 0.75));
  let h = w * aspect;
  if (h > maxH) {
    h = maxH;
    w = h / Math.max(0.05, aspect);
  }
  w = Math.round(w);
  h = Math.max(24, Math.round(h));

  const offset = (existingCountOnPage % 5) * 18;
  const x = Math.max(16, Math.min(pageW - w - 16, Math.round((pageW - w) / 2) + offset));
  const y = Math.max(16, Math.min(pageH - h - 16, Math.round((pageH - h) / 3) + offset));

  return {
    id: `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    pageIndex,
    kind: 'image',
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    dataUrl,
    aspectLocked: true,
  };
}

export async function dataUrlToPngBlob(dataUrl: string): Promise<Blob> {
  const { mime, bytes } = decodeImageDataUrl(dataUrl);
  if (mime === 'image/png') {
    return new Blob([new Uint8Array(bytes)], { type: 'image/png' });
  }
  const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width || 400;
    canvas.height = bmp.height || 200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bmp, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG conversion failed'))), 'image/png');
    });
  } finally {
    bmp.close();
  }
}

export function extractBase64ImageFromHtml(html: string): File | null {
  const m = /<img[^>]+src=["'](data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)["']/i.exec(html);
  if (!m) return null;
  try {
    const { mime, bytes } = decodeImageDataUrl(m[1]);
    const ext = mime.split('/')[1] || 'png';
    return new File([new Uint8Array(bytes)], `pasted-image.${ext}`, { type: mime });
  } catch {
    return null;
  }
}
