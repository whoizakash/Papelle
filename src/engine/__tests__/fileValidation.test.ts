import { describe, it, expect } from 'vitest';
import {
  clampPageDimensionPt,
  clampRenderScale,
  decodeImageDataUrl,
  hasPdfMagicHeader,
  sanitizeCssFontFamily,
  sanitizeDownloadFilename,
  sanitizeLinkUri,
  validateFontBytes,
  validateImageBytes,
  validatePdfInput,
} from '../fileValidation';

describe('fileValidation', () => {
  it('verifies %PDF- magic bytes and rejects disguised files', () => {
    const valid = new TextEncoder().encode('%PDF-1.7\n1 0 obj');
    const fake = new TextEncoder().encode('<script>alert(1)</script>');
    expect(hasPdfMagicHeader(valid)).toBe(true);
    expect(hasPdfMagicHeader(fake)).toBe(false);
    expect(() => validatePdfInput(valid, 'ok.pdf')).not.toThrow();
    expect(() => validatePdfInput(fake, 'evil.pdf')).toThrow(/valid PDF/);
    expect(() => validatePdfInput(new Uint8Array(0), 'empty.pdf')).toThrow(/empty/);
  });

  it('allows only PNG/JPEG/GIF/WebP magic bytes and rejects SVG/HTML payloads', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const svg = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    expect(validateImageBytes(png, 'img.png')).toBe('png');
    expect(() => validateImageBytes(svg, 'xss.svg')).toThrow(/supported raster image/);
  });

  it('validates font headers before FontFace instantiation', () => {
    const ttf = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0x00, 0x0f]);
    const woff2 = new TextEncoder().encode('wOF2test');
    const html = new TextEncoder().encode('<html>bad</html>');
    expect(() => validateFontBytes(ttf, 'good.ttf')).not.toThrow();
    expect(() => validateFontBytes(woff2, 'good.woff2')).not.toThrow();
    expect(() => validateFontBytes(html, 'bad.ttf')).toThrow(/valid TTF\/OTF\/WOFF/);
  });

  it('rejects dangerous URI schemes and allows safe links', () => {
    expect(sanitizeLinkUri('https://example.com/doc')).toBe('https://example.com/doc');
    expect(sanitizeLinkUri('mailto:team@example.com')).toBe('mailto:team@example.com');
    expect(sanitizeLinkUri('tel:+1234567890')).toBe('tel:+1234567890');
    expect(sanitizeLinkUri('#page=3')).toBe('#page=3');
    expect(sanitizeLinkUri('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkUri('tel:javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkUri('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeLinkUri('file:///etc/passwd')).toBeNull();
  });

  it('sanitizes download filenames and decodes base64 PNG data URLs', () => {
    expect(sanitizeDownloadFilename('../../etc/<bad>:"name?.pdf')).toBe('_bad___name_.pdf');
    const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const b64 = Buffer.from(pngBytes).toString('base64');
    const decoded = decodeImageDataUrl(`data:image/png;base64,${b64}`);
    expect(decoded.mime).toBe('image/png');
    expect(Array.from(decoded.bytes)).toEqual(Array.from(pngBytes));
    expect(() => decodeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
  });

  it('sanitizes CSS font-family strings and clamps page/canvas bounds', () => {
    expect(sanitizeCssFontFamily('Bad"Font\\;{}()Name\n')).toBe('BadFontName');
    expect(sanitizeCssFontFamily('";{}', 'Liberation Sans')).toBe('Liberation Sans');
    expect(clampPageDimensionPt(Number.NaN, 612)).toBe(612);
    expect(clampPageDimensionPt(999999, 612)).toBe(14400);
    expect(clampPageDimensionPt(5, 612)).toBe(36);
    const boundedScale = clampRenderScale(100000, 100000, 2);
    expect(boundedScale * 100000).toBeLessThanOrEqual(8192);
  });
});
