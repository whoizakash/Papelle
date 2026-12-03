import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as mupdf from 'mupdf';
import { parseToUnicodeCMap, repairSubsetTtfWithToUnicode } from '../ttfPatcher';

describe('ttfPatcher', () => {
  it('parses bfchar and bfrange ToUnicode CMaps accurately', () => {
    const sample = `
      beginbfchar
      <0001> <0041>
      <0002> <0042>
      endbfchar
      beginbfrange
      <0010> <0012> <0030>
      endbfrange
    `;
    const map = parseToUnicodeCMap(sample);
    expect(map.get(1)).toBe(0x41);
    expect(map.get(2)).toBe(0x42);
    expect(map.get(0x10)).toBe(0x30);
    expect(map.get(0x12)).toBe(0x32);
  });

  it('repairs a stripped subset FontFile2 stream so fontkit and pdf-lib can re-embed it', async () => {
    const baseDoc = await PDFDocument.create();
    baseDoc.registerFontkit(fontkit);
    const caladea = await baseDoc.embedFont(
      readFileSync(resolve('public/fonts/caladea-bold.ttf')),
      { subset: true }
    );
    const page = baseDoc.addPage([400, 200]);
    page.drawText('Hello World 123', { x: 40, y: 120, size: 18, font: caladea });
    const subBytes = await baseDoc.save();

    const mdoc = new mupdf.PDFDocument(subBytes);
    const p0 = mdoc.findPage(0);
    let ff2Bytes = new Uint8Array();
    let toUni = '';
    p0.get('Resources', 'Font').forEach((v) => {
      toUni = v.get('ToUnicode').readStream().asString();
      ff2Bytes = new Uint8Array(
        v.get('DescendantFonts').get(0).get('FontDescriptor').get('FontFile2').readStream().asUint8Array()
      );
    });

    const repaired = repairSubsetTtfWithToUnicode(ff2Bytes, toUni, 'Caladea-Bold');
    const parsed = fontkit.create(repaired as unknown as Buffer);
    expect(parsed.hasGlyphForCodePoint('H'.codePointAt(0)!)).toBe(true);
    expect(parsed.hasGlyphForCodePoint('Z'.codePointAt(0)!)).toBe(false);

    const outDoc = await PDFDocument.load(subBytes);
    outDoc.registerFontkit(fontkit);
    const reEmb = await outDoc.embedFont(repaired, { subset: true });
    outDoc.getPages()[0].drawText('Hold 321', { x: 40, y: 80, size: 18, font: reEmb });
    const outSaved = await outDoc.save();

    const verifyDoc = new mupdf.PDFDocument(outSaved);
    expect(verifyDoc.loadPage(0).search('Hold 321', {}).length).toBeGreaterThan(0);
  });

  it('bounds huge crafted ToUnicode bfrange loops and oversized streams without hanging', () => {
    const hugeRange = `
      beginbfrange
      <00000000> <FFFFFFFF> <0020>
      endbfrange
    `;
    const map = parseToUnicodeCMap(hugeRange);
    expect(map.size).toBeLessThanOrEqual(4097);

    const oversized = 'A'.repeat(600 * 1024);
    expect(parseToUnicodeCMap(oversized).size).toBe(0);
  });
});
