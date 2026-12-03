import { describe, it, expect } from 'vitest';
import { groupTextItemsIntoBlocks, normalizeLigatures } from '../textGrouper';
import type { RawTextItem } from '../../types/papelle';

function makeItem(
  id: string,
  str: string,
  x: number,
  baselineY: number,
  width = 100,
  fontSize = 12,
  fontName = 'Helvetica',
  angleRad = 0
): RawTextItem {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return {
    id,
    str,
    dir: 'ltr',
    transform: [fontSize * cos, fontSize * sin, -fontSize * sin, fontSize * cos, x, baselineY],
    width,
    height: fontSize,
    fontName,
    fontFamily: fontName,
    fontWeight: 400,
    isItalic: false,
    color: '#000000',
    hasEOL: false,
  };
}

describe('textGrouper', () => {
  it('normalizes standard PDF ligatures', () => {
    expect(normalizeLigatures('o\uFB03ce \uFB01le \uFB02ower')).toBe('office file flower');
  });

  it('groups fragmented items on the same baseline into one line and adjacent lines into a paragraph', () => {
    const items: RawTextItem[] = [
      makeItem('1', 'Hello', 60, 700, 30, 12),
      makeItem('2', 'world', 94, 700, 32, 12),
      makeItem('3', 'Second line of paragraph', 60, 684, 130, 12),
    ];
    const blocks = groupTextItemsIntoBlocks(items, 0, 612, 792);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].lines).toHaveLength(2);
    expect(blocks[0].text).toBe('Hello world\nSecond line of paragraph');
  });

  it('keeps multi-column lines separated instead of merging across wide column gaps', () => {
    const items: RawTextItem[] = [
      makeItem('1', 'Left column text', 54, 680, 140, 11),
      makeItem('2', 'Right column text', 330, 680, 140, 11),
    ];
    const blocks = groupTextItemsIntoBlocks(items, 0, 612, 792);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].text).toBe('Left column text');
    expect(blocks[1].text).toBe('Right column text');
  });

  it('detects RTL text direction', () => {
    const items: RawTextItem[] = [makeItem('1', 'مرحبا بالعالم', 300, 700, 90, 14)];
    const blocks = groupTextItemsIntoBlocks(items, 0, 612, 792);
    expect(blocks[0].dir).toBe('rtl');
  });

  it('preserves rotated text angle independently', () => {
    const items: RawTextItem[] = [
      makeItem('1', 'Normal title', 60, 720, 120, 16),
      makeItem('2', 'Rotated stamp', 40, 350, 100, 12, 'Helvetica', Math.PI / 2),
    ];
    const blocks = groupTextItemsIntoBlocks(items, 0, 612, 792);
    expect(blocks).toHaveLength(2);
    expect(Math.round(blocks[1].angleDeg)).toBe(90);
  });

  it('splits inline bold and regular runs on the same baseline so style is never overwritten', () => {
    const boldItem = { ...makeItem('1', 'Label:', 60, 700, 40, 12, 'Helvetica-Bold'), fontWeight: 700 };
    const regItem = { ...makeItem('2', 'Value text', 105, 700, 60, 12, 'Helvetica'), fontWeight: 400 };
    const blocks = groupTextItemsIntoBlocks([boldItem, regItem], 0, 612, 792);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].fontWeight).toBe(700);
    expect(blocks[1].fontWeight).toBe(400);
  });

  it('keeps tightly-spaced multi-line paragraph items separated in line mode', () => {
    const items: RawTextItem[] = [
      makeItem('1', 'The goal is to make the character feel real across different moments:', 42, 650, 480, 10),
      makeItem('2', 'taking a mirror selfie, sitting in a cafe, walking through a city.', 42, 638, 460, 10),
      makeItem('3', 'The scene can change, but the character identity should stay consistent.', 42, 626, 470, 10),
    ];
    const blocks = groupTextItemsIntoBlocks(items, 0, 612, 792, [], 'line');
    expect(blocks).toHaveLength(3);
    expect(blocks[0].text).toBe('The goal is to make the character feel real across different moments:');
    expect(blocks[1].text).toBe('taking a mirror selfie, sitting in a cafe, walking through a city.');
    expect(blocks[2].text).toBe('The scene can change, but the character identity should stay consistent.');
  });

  it('merges mid-word hybrid fallback font runs on the same baseline', () => {
    const basePart = makeItem('1', '1. CHARACTER FOUNDATION', 42, 600, 140, 12, 'SubsetFontA');
    const fallbackPart = makeItem('2', 'SSS', 182.2, 600, 18, 12, 'LiberationSans');
    const blocks = groupTextItemsIntoBlocks([basePart, fallbackPart], 0, 612, 792, [], 'line');
    expect(blocks).toHaveLength(1);
    expect(blocks[0].text).toBe('1. CHARACTER FOUNDATIONSSS');
    expect(blocks[0].width).toBeCloseTo(158.2, 1);
  });

  it('keeps icon-separated contact row segments independent and never swallows intervening icon glyphs', () => {
    const iconPhone = { ...makeItem('i1', '\uF095', 30, 700, 9, 9.5, 'FontAwesome'), color: '#3b82f6' };
    const phoneNum = makeItem('t1', '8197275594', 44, 700, 56, 9.5, 'Inter');
    const iconAt = { ...makeItem('i2', '\uF1FA', 110, 700, 9, 9.5, 'FontAwesome'), color: '#3b82f6' };
    const email = makeItem('t2', 'akashshekar790@gmail.com', 124, 700, 128, 9.5, 'Inter');
    const iconLink = { ...makeItem('i3', '\uF0C1', 262, 700, 9, 9.5, 'FontAwesome'), color: '#3b82f6' };
    const linkedin = makeItem('t3', 'https://www.linkedin.com/in/akashshekar', 276, 700, 175, 9.5, 'Inter');
    const iconPin = { ...makeItem('i4', '\uF041', 461, 700, 9, 9.5, 'FontAwesome'), color: '#3b82f6' };
    const city = makeItem('t4', 'Bengaluru', 475, 700, 48, 9.5, 'Inter');

    const blocks = groupTextItemsIntoBlocks(
      [iconPhone, phoneNum, iconAt, email, iconLink, linkedin, iconPin, city],
      0,
      612,
      792,
      [],
      'line'
    );
    expect(blocks.map((b) => b.text)).toEqual([
      '8197275594',
      'akashshekar790@gmail.com',
      'https://www.linkedin.com/in/akashshekar',
      'Bengaluru',
    ]);
  });

  it('keeps text segments separated across vector graphic barriers and trailing-space gaps', () => {
    const items: RawTextItem[] = [
      makeItem('1', 'Phone   ', 40, 680, 50, 10, 'Inter'),
      makeItem('2', 'Email', 100, 680, 30, 10, 'Inter'),
    ];
    // Vector icon drawn in the gap at x=86..94, top-down y=680 baseline => topY=103.2
    const blocks = groupTextItemsIntoBlocks(items, 0, 612, 792, [], 'line', [
      { x: 86, y: 103, width: 8, height: 10 },
    ]);
    expect(blocks.map((b) => b.text)).toEqual(['Phone', 'Email']);
  });
});
