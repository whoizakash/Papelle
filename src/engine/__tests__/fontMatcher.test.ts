import { describe, it, expect } from 'vitest';
import { getTtfFilename, matchPdfFont, stripSubsetPrefix } from '../fontMatcher';

describe('fontMatcher', () => {
  it('strips 6-letter PDF subset prefixes cleanly', () => {
    expect(stripSubsetPrefix('ABCDEF+Calibri-Bold')).toBe('Calibri-Bold');
    expect(stripSubsetPrefix('Helvetica')).toBe('Helvetica');
  });

  it('maps common Windows/Mac/PDF fonts to metric-compatible bundled fonts', () => {
    const calibri = matchPdfFont('XYZABC+Calibri-Bold');
    expect(calibri.matchedFamily).toBe('Carlito');
    expect(calibri.weight).toBe(700);
    expect(calibri.isSubstituted).toBe(true);

    const times = matchPdfFont('TimesNewRomanPS-ItalicMT');
    expect(times.matchedFamily).toBe('Liberation Serif');
    expect(times.isItalic).toBe(true);

    const mono = matchPdfFont('Consolas');
    expect(mono.matchedFamily).toBe('Liberation Mono');

    const exact = matchPdfFont('Carlito');
    expect(exact.matchedFamily).toBe('Carlito');
    expect(exact.isSubstituted).toBe(false);
  });

  it('resolves exact local TTF filenames for weight and italic variants', () => {
    expect(getTtfFilename('Liberation Sans', 700, true)).toBe('liberationsans-bolditalic.ttf');
    expect(getTtfFilename('Caladea', 400, false)).toBe('caladea-regular.ttf');
  });

  it('preserves Standard-14 fonts and never turns sans-serif fonts into serif', () => {
    const helv = matchPdfFont('Helvetica-Bold-1234', { isSerif: true });
    expect(helv.standard14Font).toBe('HelveticaBold');
    expect(helv.matchedFamily).toBe('Liberation Sans');
    expect(helv.isSubstituted).toBe(false);

    const roboto = matchPdfFont('ABCDEF+Roboto-Medium', { isSerif: true });
    expect(roboto.matchedFamily).toBe('Liberation Sans');
  });
});
