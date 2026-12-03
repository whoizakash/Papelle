---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
<!-- refreshed: 2026-12-02 -->
# Architecture

**Analysis Date:** 2026-12-02

## System Overview

Papelle (`papelle-pdf-editor`) is a 100% client-side, offline-capable React + TypeScript PWA PDF editor. It combines two complementary PDF engines in the browser—**PDF.js** for rendering, text extraction, and outlines, and **MuPDF (WASM)** inside a dedicated Web Worker for structural PDF mutations, redaction, form widgets, font extraction, and native annotations—augmented by **pdf-lib** + **@pdf-lib/fontkit** for vector text/overlay composition and **Tesseract.js (WASM)** for local OCR.

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                         App Shell & Viewport (`src/app/`)                    │
│  `App.tsx` • `Toolbar.tsx` • `PageViewport.tsx` • `DropZone.tsx` • Modals    │
├──────────────────────┬───────────────────────┬───────────────────────────────┤
│  Feature Modules     │   Shared UI           │   Global State Store          │
│  `src/features/*`    │   `src/components/`   │   `src/store/useAppStore.ts`  │
│  - `edit-text/`      │   - `AppleUI.tsx`     │   - Document bytes & proxy    │
│  - `annotate/`       │   - `Icon.tsx`        │   - Overlays & active draft   │
│  - `pages/`          │   - `ColorWheelPicker`│   - Command-history undo/redo │
│  - `forms/`          │   - `TextSelection..` │   - Debounced IDB autosave    │
│  - `tools/`          │                       │                               │
└──────────┬───────────┴───────────┬───────────┴──────────────┬────────────────┘
           │                       │                          │
           ▼                       ▼                          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                         PDF & Document Engines (`src/engine/`)               │
│  `pdfjsClient.ts`   `mupdfClient.ts`   `textEditor.ts`    `annotEngine.ts`   │
│  `textGrouper.ts`   `fontMatcher.ts`   `ttfPatcher.ts`    `ocrClient.ts`     │
│  `idbSession.ts`                                                             │
└──────────┬───────────────────────┬──────────────────────────┬────────────────┘
           │                       │                          │
           ▼                       ▼                          ▼
┌─────────────────────┐  ┌──────────────────────┐  ┌───────────────────────────┐
│ PDF.js Worker       │  │ MuPDF WASM Worker    │  │ Browser Storage & WASM    │
│ `/wasm/pdf.worker`  │  │ `src/workers/        │  │ IndexedDB `papelle-local- │
│ (`pdfjs-dist`)      │  │  mupdf.worker.ts`    │  │ db` + `/wasm/*` +         │
│                     │  │ + `/wasm/mupdf-wasm` │  │ `/fonts/*` + `/tessdata/` │
└─────────────────────┘  └──────────────────────┘  └───────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| App Shell & Export | Layout, keyboard shortcuts, OCR trigger, PDF export (flatten/compress) | `src/app/App.tsx` |
| Document Viewport | Scroll container, Ctrl/Cmd+wheel & pinch zoom, `PageCard` virtualization | `src/app/PageViewport.tsx` |
| Top & Mobile Toolbars | Tool switching (`edit-text`, `annotate`, `pages`, `more`), undo/redo, zoom, theme | `src/app/Toolbar.tsx`, `src/app/MobileBottomBar.tsx` |
| Global State Store | Document byte buffer, `PDFDocumentProxy`, overlays, undo/redo stacks, autosave | `src/store/useAppStore.ts` |
| In-Place Text Layer | Per-page text extraction, embedded font loading, `contentEditable` editing, auto-commit | `src/features/edit-text/TextEditLayer.tsx` |
| Text Inspector & Search | Font/size/color/spacing formatting bar, multi-page find & replace | `src/features/edit-text/TextInspector.tsx`, `src/features/edit-text/FindReplaceBar.tsx` |
| Text Edit Callbacks | Serialized flush mutex and active block action bridge between inspector and layer | `src/features/edit-text/textEditCallbacks.ts` |
| Annotation & Overlay Layer | Non-destructive overlays (shapes, stamps, images, symbols, whiteout) & MuPDF markups/eraser/redaction | `src/features/annotate/AnnotationLayer.tsx`, `src/features/annotate/AnnotateContextualBar.tsx` |
| Form Layer | Interactive AcroForm inputs (`text`, `checkbox`, `radio`, `choice`) synced to MuPDF widgets | `src/features/forms/FormLayer.tsx` |
| Page Management | Thumbnail sidebar with drag-and-drop reorder, rotate/duplicate/delete/split/merge/crop | `src/features/pages/ThumbnailSidebar.tsx`, `src/features/pages/pageOps.ts`, `src/features/pages/PagesContextualBar.tsx` |
| Document Tools | Watermark, compress, encrypt/decrypt, metadata, flatten, outline, PDF↔images, visual diff | `src/features/tools/MoreToolsContextualBar.tsx`, `src/features/tools/DocumentToolsModals.tsx` |
| MuPDF RPC Client & Worker | Promise-keyed Web Worker RPC over `mupdf` WASM for mutations, fonts, redaction, diff | `src/engine/mupdfClient.ts`, `src/workers/mupdf.worker.ts` |
| PDF.js Client | Document loading, offscreen double-buffered canvas rendering, operator-list color & text extraction | `src/engine/pdfjsClient.ts` |
| Text Grouper & Font Matcher | Line/paragraph grouping, ligature normalization, Standard-14 & bundled TTF matching, `@font-face` registration | `src/engine/textGrouper.ts`, `src/engine/fontMatcher.ts` |
| TTF Repair & Text Committer | Rebuilds missing `cmap`/`name`/`OS/2`/`post` tables in subsetted TTFs; redacts & redraws edited blocks | `src/engine/ttfPatcher.ts`, `src/engine/textEditor.ts` |
| Overlay Compiler | Bakes `OverlayObject[]` (redactions via MuPDF, vector/image overlays via `pdf-lib`) on export or explicit bake | `src/engine/annotEngine.ts` |
| Local OCR & Persistence | Tesseract.js WASM OCR + invisible text layer; IndexedDB session & signature storage | `src/engine/ocrClient.ts`, `src/engine/idbSession.ts` |

## Pattern Overview

**Overall:** Layered client-side SPA with **Dual-Engine PDF Processing** and **Command-Snapshot Undo/Redo**.

**Key Characteristics:**
- **Dual-representation document state:** `useAppStore` holds both immutable-snapshot `pdfBytes: Uint8Array` (source of truth for mutations/export) and a parsed `pdfDoc: PDFDocumentProxy` (source of truth for canvas rendering and text/outline queries), plus uncommitted vector `overlays: OverlayObject[]`.
- **Snapshot-based command history:** Every committed PDF mutation records `{ beforeBytes, afterBytes, beforeOverlays, afterOverlays }` in `undoStack` (`src/store/useAppStore.ts:391-455`), enabling instant `undo`/`redo` and multi-step revert via `src/app/UndoHistoryModal.tsx`.
- **Worker-isolated WASM:** Heavy C/WASM operations (`mupdf`, `pdfjs-dist`, `tesseract.js`) execute in Web Workers so the React UI thread remains responsive during rendering, redaction, font parsing, and OCR.
- **Deferred overlay baking:** Shape, image, signature, stamp, whiteout, callout, and symbol edits remain interactive `OverlayObject` DOM/SVG elements in `AnnotationLayer` until baked via `AnnotateContextualBar` ("Bake to PDF") or committed during export (`src/app/App.tsx:153-155`).

## Layers

**App Shell & Viewport Layer:**
- Purpose: Top-level application layout, responsive toolbars, document viewport virtualization, zoom/pan gestures, keyboard shortcuts, and export/password modals.
- Location: `src/app/`
- Contains: `App.tsx`, `DropZone.tsx`, `PageViewport.tsx`, `Toolbar.tsx`, `MobileBottomBar.tsx`, `PasswordModal.tsx`, `KeyboardShortcutsModal.tsx`, `UndoHistoryModal.tsx`
- Depends on: `src/store/useAppStore.ts`, `src/features/*`, `src/engine/*`, `src/components/*`
- Used by: `src/main.tsx`

**Feature Modules Layer:**
- Purpose: Self-contained domain UI and interaction layers mounted inside the toolbar contextual strip or stacked over each PDF page `<canvas>`.
- Location: `src/features/` (`edit-text/`, `annotate/`, `pages/`, `forms/`, `tools/`)
- Contains: Contextual action bars, page overlay layers (`TextEditLayer`, `AnnotationLayer`, `FormLayer`), feature modals (`PagesModals`, `DocumentToolsModals`, `SignatureModal`), and pure page-index helpers (`src/features/pages/pageOps.ts`).
- Depends on: `src/store/useAppStore.ts`, `src/engine/*`, `src/components/*`, `src/types/papelle.ts`
- Used by: `src/app/App.tsx`, `src/app/PageViewport.tsx`

**Shared UI Components Layer:**
- Purpose: Reusable Apple-inspired glassmorphic controls, SVG icon registry, custom HSV color wheel, and dashed text selection borders.
- Location: `src/components/`
- Contains: `AppleUI.tsx` (`SegmentedControl`, `IconButton`, `PillButton`, `ModalSheet`, `Slider`, `Switch`), `Icon.tsx`, `ColorWheelPicker.tsx`, `TextSelectionBorder.tsx`
- Depends on: `react`, `react-dom`, `framer-motion`
- Used by: `src/app/*`, `src/features/*`

**State Store Layer:**
- Purpose: Centralized Zustand store managing active PDF bytes/proxy, page metadata, tool state, overlays, text edit draft, search hits, undo/redo stacks, and autosave scheduling.
- Location: `src/store/useAppStore.ts`
- Contains: `useAppStore` hook, theme persistence (`localStorage` key `'papelle-theme'`), 800ms debounced `scheduleAutosave`.
- Depends on: `zustand`, `src/engine/pdfjsClient.ts`, `src/engine/mupdfClient.ts`, `src/engine/idbSession.ts`, `src/features/edit-text/textEditCallbacks.ts`, `src/types/papelle.ts`
- Used by: `src/app/*`, `src/features/*`

**PDF & Document Engine Layer:**
- Purpose: Pure TypeScript and browser-API modules encapsulating PDF.js rendering/extraction, MuPDF worker RPC, font matching/TTF repair, text grouping, text/annotation PDF writing, OCR, and IndexedDB storage.
- Location: `src/engine/`
- Contains: `pdfjsClient.ts`, `mupdfClient.ts`, `textGrouper.ts`, `fontMatcher.ts`, `ttfPatcher.ts`, `textEditor.ts`, `annotEngine.ts`, `ocrClient.ts`, `idbSession.ts`
- Depends on: `pdfjs-dist`, `pdf-lib`, `@pdf-lib/fontkit`, `tesseract.js`, `idb`, `src/types/papelle.ts`
- Used by: `src/store/useAppStore.ts`, `src/app/*`, `src/features/*`, `src/workers/mupdf.worker.ts` (uses `ttfPatcher.ts`)

**Web Worker Layer:**
- Purpose: Executes synchronous/heavy `mupdf` WASM PDF document operations off the main thread.
- Location: `src/workers/mupdf.worker.ts`
- Contains: Lazy singleton `mupdf` loader (`/wasm/mupdf-wasm.wasm`) and `self.onmessage` dispatcher for 27 `MuPdfRequest` command types.
- Depends on: `mupdf`, `src/engine/ttfPatcher.ts`
- Used by: `src/engine/mupdfClient.ts`

**Domain Types Layer:**
- Purpose: Shared TypeScript interfaces and union types across store, engines, and features.
- Location: `src/types/papelle.ts`
- Contains: `MainTool`, `AnnotateSubTool`, `PageMeta`, `RawTextItem`, `TextLine`, `TextBlock`, `TextEditDraft`, `OverlayObject`, `OutlineNode`, `FormFieldInfo`, `CustomFontEntry`, `SearchHit`, `DocumentCommand`
- Used by: All `src/` layers

## Data Flow

### Primary Request Path (Open → Render → Edit → Export)

1. **Open:** User drops/selects a PDF in `src/app/DropZone.tsx` (or `src/app/Toolbar.tsx`), invoking `useAppStore.openPdfFile(bytes, fileName, password)` (`src/store/useAppStore.ts:310`).
2. **Inspect & Decrypt:** `mupdfClient.inspect` (`src/engine/mupdfClient.ts:50`) sends bytes to `src/workers/mupdf.worker.ts:93`. If password-protected, `PasswordModal` prompts and re-invokes `openPdfFile` with the password, receiving decrypted bytes (`doc.saveToBuffer('decrypt')`).
3. **Parse & Index:** `loadPdfJsDocument(workingBytes)` creates a `PDFDocumentProxy`, then `getPagesMeta`, `getDocumentOutline` (`src/engine/pdfjsClient.ts`), and `mupdfClient.getWidgets` run in parallel (`src/store/useAppStore.ts:323-327`).
4. **Render:** `PageViewport` renders visible `PageCard` instances; `renderPdfJsPage` (`src/engine/pdfjsClient.ts:40-99`) renders at `scale * dpr` onto an offscreen canvas and blits atomically to the visible `<canvas>`.
5. **Commit Edit:** Feature layers compute `nextBytes` (via `mupdfClient`, `textEditor.ts`, or `annotEngine.ts`) and call `applyDocumentEdit(label, nextBytes)` (`src/store/useAppStore.ts:391`). The store reloads `PDFDocumentProxy`, refreshes `pagesMeta`/`outline`/`formFields`, pushes a `DocumentCommand` to `undoStack`, disposes the prior `pdfDoc`, and schedules an 800ms debounced IndexedDB save.
6. **Export:** `App.handleDownloadExport` (`src/app/App.tsx:148-172`) flushes any active text edit (`flushActiveTextEdit`), bakes pending `overlays` via `commitOverlayObjectsToPdf`, optionally runs `mupdfClient.flatten` and `mupdfClient.compress`, and triggers a `Blob` download.

### In-Place Text Editing & Font Matching Flow

1. When `activeTool === 'edit-text'` and a page is in view, `TextEditLayer` (`src/features/edit-text/TextEditLayer.tsx:196-200`) executes three parallel calls:
   - `extractPageTextItems(doc, pageIndex)` (`src/engine/pdfjsClient.ts:101`) for text strings, transforms, and operator-list fill colors.
   - `mupdfClient.getPageFontHints(pdfBytes, pageIndex)` (`src/workers/mupdf.worker.ts:418`) via MuPDF `stext.walk` for exact baseline Y, font size, bold/italic/serif/mono flags, color, and measured `letterSpacing`.
   - `mupdfClient.extractPageFonts(pdfBytes, pageIndex)` (`src/workers/mupdf.worker.ts:575`) walking Page & Form XObject `/Resources/Font` streams (`FontFile2`/`FontFile3`) and repairing subsetted TTFs via `repairSubsetTtfWithToUnicode` (`src/engine/ttfPatcher.ts:142`) using `/ToUnicode` + `/CIDToGIDMap`.
2. Extracted embedded fonts are registered in `document.fonts` via `registerEmbeddedFontInBrowser` (`src/engine/fontMatcher.ts:127`) as `PapelleEmb-*` faces.
3. Enriched `RawTextItem[]` are grouped into `TextBlock[]` in `'line'` mode by `groupTextItemsIntoBlocks` (`src/engine/textGrouper.ts:56`), matching against custom fonts, Standard-14, or metric-compatible bundled TTFs (`Liberation Sans/Serif/Mono`, `Carlito`, `Caladea`).
4. Clicking a block opens an inline `contentEditable` overlay calibrated with `calibrateCssLetterSpacing` (`src/features/edit-text/TextEditLayer.tsx:98`). Clicking away, switching tools (`src/store/useAppStore.ts:250`), or exporting triggers `runSerializedFlush` (`src/features/edit-text/textEditCallbacks.ts:30`).
5. `commitTextBlockEdit` (`src/engine/textEditor.ts:168`) removes original glyphs via `mupdfClient.redactRects(..., false)` (unless `block.isOcr` or `block.isNew`) and draws replacement text via `pdf-lib` using the repaired embedded font (with per-character fallback via `fontkit.hasGlyphForCodePoint` when new characters fall outside a subset), Standard-14, or bundled/custom TTF.

### Offscreen Double-Buffered Rendering & Viewport Virtualization

1. `PageViewport` (`src/app/PageViewport.tsx:47-65`) attaches two `IntersectionObserver`s to each page wrapper:
   - `renderObserver` (`rootMargin: '700px 0px'`) mounts `<canvas>`, `TextEditLayer`, `AnnotationLayer`, and `FormLayer` only near the viewport.
   - `activeObserver` (`threshold: 0.45`) updates `currentPage` in `useAppStore`.
2. `renderPdfJsPage` (`src/engine/pdfjsClient.ts:60-89`) draws into an offscreen `<canvas>` filled with `#FFFFFF` and blits onto the visible `<canvas>` only after `renderTask.promise` resolves, preventing blank-white flashes on zoom or document-edit reloads.

### Annotations, Overlays & Interactive Forms Flow

- **Direct PDF markups (`Highlight`, `Underline`, `StrikeOut`, `Squiggly`, `Ink`, `Text` sticky note, `Link`):** `AnnotationLayer` (`src/features/annotate/AnnotationLayer.tsx:191-565`) writes directly via `mupdfClient.createAnnotation` (and `mupdfClient.eraseMarkups` for the eraser) and immediately calls `applyDocumentEdit`.
- **True redaction & embedded image removal:** `AnnotationLayer` calls `mupdfClient.redactRects(..., true)` or `mupdfClient.redactImageRect` (`src/workers/mupdf.worker.ts:225,675`).
- **Deferred vector/image overlays (`rect`, `ellipse`, `line`, `arrow`, `callout`, `text`, `stamp`, `whiteout`, `symbol`, `image`, `signature`):** Stored in `useAppStore.overlays` via `commitOverlaysChange`, editable interactively in `AnnotationLayer` + `OverlayFloatingToolbar`, and baked into PDF bytes via `commitOverlayObjectsToPdf` (`src/engine/annotEngine.ts:34`).
- **AcroForm fields:** `FormLayer` (`src/features/forms/FormLayer.tsx:10`) renders positioned HTML inputs from `useAppStore.formFields` (hidden when `activeTool === 'annotate'`) and persists edits via `mupdfClient.setWidgetValues`.

### Local OCR & Session Autosave Flow

- **OCR:** `runLocalOcrOnPage` (`src/engine/ocrClient.ts:37`) renders the target page at `2.0x`, runs `tesseract.js` (`eng`), samples surrounding background color, stores editable `ocrBlocksByPage[pageIndex]`, and embeds an invisible `opacity: 0` `pdf-lib` text layer so the PDF becomes searchable immediately.
- **Session Autosave:** `scheduleAutosave` (`src/store/useAppStore.ts:168`) debounces 800ms writes of `{ fileName, bytes, overlays }` to IndexedDB store `sessions` (`id: 'current'`) via `src/engine/idbSession.ts`. On next load, `DropZone` surfaces `pendingRestore` to resume or discard.

**State Management:**
- Single Zustand store `useAppStore` (`src/store/useAppStore.ts`) holds all application, document, tool, overlay, and history state.
- Page-local ephemeral state (extracted `blocks`, `embeddedFonts`, drag/resize coordinates, modal form fields) stays in local React `useState`/`useRef` inside `TextEditLayer`, `AnnotationLayer`, and feature modals.

## Key Abstractions

**`OverlayObject` (`src/types/papelle.ts:151-191`):**
- Purpose: Unified top-down PDF-point descriptor for all non-destructive page annotations (`text`, `image`, `signature`, `shape`, `symbol`, `ink`, `whiteout`, `redact`, `note`, `stamp`, `callout`, `link`).
- Examples: `src/features/annotate/AnnotationLayer.tsx`, `src/engine/annotEngine.ts`
- Pattern: Discriminated `kind` field rendered declaratively as interactive HTML/SVG overlays and compiled to `pdf-lib`/MuPDF primitives on bake/export.

**`TextBlock` & `TextEditDraft` (`src/types/papelle.ts:91-149`):**
- Purpose: Immutable extracted/grouped text block snapshot (`TextBlock`) paired with mutable active editing session state (`TextEditDraft`), carrying font resolution metadata (`embeddedFontKey`, `standard14Font`, `cssFontFamily`, `pdfJsFontName`, `letterSpacing`).
- Examples: `src/engine/textGrouper.ts`, `src/features/edit-text/TextEditLayer.tsx`, `src/engine/textEditor.ts`
- Pattern: Diff-on-flush (`hasTextDraftChanges` in `src/features/edit-text/textEditCallbacks.ts:70`) compares `TextEditDraft` against `TextBlock` before triggering expensive MuPDF redaction + `pdf-lib` rewrite.

**`DocumentCommand` (`src/types/papelle.ts:226-233`):**
- Purpose: Snapshot command capturing full `beforeBytes`/`afterBytes` and `beforeOverlays`/`afterOverlays` for lossless undo/redo across heterogeneous engines (MuPDF, `pdf-lib`, overlay store).
- Examples: `src/store/useAppStore.ts:395-455`, `src/app/UndoHistoryModal.tsx`
- Pattern: Memento/Command hybrid; overlay-only changes share `beforeBytes === afterBytes` to skip PDF.js reload on undo/redo (`src/store/useAppStore.ts:486`).

**`MuPdfRequest` / `MuPdfClient` (`src/workers/mupdf.worker.ts:17-68`, `src/engine/mupdfClient.ts:8-265`):**
- Purpose: Typed request/response RPC wrapper over Web Worker `postMessage`, isolating `mupdf` WASM lifecycle and buffer transfers.
- Pattern: Correlation-ID `Map<number, PendingCall>` with `Transferable` array-buffer returns for output PDFs and pixel diffs.

## Entry Points

**Browser App Entry:**
- Location: `index.html` → `src/main.tsx` → `src/app/App.tsx`
- Triggers: Browser page load (or VitePWA service worker cached shell)
- Responsibilities: Mounts React 19 `StrictMode` root, loads `src/index.css` (`@fontsource/inter`, `@fontsource/dancing-script`, `src/styles/fonts.css`, Tailwind v4 tokens), initializes theme and IndexedDB session check.

**MuPDF Web Worker Entry:**
- Location: `src/workers/mupdf.worker.ts`
- Triggers: Lazy instantiation on first `MuPdfClient.call()` (`src/engine/mupdfClient.ts:13-37`)
- Responsibilities: Loads `/wasm/mupdf-wasm.wasm` and executes 27 PDF inspection, manipulation, font extraction, redaction, annotation, and pixel-diff commands.

**PDF.js & Tesseract Workers:**
- Location: `public/wasm/pdf.worker.min.mjs` (configured at `src/engine/pdfjsClient.ts:5`) and `public/wasm/tesseract-worker.min.js` (configured at `src/engine/ocrClient.ts:48-54`)
- Triggers: `loadPdfJsDocument` and `runLocalOcrOnPage` respectively.

**Asset Sync Pre-Script:**
- Location: `scripts/sync-assets.mjs` (invoked by `predev` and `prebuild` in `package.json:8,10`)
- Triggers: `npm run dev` / `npm run build` / `npm run sync-assets`
- Responsibilities: Copies WASM binaries, worker scripts, `eng.traineddata.gz`, `cmaps/`, `standard_fonts/`, and 20 TTF font files from `node_modules` into `public/`.

## Architectural Constraints

- **Threading & Buffer Ownership:** Main thread handles React UI, `pdf-lib` composition, and IndexedDB; `pdfjs-dist`, `mupdf`, and `tesseract.js` run in separate workers. Always clone `Uint8Array` (`new Uint8Array(bytes)`) before passing to `postMessage` or `pdfjsLib.getDocument` (`src/engine/mupdfClient.ts:57`, `src/engine/pdfjsClient.ts:13`) because worker transfers detach `ArrayBuffer`s.
- **Coordinate System Dualism:** UI overlays (`TextBlock`, `OverlayObject`, `FormFieldInfo.rect`, MuPDF `stext` bounds/rects) use **top-down** PDF points (`(0,0)` at top-left), whereas `pdf-lib` drawing (`page.drawText`, `page.drawRectangle`) uses **bottom-up** PDF points (`(0,0)` at bottom-left, offset by `cropBox` in `src/engine/textEditor.ts:275-330`).
- **Global Singletons & Module State:**
  - `mupdfClient` (`src/engine/mupdfClient.ts:265`) owns a single persistent Worker instance.
  - `textEditCallbacks.ts` (`src/features/edit-text/textEditCallbacks.ts:12-14`) holds module-level `currentActions` and `inFlightFlush` mutex.
  - `fontMatcher.ts` (`src/engine/fontMatcher.ts:125,305`) caches `registeredEmbeddedCss` and `fontBytesCache` in module-level `Map`s.
  - `idbSession.ts` (`src/engine/idbSession.ts:33`) caches a singleton `dbPromise`.
  - `useAppStore.ts` (`src/store/useAppStore.ts:167`) holds a module-level `autosaveTimer`.
- **Cross-Layer Import Coupling:** `src/store/useAppStore.ts:21` imports `flushActiveTextEdit` from `src/features/edit-text/textEditCallbacks.ts` (making the store depend on a feature-layer utility, though `textEditCallbacks.ts` itself only imports `src/types/papelle.ts`).
- **Strict Offline / Zero External Network Assets:** `pdfjsClient.ts:20` sets `useSystemFonts: false`; `vite.config.ts:10-42` bundles WASM, TTFs, cmaps, and `tessdata` via `VitePWA` (`maximumFileSizeToCacheInBytes: 15 MiB`) and excludes `mupdf` from Vite `optimizeDeps`.

## Anti-Patterns

### Mutating `pdfBytes` Without Going Through `useAppStore.applyDocumentEdit`

**What happens:** Calling `mupdfClient` or `PDFDocument` directly and replacing state without `applyDocumentEdit` (or overwriting `pdfDoc` without disposing the old `PDFDocumentProxy`).
**Why it's wrong:** Skips `undoStack` snapshot recording, leaves `pagesMeta`/`outline`/`formFields` out of sync with the PDF bytes, leaks PDF.js worker memory, and bypasses IndexedDB autosave.
**Do this instead:** Always commit byte-modifying operations via `useAppStore.getState().applyDocumentEdit(label, nextBytes, nextOverlays)` (`src/store/useAppStore.ts:391-435`).

### Unserialized Concurrent Text Edits

**What happens:** Switching tools, clicking another text block, or exporting while a `contentEditable` block is dirty without awaiting `runSerializedFlush` / `flushActiveTextEdit`.
**Why it's wrong:** `commitTextBlockEdit` performs async MuPDF redaction followed by `pdf-lib` save; concurrent commits race on stale `pdfBytes` and clobber each other's edits.
**Do this instead:** Gate tool switches, outside clicks, block switches, and exports through `flushActiveTextEdit()` / `runSerializedFlush()` (`src/features/edit-text/textEditCallbacks.ts:30-50`, used in `src/store/useAppStore.ts:251` and `src/app/App.tsx:149`).

### Rendering Directly Onto the Visible Page `<canvas>`

**What happens:** Passing the mounted DOM `<canvas>` directly to `page.render(...)` in PDF.js.
**Why it's wrong:** PDF.js clears the canvas at the start of rendering, causing visible white flicker on zoom changes or after every text/annotation commit.
**Do this instead:** Use `renderPdfJsPage` (`src/engine/pdfjsClient.ts:40-99`), which renders to a detached offscreen `<canvas>` and blits once complete.

### Transferring Uncloned Store `pdfBytes` Buffers

**What happens:** Passing `useAppStore.getState().pdfBytes.buffer` in a `postMessage` transfer list or directly to `pdfjsLib.getDocument`.
**Why it's wrong:** Detaches the underlying `ArrayBuffer` in the Zustand store and `undoStack`, corrupting subsequent edits and undo steps.
**Do this instead:** Wrap inputs with `new Uint8Array(bytes)` at worker and PDF.js boundaries (`src/engine/mupdfClient.ts:57`, `src/engine/pdfjsClient.ts:13`).

## Error Handling

**Strategy:** Try/catch at async boundaries with user-facing toast notifications (`useAppStore.showToast`), error banners on document open (`errorMessage` in `DropZone`), and graceful fallbacks for non-critical metadata/font extraction.

**Patterns:**
- **Worker RPC Errors:** `src/workers/mupdf.worker.ts:854-857` catches all handler errors and replies `{ id, ok: false, error: message }`; `mupdfClient.ts:25-34` rejects the pending promise.
- **Non-fatal enrichment fallbacks:** Optional page queries (`getWidgets`, `getPageFontHints`, `extractPageFonts`) use `.catch(() => [])` (`src/store/useAppStore.ts:326`, `src/features/edit-text/TextEditLayer.tsx:198-199`) so editing degrades cleanly to PDF.js-only metrics and bundled fonts.
- **Font subsetting/TTF repair fallback:** `repairSubsetTtfWithToUnicode` (`src/engine/ttfPatcher.ts:250`) and `registerEmbeddedFontInBrowser` (`src/engine/fontMatcher.ts:148`) catch parse/load errors and fall back to metric-compatible bundled TTFs.
- **Storage resilience:** `idbSession.ts` wraps `loadSession`, `clearSession`, `loadSavedSignatures`, and `clearAllLocalData` in `try/catch` to survive private-browsing/quota restrictions.

## Cross-Cutting Concerns

**Logging:** Minimal console logging; `scripts/sync-assets.mjs` logs warnings/completion (`[sync-assets]`), while runtime surfaces operational status via `useAppStore.showToast` (`src/app/App.tsx:315-329`).
**Validation:** File type checks in `DropZone.tsx:25`, boundary clamping on zoom (`0.25..4` in `useAppStore.ts:284`), page indices (`Math.min/Math.max` in `useAppStore.ts:419` and `pageOps.ts`), and TTF sfnt header/table bounds validation in `ttfPatcher.ts:149-176`.
**Authentication & Encryption:** Client-side PDF password inspection, unlocking, and AES-256 encryption handled locally via MuPDF (`inspect`, `encrypt`, `decrypt` in `src/workers/mupdf.worker.ts:93,261,272` and `src/app/PasswordModal.tsx`). No user accounts or network auth exist.

---

*Architecture analysis: 2026-12-02*
