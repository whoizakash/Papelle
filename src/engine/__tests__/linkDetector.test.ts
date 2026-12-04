import { describe, it, expect } from 'vitest';
import { detectTextLinksOnPage } from '../linkDetector';
import type { TextBlock } from '../../types/papelle';

function makeBlock(text: string): TextBlock {
  return {
    id: 'b1',
    pageIndex: 0,
    x: 50,
    y: 100,
    width: 300,
    height: 12,
    fontSize: 11,
    lineHeight: 1.2,
    fontFamily: 'Liberation Sans',
    matchedFont: 'Liberation Sans',
    isSubstituted: false,
    fontWeight: 400,
    isItalic: false,
    color: '#000000',
    letterSpacing: 0,
    align: 'left',
    angleDeg: 0,
    dir: 'ltr',
    text,
    lines: [
      {
        id: 'l1',
        items: [],
        text,
        x: 50,
        y: 100,
        baselineY: 680,
        width: 300,
        height: 12,
        fontSize: 11,
        fontFamily: 'Liberation Sans',
        matchedFont: 'Liberation Sans',
        isSubstituted: false,
        fontWeight: 400,
        isItalic: false,
        color: '#000000',
        letterSpacing: 0,
        angleDeg: 0,
        dir: 'ltr',
      },
    ],
  };
}

describe('linkDetector', () => {
  it('auto-detects external URLs, emails, and formatted phone numbers', () => {
    const blocks = [
      makeBlock('Visit https://www.linkedin.com/in/akashshekar or email hello@papelle.app or +1 (415) 555-0192'),
    ];
    const detected = detectTextLinksOnPage(blocks, 0, []);
    const uris = detected.map((l) => l.uri);
    expect(uris).toContain('https://www.linkedin.com/in/akashshekar');
    expect(uris).toContain('mailto:hello@papelle.app');
    expect(uris).toContain('tel:+1(415)555-0192');
  });

  it('deduplicates detected links that overlap existing embedded PDF links', () => {
    const blocks = [makeBlock('https://example.com')];
    const detected = detectTextLinksOnPage(blocks, 0, [
      {
        id: 'emb-1',
        pageIndex: 0,
        rect: [50, 100, 350, 112],
        uri: 'https://example.com',
        source: 'embedded',
        linkIndex: 0,
      },
    ]);
    expect(detected).toHaveLength(1);
    expect(detected[0].source).toBe('embedded');
  });
});
