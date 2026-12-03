---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
# Testing Patterns

**Analysis Date:** 2026-12-02

## Test Framework

**Runner:**
- Vitest `^4.1.2` (observed `v4.1.12` at runtime)
- Config: None (uses default Vite/Vitest resolution with `vite.config.ts` and `tsconfig.json` `"types": ["vite/client", "vitest/globals"]`)

**Assertion Library:**
- Vitest built-in `expect` (`describe`, `it`, `expect` imported from `'vitest'`)
- Playwright `^1.65.1` (`chromium` from `'playwright'`) used for standalone browser verification scripts in `scripts/verify-*.mjs` (with `process.exit(1)` / `process.exitCode = 1` / `throw new Error(...)` assertions)

**Run Commands:**
```bash
npm test                                    # Run all Vitest unit tests once (vitest run)
npx vitest                                  # Run Vitest in watch mode
npx vitest run --coverage                   # Run Vitest with coverage (requires coverage provider)
node scripts/generate-test-pdfs.mjs         # Generate core PDF fixtures in test-fixtures/
node scripts/verify-phase1.mjs              # Run a Playwright verification script (expects dev server on :5174)
```

## Test File Organization

**Location:**
- Unit tests are co-located in `__tests__/` subdirectories alongside the modules under test:
  - `src/engine/__tests__/`
  - `src/features/pages/__tests__/`
- Browser E2E verification scripts and fixture generators live in `scripts/`.
- Binary PDF test fixtures live in `test-fixtures/` and verification screenshots are written to `screenshots/`.

**Naming:**
- Vitest unit tests: `<module>.test.ts` matching the target module name (`fontMatcher.test.ts` -> `fontMatcher.ts`).
- Browser verification scripts: `verify-<feature-or-phase>.mjs` (`verify-phase1.mjs`–`verify-phase6.mjs`, `verify-annotate-colors.mjs`, `verify-crop-and-hybrid.mjs`, `verify-eraser.mjs`, `verify-paragraph-edit.mjs`, `verify-seamless-font.mjs`, `verify-papelle-features.mjs`, `verify-wheel-zoom.mjs`).

**Structure:**
```text
pdf-editor/
├── src/
│   ├── engine/
│   │   ├── __tests__/
│   │   │   ├── fontMatcher.test.ts
│   │   │   ├── textGrouper.test.ts
│   │   │   └── ttfPatcher.test.ts
│   │   └── ...
│   └── features/
│       └── pages/
│           ├── __tests__/
│           │   └── pageOps.test.ts
│           └── pageOps.ts
├── scripts/
│   ├── generate-test-pdfs.mjs
│   ├── sync-assets.mjs
│   └── verify-*.mjs
└── test-fixtures/
    ├── 01-word-style.pdf
    ├── ...
    └── 15-cropbox-hybrid.pdf
```

## Test Structure

**Suite Organization:**
```typescript
import { describe, it, expect } from 'vitest';
import { getTtfFilename, matchPdfFont, stripSubsetPrefix } from '../fontMatcher';

describe('fontMatcher', () => {
  it('strips 6-letter PDF subset prefixes cleanly', () => {
    expect(stripSubsetPrefix('ABCDEF+Calibri-Bold')).toBe('Calibri-Bold');
    expect(stripSubsetPrefix('Helvetica')).toBe('Helvetica');
  });
});
```

**Patterns:**
- Each test file has a single top-level `describe('<module>', () => { ... })` block with focused `it(...)` cases.
- No global setup/teardown (`beforeEach` / `afterEach`) files are used; tests construct fresh inputs inline per test case.
- Common assertions: `expect(...).toBe(...)`, `expect(...).toEqual(...)`, `expect(...).toHaveLength(...)`, `expect(...).toBeCloseTo(..., 1)`, `expect(...).toBeGreaterThan(0)`.

## Mocking

**Framework:** Vitest (no `vi.mock`, `vi.fn`, or `vi.spyOn` calls are currently used in any test file).

**Patterns:**
- Instead of mocking PDF engines or DOM APIs, unit tests either:
  1. Exercise pure functions directly with minimal typed data builders (e.g., `makeItem(...)` in `src/engine/__tests__/textGrouper.test.ts`).
  2. Use real PDF libraries (`pdf-lib`, `@pdf-lib/fontkit`, `mupdf`) and real bundled `.ttf` assets from `public/fonts/` in Node (`src/engine/__tests__/ttfPatcher.test.ts`).

**What to Mock:**
- Pure unit tests keep external dependencies out by testing pure algorithms (`fontMatcher.ts`, `textGrouper.ts`, `pageOps.ts`) that take plain data structs (`RawTextItem`, `OutlineNode`).

**What NOT to Mock:**
- Real PDF font parsing, subsetting, and MuPDF search verification in `src/engine/__tests__/ttfPatcher.test.ts` intentionally run against real `pdf-lib`, `@pdf-lib/fontkit`, and `mupdf` WASM to catch binary layout and CMap bugs.
- Playwright `verify-*.mjs` scripts run against the real Vite dev/preview server, real workers, and real `mupdf` inspection of exported downloads.

## Fixtures and Factories

**Test Data:**
```typescript
// src/engine/__tests__/textGrouper.test.ts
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
```

**Location:**
- Inline factories live at the top of the test file that uses them (e.g., `makeItem` in `src/engine/__tests__/textGrouper.test.ts`).
- `scripts/generate-test-pdfs.mjs` generates core fixture PDFs into `test-fixtures/` using `pdf-lib`, `@pdf-lib/fontkit`, and fonts from `public/fonts/`:
  - `test-fixtures/01-word-style.pdf` through `test-fixtures/10-image-only.pdf`
- Additional scenario-specific fixtures in `test-fixtures/` are generated on demand by verification scripts:
  - `test-fixtures/10-scanned-text.pdf` (`scripts/verify-phase5.mjs`)
  - `test-fixtures/11-200pages.pdf` (`scripts/verify-phase6.mjs`)
  - `test-fixtures/12-subset-playbook.pdf` (`scripts/verify-seamless-font.mjs`)
  - `test-fixtures/13-image-delete.pdf` (`scripts/verify-papelle-features.mjs`)
  - `test-fixtures/14-tight-paragraph.pdf` (`scripts/verify-paragraph-edit.mjs`)
  - `test-fixtures/15-cropbox-hybrid.pdf` (`scripts/verify-crop-and-hybrid.mjs`)

## Coverage

**Requirements:** None enforced (no coverage threshold or CI pipeline config in repository).

**View Coverage:**
```bash
npx vitest run --coverage
```

**Observed Coverage Scope:**
- Unit tests cover 4 engine/helper modules (18 tests total, all passing):
  - `src/engine/__tests__/fontMatcher.test.ts` (4 tests)
  - `src/engine/__tests__/textGrouper.test.ts` (8 tests)
  - `src/engine/__tests__/ttfPatcher.test.ts` (2 tests)
  - `src/features/pages/__tests__/pageOps.test.ts` (4 tests)
- React UI components, Zustand store (`src/store/useAppStore.ts`), Web Worker (`src/workers/mupdf.worker.ts`), and browser rendering layers (`TextEditLayer.tsx`, `AnnotationLayer.tsx`, `FormLayer.tsx`) do not have Vitest/RTL tests and are verified via Playwright scripts instead.

## Test Types

**Unit Tests:**
- Run in Node via Vitest (`npm test`), testing pure TypeScript helpers and binary/TTF patching logic (`src/engine/__tests__/*.test.ts`, `src/features/pages/__tests__/pageOps.test.ts`).
- Note: `jsdom` (`^29.0.1`) is installed in `devDependencies`, though no current `.test.ts` or `.test.tsx` file mounts React components or sets a `jsdom` environment.

**Integration Tests:**
- `src/engine/__tests__/ttfPatcher.test.ts` performs an end-to-end Node integration check across `pdf-lib`, `@pdf-lib/fontkit`, `repairSubsetTtfWithToUnicode`, and `mupdf` (`PDFDocument.loadPage(0).search(...)`).

**E2E / Browser Verification Scripts:**
- Executed directly with Node (`node scripts/verify-*.mjs`) using Playwright `chromium`:
  - `scripts/verify-phase1.mjs`: Theme toggle, file upload, canvas pixel rendering, zoom, zero console errors, zero external network requests.
  - `scripts/verify-phase2.mjs`: Page duplicate, rotate, blank page insert, merge, undo.
  - `scripts/verify-phase3.mjs`: Inline `contenteditable` text edit, PDF export binary verification via `mupdf`, Find & Replace, diverse fixture loading.
  - `scripts/verify-phase4.mjs`: Highlight drag, typed signature, stamp, overlay commit, true redaction verification via `mupdf`.
  - `scripts/verify-phase5.mjs`: AcroForm filling, watermark, compression preview/apply, visual diff modal, local Tesseract.js OCR.
  - `scripts/verify-phase6.mjs`: Mobile (`390x844`) touch targets & overflow check, tablet (`820x1180`), 200-page virtualization (`mountedCanvases <= 25`), production `vite preview` offline Service Worker PWA & zero-network verification.
  - Feature-specific scripts: `scripts/verify-annotate-colors.mjs`, `scripts/verify-crop-and-hybrid.mjs`, `scripts/verify-eraser.mjs`, `scripts/verify-paragraph-edit.mjs`, `scripts/verify-seamless-font.mjs`, `scripts/verify-papelle-features.mjs`, `scripts/verify-wheel-zoom.mjs`.
- Note: Browser verification scripts target `http://localhost:5174/` (requiring a running dev server on port `5174`), except `scripts/verify-phase6.mjs` which also spawns `npx vite preview --port 4173 --strictPort`.

## Common Patterns

**Async Testing (Vitest):**
```typescript
// src/engine/__tests__/ttfPatcher.test.ts
it('repairs a stripped subset FontFile2 stream so fontkit and pdf-lib can re-embed it', async () => {
  const baseDoc = await PDFDocument.create();
  baseDoc.registerFontkit(fontkit);
  const caladea = await baseDoc.embedFont(
    readFileSync(resolve('public/fonts/caladea-bold.ttf')),
    { subset: true }
  );
  // ...
  const verifyDoc = new mupdf.PDFDocument(outSaved);
  expect(verifyDoc.loadPage(0).search('Hold 321', {}).length).toBeGreaterThan(0);
});
```

**Browser Error, Network & Export Verification (Playwright):**
```javascript
// scripts/verify-phase3.mjs & scripts/verify-phase1.mjs
const consoleErrors = [];
const externalRequests = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(err.message));
page.on('request', (req) => {
  const reqUrl = req.url();
  if (!reqUrl.startsWith(url) && !reqUrl.startsWith('data:') && !reqUrl.startsWith('blob:')) {
    externalRequests.push(reqUrl);
  }
});

// Inspect exported PDF bytes directly with MuPDF
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: 'Download' }).click(),
]);
const exportedBytes = readFileSync(await download.path());
const exportedDoc = new mupdf.PDFDocument(exportedBytes);
```

---

*Testing analysis: 2026-12-02*
