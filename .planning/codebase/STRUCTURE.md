---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
# Codebase Structure

**Analysis Date:** 2026-12-02

## Directory Layout

```text
pdf-editor/
├── .planning/                  # GSD planning & codebase analysis documents
│   └── codebase/               # Generated architecture, tech, quality, and concerns maps
├── backups/                    # Local archived dist zip snapshots (gitignored)
├── dist/                       # Production Vite build output (gitignored)
├── public/                     # Static runtime assets served at `/` (WASM, fonts, cmaps, tessdata)
│   ├── cmaps/                  # pdf.js CJK/encoding `.bcmap` files (synced from node_modules)
│   ├── fonts/                  # 20 metric-compatible TTF files (Liberation, Carlito, Caladea)
│   ├── icons/                  # App icon (`papelle-icon.svg`)
│   ├── standard_fonts/         # pdf.js standard PFB/TTF fallback fonts
│   ├── tessdata/               # Offline Tesseract English model (`eng.traineddata.gz`)
│   └── wasm/                   # MuPDF WASM, pdf.js worker `.mjs`, Tesseract core/worker WASM
├── screenshots/                # Verification script screenshots (gitignored)
├── scripts/                    # Build asset sync, test-fixture generator, and Playwright E2E scripts
├── src/                        # Application TypeScript & React source code
│   ├── app/                    # Top-level app shell, viewport, toolbars, and global modals
│   ├── components/             # Shared UI primitives, icons, color picker, selection border
│   ├── engine/                 # PDF engines, text grouping/editing, font matching, OCR, IndexedDB
│   │   └── __tests__/          # Vitest unit tests for engine modules
│   ├── features/               # Domain feature modules (`edit-text`, `annotate`, `pages`, `forms`, `tools`)
│   │   └── pages/__tests__/    # Vitest unit tests for page operations
│   ├── store/                  # Zustand global application store (`useAppStore.ts`)
│   ├── styles/                 # Local `@font-face` declarations (`fonts.css`)
│   ├── types/                  # Shared TypeScript domain interfaces (`papelle.ts`)
│   └── workers/                # Dedicated Web Workers (`mupdf.worker.ts`)
├── test-fixtures/              # 16 synthetic/edge-case PDFs for automated & manual verification
├── index.html                  # Vite HTML entry point
├── netlify.toml                # Netlify build, WASM/MJS MIME headers, SW cache control, SPA redirect
├── package.json                # Dependencies and npm scripts (`dev`, `build`, `test`, `sync-assets`)
├── tsconfig.json               # TypeScript compiler config (`strict: true`, excludes `src/**/__tests__`)
└── vite.config.ts              # Vite + React + Tailwind v4 + VitePWA configuration
```

## Directory Purposes

**`src/app/`:**
- Purpose: Top-level application shell, document drop/open flow, virtualized page viewport, primary desktop/mobile toolbars, and global modals.
- Contains: React `.tsx` components (`App.tsx`, `DropZone.tsx`, `PageViewport.tsx`, `Toolbar.tsx`, `MobileBottomBar.tsx`, `PasswordModal.tsx`, `KeyboardShortcutsModal.tsx`, `UndoHistoryModal.tsx`).
- Key files: `src/app/App.tsx`, `src/app/PageViewport.tsx`, `src/app/Toolbar.tsx`

**`src/features/`:**
- Purpose: Domain-scoped UI layers, contextual toolbars, and modals organized by primary editing mode.
- Contains: Five subdirectories:
  - `src/features/edit-text/` — In-place text editing (`TextEditLayer.tsx`, `TextInspector.tsx`, `FindReplaceBar.tsx`, `textEditCallbacks.ts`)
  - `src/features/annotate/` — Annotation & overlay interactions (`AnnotationLayer.tsx`, `AnnotateContextualBar.tsx`, `OverlayFloatingToolbar.tsx`, `SignatureModal.tsx`)
  - `src/features/pages/` — Page organization & manipulation (`ThumbnailSidebar.tsx`, `PagesContextualBar.tsx`, `PagesModals.tsx`, `pageOps.ts`, `__tests__/pageOps.test.ts`)
  - `src/features/forms/` — Interactive AcroForm field overlay (`FormLayer.tsx`)
  - `src/features/tools/` — Document-wide utilities (`MoreToolsContextualBar.tsx`, `DocumentToolsModals.tsx`)
- Key files: `src/features/edit-text/TextEditLayer.tsx`, `src/features/annotate/AnnotationLayer.tsx`, `src/features/pages/pageOps.ts`

**`src/engine/`:**
- Purpose: Framework-agnostic PDF processing, rendering, font matching, TTF table repair, OCR, and local persistence modules.
- Contains: Nine engine modules plus unit tests under `src/engine/__tests__/`.
- Key files: `src/engine/mupdfClient.ts`, `src/engine/pdfjsClient.ts`, `src/engine/textGrouper.ts`, `src/engine/textEditor.ts`, `src/engine/fontMatcher.ts`, `src/engine/ttfPatcher.ts`, `src/engine/annotEngine.ts`, `src/engine/ocrClient.ts`, `src/engine/idbSession.ts`

**`src/workers/`:**
- Purpose: Off-thread Web Worker entry points.
- Contains: `src/workers/mupdf.worker.ts` (loads `mupdf` WASM and handles 27 PDF request types).
- Key files: `src/workers/mupdf.worker.ts`

**`src/store/`:**
- Purpose: Centralized Zustand state management, undo/redo command stack, and debounced session autosave.
- Contains: `src/store/useAppStore.ts`

**`src/components/`:**
- Purpose: Reusable presentation primitives and custom SVG/canvas widgets shared across `app` and `features`.
- Contains: `AppleUI.tsx`, `ColorWheelPicker.tsx`, `Icon.tsx`, `TextSelectionBorder.tsx`

**`src/types/`:**
- Purpose: Canonical TypeScript definitions shared across all layers.
- Contains: `src/types/papelle.ts`

**`src/styles/`:**
- Purpose: Static CSS `@font-face` rules for the 5 bundled font families (20 TTF weights/styles).
- Contains: `src/styles/fonts.css`

**`public/`:**
- Purpose: Static assets served directly by Vite and cached by Workbox (`VitePWA`).
- Contains: `wasm/`, `fonts/`, `cmaps/`, `standard_fonts/`, `tessdata/`, `icons/papelle-icon.svg`.

**`scripts/`:**
- Purpose: Build asset synchronization, fixture generation, and Playwright browser verification suites.
- Contains: `sync-assets.mjs`, `generate-test-pdfs.mjs`, and `verify-*.mjs` scripts (`verify-phase1.mjs` through `verify-phase6.mjs`, `verify-annotate-colors.mjs`, `verify-crop-and-hybrid.mjs`, `verify-eraser.mjs`, `verify-paragraph-edit.mjs`, `verify-seamless-font.mjs`, `verify-papelle-features.mjs`, `verify-wheel-zoom.mjs`).

**`test-fixtures/`:**
- Purpose: Representative PDF test corpus covering Word-style docs, invoices, multi-column layouts, LaTeX, rotated text, Unicode ligatures, monospace code, Standard-14 fonts, AcroForms, scanned/image-only pages, 200-page stress tests, subsetted fonts, and cropboxes (`01-word-style.pdf` through `15-cropbox-hybrid.pdf`).

## Key File Locations

**Entry Points:**
- `index.html`: HTML shell, viewport/theme meta tags, mounts `/src/main.tsx`.
- `src/main.tsx`: React 19 `createRoot` entry point importing `App` and `src/index.css`.
- `src/app/App.tsx`: Main application component, tool contextual bar switching, export modal, and global shortcuts.
- `src/workers/mupdf.worker.ts`: MuPDF WASM Web Worker entry point.

**Configuration:**
- `package.json`: Project metadata, scripts (`sync-assets`, `predev`, `dev`, `prebuild`, `build`, `preview`, `test`), dependencies.
- `vite.config.ts`: Vite plugins (`react`, `tailwindcss`, `VitePWA`), `optimizeDeps.exclude: ['mupdf']`, `worker.format: 'es'`.
- `tsconfig.json`: Strict ES2022 bundler config excluding `src/**/__tests__`.
- `netlify.toml`: Deployment headers for `/wasm/*.wasm`, `/wasm/*.mjs`, `/sw.js`, and SPA fallback redirect.
- `src/index.css`: Tailwind v4 import, `@fontsource/*` imports, light/dark CSS custom properties, `.glass-surface` / `.glass-popover` classes.
- `src/styles/fonts.css`: `@font-face` definitions mapping `/fonts/*.ttf` to bundled font family names.

**Core Logic:**
- `src/store/useAppStore.ts`: Global store, `openPdfFile`, `applyDocumentEdit`, `commitOverlaysChange`, `undo`/`redo`.
- `src/engine/mupdfClient.ts`: Promise-based Web Worker client for MuPDF operations.
- `src/engine/pdfjsClient.ts`: PDF.js loader, offscreen double-buffered renderer, text & outline extractor.
- `src/engine/textGrouper.ts`: Line/paragraph grouping and alignment inference (`groupTextItemsIntoBlocks`).
- `src/engine/textEditor.ts`: MuPDF redaction + `pdf-lib`/`fontkit` replacement text writer (`commitTextBlockEdit`).
- `src/engine/fontMatcher.ts`: Font matching pipeline (`matchPdfFont`, `registerEmbeddedFontInBrowser`, `loadBundledFontBytes`).
- `src/engine/ttfPatcher.ts`: Repairs missing `cmap`, `name`, `OS/2`, and `post` tables in PDF subset fonts (`repairSubsetTtfWithToUnicode`).
- `src/engine/annotEngine.ts`: Commits `OverlayObject[]` into PDF bytes (`commitOverlayObjectsToPdf`).
- `src/engine/ocrClient.ts`: Local Tesseract.js OCR + invisible text layer embedding (`runLocalOcrOnPage`).
- `src/engine/idbSession.ts`: IndexedDB persistence for `sessions` and `signatures`.

**Testing:**
- `src/engine/__tests__/fontMatcher.test.ts`: Unit tests for font name stripping and metric matching.
- `src/engine/__tests__/textGrouper.test.ts`: Unit tests for line/paragraph grouping, columns, and ligatures.
- `src/engine/__tests__/ttfPatcher.test.ts`: Unit tests for `/ToUnicode` CMap parsing and TTF table repair.
- `src/features/pages/__tests__/pageOps.test.ts`: Unit tests for page reorder, delete, duplicate, and range parsing.
- `scripts/verify-*.mjs`: Playwright end-to-end verification scripts against `test-fixtures/`.

## Naming Conventions

**Files:**
- React components: `PascalCase.tsx` (`PageViewport.tsx`, `TextEditLayer.tsx`, `ColorWheelPicker.tsx`)
- Non-component TypeScript modules & utilities: `camelCase.ts` (`mupdfClient.ts`, `textGrouper.ts`, `pageOps.ts`, `textEditCallbacks.ts`, `useAppStore.ts`)
- Web Workers: `<name>.worker.ts` (`mupdf.worker.ts`)
- Unit tests: `<module>.test.ts` inside `__tests__/` subdirectories (`src/engine/__tests__/textGrouper.test.ts`)
- Node utility/verification scripts: `kebab-case.mjs` (`sync-assets.mjs`, `verify-phase1.mjs`)

**Directories:**
- Top-level source layers: lowercase singular/plural (`app`, `components`, `engine`, `features`, `store`, `styles`, `types`, `workers`)
- Feature folders: lowercase or `kebab-case` (`edit-text`, `annotate`, `pages`, `forms`, `tools`)
- Test folders: `__tests__` colocated inside the module directory

## Where to Add New Code

**New Feature Mode / Tool:**
- Primary UI & interaction code: `src/features/<feature-name>/` (contextual bar, overlay layer, and modals)
- Tool union types: `src/types/papelle.ts` (`MainTool` or `AnnotateSubTool`)
- Store wiring: `src/store/useAppStore.ts` and tool registration in `src/app/Toolbar.tsx`, `src/app/MobileBottomBar.tsx`, and `src/app/App.tsx`
- Unit tests: `src/features/<feature-name>/__tests__/<module>.test.ts`

**New PDF Mutation or Inspection Operation:**
- Worker handler: Add request type to `MuPdfRequest` union and `switch (req.type)` in `src/workers/mupdf.worker.ts`
- Client method: Expose typed wrapper on `MuPdfClient` in `src/engine/mupdfClient.ts`
- Composition / helper logic: `src/engine/<engineModule>.ts` (commit results through `useAppStore.applyDocumentEdit`)

**New Shared UI Component:**
- Implementation: `src/components/<ComponentName>.tsx` (or add primitives to `src/components/AppleUI.tsx` and SVG glyphs to `src/components/Icon.tsx`)

**New Verification / E2E Script or Test Fixture:**
- Fixture PDF generator: `scripts/generate-test-pdfs.mjs` → `test-fixtures/`
- Browser verification script: `scripts/verify-<feature>.mjs`

## Special Directories

**`public/wasm/`, `public/cmaps/`, `public/standard_fonts/`, `public/fonts/`, `public/tessdata/`:**
- Purpose: Runtime WASM binaries, workers, font files, CMaps, and Tesseract trained data required for 100% offline execution.
- Generated: Yes — populated/refreshed by `scripts/sync-assets.mjs` during `npm run predev` and `npm run prebuild`.
- Committed: Yes (present in repository and included in `VitePWA` precache manifest in `vite.config.ts:12-38`).

**`dist/`, `backups/`, `screenshots/`:**
- Purpose: Build output (`dist/`), archived release zips (`backups/`), and Playwright visual verification artifacts (`screenshots/`).
- Generated: Yes
- Committed: No (listed in `.gitignore`).

---

*Structure analysis: 2026-12-02*
