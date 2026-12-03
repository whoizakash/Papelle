---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
# Codebase Concerns

**Analysis Date:** 2026-12-02

## Tech Debt

**Monolithic Layer & Worker Files:**
- Issue: Core UI layers and worker dispatch are concentrated in oversized single files mixing pointer state, DOM rendering, coordinate math, and PDF mutation calls.
- Files: `src/features/annotate/AnnotationLayer.tsx` (1,202 lines), `src/features/edit-text/TextEditLayer.tsx` (870 lines), `src/workers/mupdf.worker.ts` (858 lines), `src/features/annotate/AnnotateContextualBar.tsx` (612 lines), `src/store/useAppStore.ts` (612 lines), `src/features/tools/DocumentToolsModals.tsx` (528 lines)
- Impact: Increases regression risk when changing pointer/keyboard interactions, hinders isolated unit testing, and causes broad re-renders across annotation and text-edit overlays.
- Fix approach: Split `AnnotationLayer.tsx` into per-kind overlay renderers and drag/resize hooks; decompose `mupdf.worker.ts` switch cases into typed handler modules; split `DocumentToolsModals.tsx` into per-tool lazy modals.

**Duplicated Text Enrichment & Hint-Matching Logic:**
- Issue: `FindReplaceBar.tsx` duplicates the MuPDF-to-pdf.js font-hint enrichment pipeline from `TextEditLayer.tsx` using an older bounding-box overlap heuristic (`hints.find(...)`) instead of `TextEditLayer.tsx`'s baseline-distance matching (`bestBaselineDist`) and normalized font-key lookup (`normEmb`/`normCss`).
- Files: `src/features/edit-text/TextEditLayer.tsx`, `src/features/edit-text/FindReplaceBar.tsx`
- Impact: Find & Replace can resolve different `embeddedFontKey` or baseline values than inline editing, risking font mismatches during bulk replacement.
- Fix approach: Extract a shared `extractEnrichedPageTextBlocks()` engine helper used by both `TextEditLayer.tsx` and `FindReplaceBar.tsx`.

**Duplicate MuPDF WASM Binary in Build Output:**
- Issue: `scripts/sync-assets.mjs` copies `node_modules/mupdf/dist/mupdf-wasm.wasm` (10,172.5 KB) to `public/wasm/mupdf-wasm.wasm` (loaded via `locateFile` in `src/workers/mupdf.worker.ts`), while `vite build` also emits `dist/assets/mupdf-wasm-*.wasm` (10,172.5 KB) from `import('mupdf')`.
- Files: `scripts/sync-assets.mjs`, `src/workers/mupdf.worker.ts`, `vite.config.ts`
- Impact: Inflates `dist/` by ~10.2 MB (total `dist/` is 56.70 MB across 294 files) and doubles MuPDF WASM storage in the Workbox PWA precache.
- Fix approach: Configure Rollup/Vite asset handling or `mupdf` locateFile so only one copy of `mupdf-wasm.wasm` is emitted and precached.

**Blocking `window.prompt` Dialogs & Direct Store Mutation:**
- Issue: Sticky-note and link creation use synchronous `window.prompt(...)`, and drag/slider interactions mutate Zustand state directly via `useAppStore.setState(...)` outside undo-tracked actions.
- Files: `src/features/annotate/AnnotationLayer.tsx`, `src/features/edit-text/TextEditLayer.tsx`, `src/features/annotate/AnnotateContextualBar.tsx`
- Impact: `window.prompt` blocks the main thread and breaks in embedded/PWA contexts; `setState` mutations during drags rely on `pointerup` closure state and do not persist to IndexedDB until commit.
- Fix approach: Replace `window.prompt` with an Apple-style `ModalSheet` popover and keep transient drag geometry in component state or a dedicated transient store slice.

**Test Files Excluded from TypeScript Build Checks:**
- Issue: `tsconfig.json` excludes `"src/**/__tests__"` from `tsc -b`, so `npm run build` never type-checks test files.
- Files: `tsconfig.json`, `src/engine/__tests__/ttfPatcher.test.ts`
- Impact: Type drift in test mocks or engine APIs can accumulate unnoticed until Vitest fails at runtime.
- Fix approach: Add a dedicated `tsconfig.test.json` or include test files in a CI `tsc --noEmit` check.

## Known Bugs

**CropBox Origin Offset Ignored in Overlays, Redaction, OCR & Headers/Watermarks:**
- Issue/Symptoms: While `src/engine/textEditor.ts` offsets coordinates by `page.getCropBox()` (`cropBox.x`, `cropBox.y`), `annotEngine.ts`, `ocrClient.ts`, `pageOps.ts` (`applyHeaderFooterBates`), `DocumentToolsModals.tsx` (`applyWatermark`), and `mupdf.worker.ts` (`redactRects`, `redactImageRect`, `createAnnotation`) omit `CropBox` origin offsets. Meanwhile `getPageImageRects` and `eraseMarkups` in `mupdf.worker.ts` explicitly subtract `bounds[0], bounds[1]`.
- Files: `src/engine/annotEngine.ts`, `src/workers/mupdf.worker.ts`, `src/engine/ocrClient.ts`, `src/features/pages/pageOps.ts`, `src/features/tools/DocumentToolsModals.tsx`, `src/features/pages/PagesModals.tsx`
- Trigger: Annotating, redacting, OCRing, watermarking, or cropping a PDF whose `CropBox` origin is non-zero (e.g., `[0, 24, 612, 796]`) shifts committed annotations/redactions or clips content inconsistently.
- Workaround: Avoid combining non-zero `CropBox` PDFs with overlay/redaction/watermark commits until `CropBox` offsets are normalized across both `pdf-lib` and `mupdf.worker.ts`.

**OCR Blocks Desynchronize Across Page Reorder, Insert, Delete, and Undo:**
- Symptoms: `ocrBlocksByPage` is keyed by 0-based `pageIndex` in `useAppStore.ts` and is never remapped or cleared on page rearrangement/insertion/deletion or `undo`/`redo`. In `TextEditLayer.tsx`, when `ocrBlocks` is present on a page, it completely replaces extracted native `blocks`.
- Files: `src/store/useAppStore.ts`, `src/features/edit-text/TextEditLayer.tsx`
- Trigger: Run OCR on page 2, then delete page 1 or insert a blank page before page 2; old page 2 OCR boxes render over the wrong page.
- Workaround: Re-run OCR after page structure changes or reopen the file.

**`estimateItemColors` Operator-List Index Drift:**
- Symptoms: `estimateItemColors` in `src/engine/pdfjsClient.ts` pushes a fill color per `showText`/`showSpacedText`/`nextLineShowText` operator without tracking `OPS.save`/`OPS.restore` graphics state or 1:1 correspondence with `textContent.items` (where empty `str` items are skipped).
- Files: `src/engine/pdfjsClient.ts`
- Trigger: PDFs with `q`/`Q` color scopes, Form XObjects, or split `TJ` runs get misattributed text colors in `FindReplaceBar.tsx` and unmatched `TextEditLayer` items.
- Workaround: `TextEditLayer.tsx` overrides `color` from MuPDF `getPageFontHints` when a baseline match is found.

**Page Resize Clips Content Instead of Scaling:**
- Symptoms: `resizePages` in `src/workers/mupdf.worker.ts` overwrites `MediaBox` and `CropBox` to `[0, 0, req.width, req.height]` without scaling or centering existing content streams.
- Files: `src/workers/mupdf.worker.ts`, `src/features/pages/PagesModals.tsx`
- Trigger: Resizing a Letter (612×792) page with content near margins down to A4 width (595 pt) clips right-edge content.
- Workaround: None; avoid resizing pages with content near the target boundary.

**Playwright Verification Script Drift:**
- Symptoms: `scripts/verify-phase3.mjs` and `scripts/verify-paragraph-edit.mjs` still click `getByRole('button', { name: 'Apply' })` inside `TextInspector.tsx`, which was replaced by `'Done'` plus auto-commit on blur. All dev-server Playwright scripts also hardcode `http://localhost:5174/` instead of Vite's default port `5173`.
- Files: `scripts/verify-phase3.mjs`, `scripts/verify-paragraph-edit.mjs`, `scripts/verify-papelle-features.mjs`, `src/features/edit-text/TextInspector.tsx`
- Trigger: Running `node scripts/verify-phase3.mjs` or `node scripts/verify-paragraph-edit.mjs` against the current UI times out waiting for the removed `'Apply'` button.
- Workaround: Use `scripts/verify-seamless-font.mjs` or `scripts/verify-papelle-features.mjs` (which use `'Done'` / auto-commit on click-away) on port `5174`.

## Security Considerations

**Unvalidated Link Annotation URIs & `contentEditable` Paste:**
- Risk: `AnnotationLayer.tsx` (`link` subtool) and `TextEditLayer.tsx` (`makeLink`) accept arbitrary strings from `window.prompt` into `page.createLink(rect, uri)` without scheme allowlisting (allowing `javascript:` or `data:` links in exported PDFs). Additionally, `contentEditable` editors in `AnnotationLayer.tsx` and `TextEditLayer.tsx` lack an `onPaste` plain-text handler, allowing rich HTML/styles from external clipboards into the DOM until blur.
- Files: `src/features/annotate/AnnotationLayer.tsx`, `src/features/edit-text/TextEditLayer.tsx`
- Current mitigation: Text commits read `.innerText` rather than `.innerHTML`, and `pdf-lib`/`mupdf` render plain strings on commit.
- Recommendations: Validate link URIs against `http:`, `https:`, `mailto:`, or `#page=` patterns; intercept `onPaste` on `contentEditable` elements to insert plain text only.

**Decrypted PDF Bytes Persisted in IndexedDB:**
- Risk: When a password-protected PDF is unlocked, `openPdfFile` in `src/store/useAppStore.ts` stores `decryptedBytes` in state and `scheduleAutosave` writes those unencrypted bytes to IndexedDB (`papelle-local-db`) after 800 ms, persisting plaintext document contents locally until manually cleared.
- Files: `src/store/useAppStore.ts`, `src/engine/idbSession.ts`, `src/workers/mupdf.worker.ts`
- Current mitigation: "Clear local data" button in `DropZone.tsx`, `App.tsx`, and `MoreToolsContextualBar.tsx` clears IndexedDB stores and theme storage.
- Recommendations: Skip autosaving unlocked/previously encrypted documents to IndexedDB, or prompt the user before caching decrypted bytes on disk.

**Comma-Only Escaping in MuPDF Encryption Options:**
- Risk: `encrypt` in `src/workers/mupdf.worker.ts` escapes only commas (`s.replace(/,/g, '\\,')`) when building the `saveToBuffer` option string (`encrypt=aes-256,user-password=...,owner-password=...`).
- Files: `src/workers/mupdf.worker.ts`
- Current mitigation: Passes passwords directly inside the Web Worker without external transmission.
- Recommendations: Escape backslashes and verify MuPDF option-string parsing for passwords containing `\`, `=`, or quotes.

## Performance Bottlenecks

**Oversized Unsplit JS Bundle & Heavy PWA Precache:**
- Problem: `dist/assets/index-*.js` is **2,138.00 KB** (single unsplit bundle) and total `dist/` is **56.70 MB** across 294 files; `vite-plugin-pwa` precaches all JS, WASM, both SIMD and non-SIMD Tesseract cores, `eng.traineddata.gz` (10.67 MB), 20 TTFs, all pdf.js `.bcmap` files, and duplicate `mupdf-wasm.wasm` files (`maximumFileSizeToCacheInBytes: 15 MB`).
- Files: `vite.config.ts`, `src/app/App.tsx`, `src/engine/ocrClient.ts`, `scripts/sync-assets.mjs`
- Cause: Zero `React.lazy` / dynamic `import()` code splitting (e.g., `tesseract.js`, `fflate`, `DocumentToolsModals`, `PagesModals` are eagerly bundled into the entry chunk) and broad `globPatterns` in Workbox config.
- Improvement path: Lazy-load `ocrClient.ts`, `DocumentToolsModals.tsx`, and `PagesModals.tsx`; configure Rollup `manualChunks`; precache core app shell + essential WASM/fonts while caching `tessdata` and extra CMaps on demand.

**Redundant Full-Document Cloning & No Worker Document Reuse:**
- Problem: Every call in `src/engine/mupdfClient.ts` copies the full PDF buffer (`new Uint8Array(bytes)`) and posts it to the worker without a transfer list, and `src/workers/mupdf.worker.ts` opens and parses a fresh `new mupdf.PDFDocument(req.bytes)` on every single request without calling `.destroy()` on `PDFDocument`, `PDFPage`, `StructuredText`, `Pixmap`, or `Buffer` instances.
- Files: `src/engine/mupdfClient.ts`, `src/workers/mupdf.worker.ts`
- Cause: Stateless worker RPC design relies solely on JS GC for Emscripten/MuPDF WASM objects and duplicates `ArrayBuffer` memory across worker boundaries.
- Improvement path: Explicitly `.destroy()` temporary MuPDF objects (`doc`, `page`, `stext`, `pixA`/`pixB`, `buf`) in `finally` blocks, cache the active `PDFDocument` by revision hash for read-only queries (`getPageFontHints`, `extractPageFonts`, `getPageImageRects`), and transfer buffers where safe.

**Sequential Page Metadata Scan & Repeated Reloads on Every Edit:**
- Problem: `applyDocumentEdit`, `undo`, and `redo` in `src/store/useAppStore.ts` reload the entire `pdf.js` document, call `getPagesMeta(doc)` (which sequentially awaits `doc.getPage(1..N)`), and call `mupdfClient.getWidgets(nextBytes)` on every single text/annotation/page edit.
- Files: `src/store/useAppStore.ts`, `src/engine/pdfjsClient.ts`
- Cause: Whole-document immutable `Uint8Array` replacement pipeline coupled with sequential `for (let i = 1; i <= doc.numPages; i++)` metadata extraction.
- Improvement path: Batch or parallelize `getPagesMeta` for visible ranges, preserve unchanged `PageMeta` entries on single-page edits, and lazily fetch form widgets only when AcroForm dictionaries exist.

**Eager `getPageImageRects` Calls & Sequential `FindReplaceBar` Search:**
- Problem: Entering `annotate` mode fires `mupdfClient.getPageImageRects` for every visible `PageCard` simultaneously regardless of selected subtool (`AnnotationLayer.tsx`). `FindReplaceBar.tsx` loops sequentially across every page calling `extractPageTextItems`, `getPageFontHints`, and in `replaceAll` runs `commitTextBlockEdit` (MuPDF redaction + `pdf-lib` load/save) per matched block.
- Files: `src/features/annotate/AnnotationLayer.tsx`, `src/features/edit-text/FindReplaceBar.tsx`
- Cause: Per-page worker roundtrips and per-block PDF re-serialization instead of batching replacements per page or document.
- Improvement path: Fetch `getPageImageRects` only when `add-image` / image-selection is active; batch `replaceAll` redactions per page and serialize with `pdf-lib` once.

**Uncancelled Thumbnail Renders & Unthrottled Font Canvas Calibration:**
- Problem: `ThumbnailSidebar.tsx` ignores the `cancel()` handle returned by `renderPdfJsPage`, and `TextEditLayer.tsx` creates a new `<canvas>` inside `calibrateCssLetterSpacing` on every text block click.
- Files: `src/features/pages/ThumbnailSidebar.tsx`, `src/features/edit-text/TextEditLayer.tsx`, `src/engine/pdfjsClient.ts`
- Cause: `ThumbnailSidebar.tsx` tracks `inView` but never invokes `res.cancel()` on fast scroll; `calibrateCssLetterSpacing` does not reuse a module-level measurement canvas.
- Improvement path: Store and call `cancel()` in `SortableThumbItem` cleanup and reuse a singleton offscreen measurement canvas.

## Fragile Areas

**Embedded Subset Font Repair (`ttfPatcher.ts` & `mupdf.worker.ts`):**
- Files: `src/engine/ttfPatcher.ts`, `src/workers/mupdf.worker.ts`, `src/engine/textEditor.ts`
- Why fragile: `repairSubsetTtfWithToUnicode` builds a BMP-only Format 4 `cmap` (`0x20..0xFFFF`), drops multi-character ligature/surrogate `/ToUnicode` mappings, hardcodes `OS/2` weight (`400`) and `xAvgCharWidth` (`500`), leaves SFNT table checksums zeroed (`0`), and only repairs `FontFile2` (TrueType) streams—leaving Type 1 (`FontFile`) and CFF/CIDFontType0C (`FontFile3` non-OpenType) subsets un-reusable.
- Safe modification: Test changes against subsetted Word, LaTeX, and multi-script PDFs (`test-fixtures/04-latex-academic.pdf`, `06-unicode-ligatures.pdf`, `12-subset-playbook.pdf`) via `ttfPatcher.test.ts` and round-trip `mupdf` search verification.
- Test coverage: `src/engine/__tests__/ttfPatcher.test.ts` tests only basic `bfchar`/`bfrange` parsing and one `Caladea-Bold` `pdf-lib` subset case; CFF/Type1, CIDToGIDMap streams, and non-BMP/ligature CMaps are untested.

**In-Place Text Redaction + Re-Insertion (`textEditor.ts` & `TextEditLayer.tsx`):**
- Files: `src/engine/textEditor.ts`, `src/features/edit-text/TextEditLayer.tsx`, `src/features/edit-text/textEditCallbacks.ts`
- Why fragile: Committing an edit relies on a two-engine handoff: MuPDF `redactRects` removes original glyphs inside `[x - 0.8, y - 0.8, x + w + 1.2, y + h + 1.2]` and then `pdf-lib` re-draws replacement text. Slight baseline/margin misalignments can erase adjacent lines or fail to erase descenders, and `runSerializedFlush` uses module-level mutable globals (`currentActions`, `inFlightFlush`) that only track one active editor instance across the whole app.
- Safe modification: Preserve `runSerializedFlush` ordering when switching tools or clicking another text block, and verify edited PDFs with MuPDF text search (`oldHits === 0`, `newHits > 0`).
- Test coverage: Zero Vitest unit/integration tests for `textEditor.ts`, `textEditCallbacks.ts`, or `TextEditLayer.tsx`.

**Mixed Coordinate Systems Across Engines:**
- Files: `src/engine/textGrouper.ts`, `src/engine/textEditor.ts`, `src/engine/annotEngine.ts`, `src/workers/mupdf.worker.ts`, `src/features/annotate/AnnotationLayer.tsx`
- Why fragile: UI layers and `OverlayObject` store top-down points relative to `CropBox`, `pdf.js` `getTextContent` transforms into top-down viewport space, `mupdf` `stext`/`getBounds()` returns coordinates including `CropBox`/`MediaBox` `bounds[0..1]`, and `pdf-lib` uses bottom-up coordinates requiring explicit `cropBox.x`/`cropBox.y` offsets.
- Safe modification: Normalize all worker inputs/outputs relative to `page.getBounds()` and use `page.getCropBox()` consistently in every `pdf-lib` writer.
- Test coverage: `verify-crop-and-hybrid.mjs` covers one CropBox text-edit scenario; no unit tests cover `annotEngine.ts` or `mupdf.worker.ts` coordinate math.

## Scaling Limits

**Unbounded Undo/Redo Full-PDF Snapshots in RAM:**
- Current capacity: `undoStack` and `redoStack` in `src/store/useAppStore.ts` have no length cap and retain `beforeBytes: Uint8Array` and `afterBytes: Uint8Array` (full PDF copies) for every `DocumentCommand`.
- Limit: Editing a 25 MB PDF 20 times retains ~500+ MB of byte arrays in JS heap (plus IndexedDB autosave writes of full `bytes`), risking browser tab OOM crashes on mobile/low-RAM devices.
- Scaling path: Cap `undoStack` depth (e.g., 15–25 binary snapshots or memory budget), deduplicate shared `Uint8Array` references cleanly, or offload historical snapshots to IndexedDB.

**DOM Nodes & IntersectionObservers for Very Large PDFs:**
- Current capacity: `PageViewport.tsx` and `ThumbnailSidebar.tsx` virtualize `<canvas>` rendering via `IntersectionObserver`, keeping mounted canvases bounded (verified for 200 pages in `scripts/verify-phase6.mjs`).
- Limit: All `pagesMeta.length` outer `PageCard` and `SortableThumbItem` wrapper nodes and 3 `IntersectionObserver` instances per page remain mounted in the DOM; combined with sequential `getPagesMeta(doc)` on every edit, documents >1,000 pages will suffer slow opens, multi-second edit roundtrips, and high DOM/observer overhead.
- Scaling path: Replace static `.map()` lists in `PageViewport.tsx` and `ThumbnailSidebar.tsx` with true windowed virtualization and incremental/cached `PageMeta` updates.

**Single-Language Hardcoded Tesseract OCR Worker:**
- Current capacity: `src/engine/ocrClient.ts` hardcodes `'eng'` traineddata (10.67 MB gzipped) and `/wasm/tesseract-core-simd-lstm.wasm.js`, creating and terminating a fresh worker on every single-page OCR invocation.
- Limit: Non-English PDFs fail recognition accuracy, browsers/environments without WASM SIMD fail instead of falling back to `tesseract-core-lstm.wasm.js`, and OCRing dozens of pages sequentially re-initializes the WASM worker each time and renders at fixed `ocrScale = 2.0`.
- Scaling path: Reuse a cached OCR worker pool, feature-detect WASM SIMD before choosing `corePath`, and support selectable/on-demand `tessdata` language packs.

## Dependencies at Risk

**`pdf-lib` (`^1.17.1`):**
- Risk: Unmaintained upstream since 2021 (`1.17.1` is the final release); lacks modern PDF 2.0 support, CFF font subsetting, and active security/bug fixes, and already requires `@pdf-lib/fontkit` plus custom `ttfPatcher.ts` binary repairs.
- Impact: Any PDF using unsupported font encodings, object streams edge cases, or newer encryption/compression fails in `textEditor.ts`, `annotEngine.ts`, or `ocrClient.ts` (`PDFDocument.load` / `save`).
- Migration plan: Gradually shift text/overlay/form/watermark serialization into `mupdf` (`mupdf.worker.ts`) or evaluate an actively maintained fork (e.g., `@cantoo/pdf-lib`).

**`tesseract.js` (`^7.0.0`) & `@tesseract.js-data/eng` (`^1.0.0`):**
- Risk: Adds ~24.5 MB of WASM/JS/traineddata assets to `public/` and `dist/` (`eng.traineddata.gz` 10.67 MB + SIMD & non-SIMD cores ~13.5 MB) for English-only OCR, with SIMD core path hardcoded in `src/engine/ocrClient.ts`.
- Impact: Slows initial PWA install/precache and breaks on non-SIMD WebAssembly runtimes.
- Migration plan: Lazy-load OCR assets outside the core PWA precache and add WASM SIMD capability detection to fall back to `tesseract-core-lstm.wasm.js`.

**Bleeding-Edge Major Toolchain (`typescript` `^6.0.2`, `vite` `^8.0.3`, `react` `^19.2.4`, `@dnd-kit/sortable` `^10.0.0`):**
- Risk: Running major versions with narrower ecosystem compatibility; `@dnd-kit/core` (`^6.3.1`) is paired with `@dnd-kit/sortable` (`^10.0.0`) and `vite-plugin-pwa` (`^1.2.0`) under Vite 8.
- Impact: Minor/patch upgrades to Vite, TypeScript, or React can introduce subtle bundler/plugin incompatibilities (such as the duplicate `mupdf-wasm` asset emission).
- Migration plan: Pin exact verified versions in `package.json` and gate upgrades behind full unit + Playwright E2E runs.

## Missing Critical Features

**No True Vector/Curve Eraser for Ink & Shapes:**
- Problem: The `eraser` subtool in `AnnotationLayer.tsx` and `mupdf.worker.ts` (`eraseMarkups`) only deletes whole `Highlight`, `Underline`, `StrikeOut`, and `Squiggly` PDF annotations intersecting the eraser path; it does not erase `Ink` strokes, `overlays` (`shape`, `whiteout`, `text`, `image`), or partial stroke segments.
- Blocks: Users expecting a whiteboard/drawing eraser cannot erase freehand ink or unapplied overlays with the eraser tool.

**No On-Canvas Form Field Placement or Editing of Existing PDF Links/Annots:**
- Problem: Creating a form field in `DocumentToolsModals.tsx` always places fields at hardcoded `(80, height - 160)` rather than letting users draw/position fields on the page; similarly, existing PDF annotations (`Highlight`, `Ink`, `Text`, `Link`) cannot be selected/moved/edited in `AnnotationLayer.tsx` once committed.
- Blocks: Precision form authoring and post-commit annotation editing (only deletion via `eraseMarkups` is possible after commit).

**No Multi-Page Batch OCR or Non-English OCR Languages:**
- Problem: `ocrClient.ts` only processes one page at a time with `'eng'` traineddata.
- Blocks: Searching/editing multi-page scanned documents in one action and any non-English scanned PDFs.

## Test Coverage Gaps

**Zustand Store & Undo/Redo History (`useAppStore.ts`):**
- What's not tested: `openPdfFile`, password prompt/unlock flow, `applyDocumentEdit`, `commitOverlaysChange`, `undo`/`redo` across byte-changing vs overlay-only commands, `restoreSavedSession`, and `clearLocalData`.
- Files: `src/store/useAppStore.ts`, `src/engine/idbSession.ts`
- Risk: Regressions in state synchronization, `isDirty` tracking, memory leaks (`disposePdfDoc`), or session recovery go undetected by `npm test`.
- Priority: High

**PDF Mutation & Serialization Engines (`textEditor.ts`, `annotEngine.ts`, `mupdf.worker.ts`):**
- What's not tested: `commitTextBlockEdit` (hybrid fallback fonts, alignment, rotation, `CropBox` offsets, Standard-14 encoding fallback), `commitOverlayObjectsToPdf` (shapes, arrows, symbols, rotated images, whiteout/redaction), and all 22 `mupdf.worker.ts` message handlers.
- Files: `src/engine/textEditor.ts`, `src/engine/annotEngine.ts`, `src/workers/mupdf.worker.ts`, `src/engine/mupdfClient.ts`
- Risk: Silent coordinate shifts, broken font embedding, or corrupt PDF output on edge-case PDFs.
- Priority: High

**UI Interaction Layers & Automated E2E CI Suite:**
- What's not tested: `AnnotationLayer.tsx`, `TextEditLayer.tsx`, `FormLayer.tsx`, `PageViewport.tsx`, `FindReplaceBar.tsx`, `DocumentToolsModals.tsx`, and `PagesModals.tsx` have zero Vitest/React Testing Library tests, while the `scripts/verify-*.mjs` Playwright scripts are unintegrated with `package.json` and partially drifted.
- Files: `src/features/annotate/AnnotationLayer.tsx`, `src/features/edit-text/TextEditLayer.tsx`, `src/features/forms/FormLayer.tsx`, `src/features/edit-text/FindReplaceBar.tsx`, `scripts/verify-phase3.mjs`, `scripts/verify-paragraph-edit.mjs`
- Risk: UI regressions (pointer capture, blur auto-commit races, drag/resize math, modal forms) cannot be caught automatically on `npm test`.
- Priority: High

**OCR & pdf.js Client Pipelines (`ocrClient.ts`, `pdfjsClient.ts`):**
- What's not tested: `runLocalOcrOnPage` bounding-box scaling and invisible text embedding, `extractPageTextItems` color/transform extraction, and `renderPdfJsPage` cancellation.
- Files: `src/engine/ocrClient.ts`, `src/engine/pdfjsClient.ts`
- Risk: OCR coordinate drift, WinAnsi encoding skips, or broken color extraction on CMYK/grayscale PDFs.
- Priority: Medium

---

*Concerns audit: 2026-12-02*
