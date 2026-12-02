---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
# Technology Stack

**Analysis Date:** 2026-12-02

## Languages

**Primary:**
- TypeScript 6.0.2 (`^6.0.2`) - All application UI, state management, PDF/OCR engine adapters, Web Worker code, and unit tests (`src/**/*.ts`, `src/**/*.tsx`, `tsconfig.json`)

**Secondary:**
- JavaScript (ESM) - Asset synchronization, PDF fixture generation, and Playwright E2E verification scripts (`scripts/*.mjs`), plus build/PWA configuration (`vite.config.ts`)
- CSS - Tailwind CSS v4 entry, design tokens, and local `@font-face` declarations (`src/index.css`, `src/styles/fonts.css`)
- HTML - Single-page app entry shell (`index.html`)

## Runtime

**Environment:**
- Browser (Modern ES2022 + Web Workers + WebAssembly + Canvas 2D + IndexedDB + Service Worker) - 100% client-side execution (`tsconfig.json`, `vite.config.ts`)
- Node.js v24.22.3 (local workspace; Netlify configured for `NODE_VERSION = "22"` in `netlify.toml`) - Build toolchain, asset syncing (`scripts/sync-assets.mjs`), Vitest runner, and Playwright verification scripts (`scripts/verify-*.mjs`)

**Package Manager:**
- npm 11.19.1
- Lockfile: present (`package-lock.json`)

## Frameworks

**Core:**
- React 19.2.4 (`react`, `react-dom`) - Component UI rendered in `src/main.tsx` and `src/app/App.tsx`
- Zustand 5.0.12 (`zustand`) - Centralized application state, tool modes, undo/redo command stacks, and debounced autosave (`src/store/useAppStore.ts`)
- Tailwind CSS 4.2.2 (`tailwindcss`, `@tailwindcss/vite`) - Utility styling imported via `@import 'tailwindcss';` in `src/index.css`
- Framer Motion 12.38.0 (`framer-motion`) - UI transitions and spring-based overlays (`src/app/App.tsx`, `src/components/AppleUI.tsx`)
- dnd-kit (`@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, `@dnd-kit/utilities` 3.2.2) - Drag-and-drop page thumbnail reordering (`src/features/pages/ThumbnailSidebar.tsx`)

**Testing:**
- Vitest 4.1.2 (`vitest`) with `jsdom` 29.0.1 - Unit tests invoked via `npm test` (`vitest run` in `package.json`) for `src/engine/__tests__/fontMatcher.test.ts`, `src/engine/__tests__/textGrouper.test.ts`, `src/engine/__tests__/ttfPatcher.test.ts`, and `src/features/pages/__tests__/pageOps.test.ts`
- Playwright 1.65.1 (`playwright`) - Headless Chromium E2E, responsive viewport, 200-page virtualization, and offline PWA zero-network verification scripts (`scripts/verify-phase1.mjs` through `scripts/verify-phase6.mjs` and feature-specific `scripts/verify-*.mjs`)

**Build/Dev:**
- Vite 8.0.3 (`vite`, `@vitejs/plugin-react` 6.0.1) - Dev server, ES module worker bundling (`worker: { format: 'es' }`), and production bundling (`vite.config.ts`)
- TypeScript compiler (`tsc -b`) - Type checking preceding Vite production build (`"build": "tsc -b && vite build"` in `package.json`)
- `vite-plugin-pwa` 1.2.0 - Workbox service worker (`dist/sw.js`), `dist/registerSW.js`, and `dist/manifest.webmanifest` generation with 15 MiB precache file limit (`maximumFileSizeToCacheInBytes: 15 * 1024 * 1024` in `vite.config.ts`)

## Key Dependencies

**Critical:**
- `mupdf` 1.28.6 (`mupdf`) - WebAssembly PDF engine (`public/wasm/mupdf-wasm.wasm`) running inside a dedicated ES module Web Worker (`src/workers/mupdf.worker.ts`, proxied by `src/engine/mupdfClient.ts`) for password inspection/decryption/AES-256 encryption, content-stream redaction (`applyRedactions`), page manipulation (`rearrangePages`, `graftPage`, `cropPage`, `resizePages`), compression (`subsetFonts`, `saveToBuffer`), flattening (`bake`), AcroForm widget read/write, metadata editing/stripping, font extraction, pixel diffing (`renderDiff`), and native PDF annotations/markup erasure
- `pdfjs-dist` 6.5.438 (`pdfjs-dist`) - Client-side PDF parsing, double-buffered offscreen Canvas rendering, text item extraction with operator-list fill-color estimation, and outline/bookmark extraction (`src/engine/pdfjsClient.ts`, worker at `public/wasm/pdf.worker.min.mjs`, local CMaps in `public/cmaps/`, standard fonts in `public/standard_fonts/`)
- `pdf-lib` 1.17.1 (`pdf-lib`) & `@pdf-lib/fontkit` 1.1.1 - In-memory PDF creation/modification for re-inserting edited text blocks with subsetted TrueType/OpenType or Standard-14 fonts (`src/engine/textEditor.ts`), burning vector annotations/signatures/images/stamps/shapes (`src/engine/annotEngine.ts`), embedding invisible OCR text layers (`src/engine/ocrClient.ts`), headers/footers/Bates numbering (`src/features/pages/pageOps.ts`), and watermarks (`src/features/tools/DocumentToolsModals.tsx`)
- `tesseract.js` 7.0.0 (`tesseract.js`) & `@tesseract.js-data/eng` 1.0.0 - Offline client-side OCR using local worker (`public/wasm/tesseract-worker.min.js`), WASM cores (`public/wasm/tesseract-core-simd-lstm.wasm*`, `public/wasm/tesseract-core-lstm.wasm*`), and bundled English traineddata (`public/tessdata/eng.traineddata.gz`) via `src/engine/ocrClient.ts`
- `idb` 8.0.4 (`idb`) - Typed IndexedDB wrapper (`papelle-local-db`) storing the active PDF session (`sessions`) and saved user signatures (`signatures`) in `src/engine/idbSession.ts`
- `fflate` 0.8.3 (`fflate`) - Client-side ZIP archive creation (`zipSync`) for multi-part PDF splitting (`src/features/pages/pageOps.ts`, `src/features/tools/DocumentToolsModals.tsx`)

**Infrastructure:**
- `@universal-office/font-files` 0.9.4 - Supplies 20 metric-compatible TrueType font files (`Caladea`, `Carlito`, `Liberation Mono`, `Liberation Sans`, `Liberation Serif` across regular/bold/italic/bolditalic) synced to `public/fonts/` by `scripts/sync-assets.mjs` and loaded via `src/styles/fonts.css` and `src/engine/fontMatcher.ts`
- `@fontsource/inter` 5.3.0 & `@fontsource/dancing-script` 5.3.0 - Self-hosted UI (`Inter`) and typed signature (`Dancing Script`) fonts imported directly in `src/index.css`
- Custom TTF repair module (`src/engine/ttfPatcher.ts`) - Synthesizes missing `cmap`, `name`, `OS/2`, and `post` SFNT tables from PDF `/ToUnicode` CMaps and `/CIDToGIDMap` streams for extracted subsetted fonts

## Configuration

**Environment:**
- Zero runtime environment variables or `.env*` files required (no `.env*` files present in workspace)
- Asset sync script `scripts/sync-assets.mjs` runs automatically on `predev` and `prebuild` (`package.json`) to copy WASM binaries, worker scripts, `eng.traineddata.gz`, `cmaps`, `standard_fonts`, and `.ttf` files from `node_modules/` into `public/`
- Static hosting headers and SPA fallback configured in `netlify.toml` (`Content-Type: application/wasm` for `/wasm/*.wasm`, `Content-Type: application/javascript` for `/wasm/*.mjs`, `Cache-Control: public, max-age=0, must-revalidate` for `/sw.js`, and `/* -> /index.html` 200 rewrite)

**Build:**
- `vite.config.ts` - Configures React, Tailwind CSS v4, `VitePWA` (`registerType: 'autoUpdate'`, `devOptions.enabled: false`, offline precache globbing `js,css,html,svg,wasm,ttf,woff,woff2,mjs,gz,bcmap`), `optimizeDeps.exclude: ['mupdf']`, and ES module workers
- `tsconfig.json` - Targets `ES2022`, `moduleResolution: "bundler"`, `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `jsx: "react-jsx"`, excluding `src/**/__tests__` from the app build check while declaring `"types": ["vite/client", "vitest/globals"]`

## Platform Requirements

**Development:**
- Node.js (v22+ / workspace v24.22.3) and npm
- Pre-dev asset sync (`npm run sync-assets` / `predev`) to populate `public/wasm/`, `public/tessdata/`, `public/cmaps/`, `public/standard_fonts/`, and `public/fonts/`
- Chromium binary via `playwright` for running verification scripts in `scripts/verify-*.mjs`

**Production:**
- Static web host serving `dist/` over HTTPS (required for Service Worker registration) with `application/wasm` MIME type for `.wasm` files (configured for Netlify in `netlify.toml`)
- Modern browser supporting ES2022, WebAssembly (including SIMD for `tesseract-core-simd-lstm.wasm`), Web Workers, Canvas 2D, and IndexedDB

---

*Stack analysis: 2026-12-02*
