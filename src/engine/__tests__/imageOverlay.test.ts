import { describe, it, expect } from 'vitest';
import { extractBase64ImageFromHtml } from '../imageOverlay';

describe('imageOverlay clipboard extraction', () => {
  it('extracts valid raster base64 img tags from pasted HTML and rejects SVG', () => {
    const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const b64 = Buffer.from(pngBytes).toString('base64');
    const file = extractBase64ImageFromHtml(`<img src="data:image/png;base64,${b64}" alt="clip">`);
    expect(file).not.toBeNull();
    expect(file?.type).toBe('image/png');

    const svgFile = extractBase64ImageFromHtml('<img src="data:image/svg+xml;base64,PHN2Zz4=">');
    expect(svgFile).toBeNull();

    const remoteFile = extractBase64ImageFromHtml('<img src="https://evil.example/track.png">');
    expect(remoteFile).toBeNull();
  });
});
