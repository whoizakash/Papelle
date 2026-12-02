---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
# External Integrations

**Analysis Date:** 2026-12-02

## APIs & External Services

**Runtime Network Policy (Zero External APIs):**
- None - Papelle operates 100% client-side with zero backend APIs, zero telemetry/analytics, and zero runtime external network requests (`README.md`, verified by offline Playwright checks in `scripts/verify-phase6.mjs`)
- All PDF rendering, OCR, font loading, and document manipulation resources are bundled or synced locally to `public/` via `scripts/sync-assets.mjs`

**Same-Origin & Local Browser Fetch Usage:**
- Bundled metric-compatible TTF fonts - Fetched only from same-origin `/fonts/${ttfFile}` with `{ credentials: 'same-origin' }` (`src/engine/fontMatcher.ts`)
- Local `pdf.js` CMaps & Standard Fonts - Loaded from `/cmaps/` and `/standard_fonts/` with `useSystemFonts: false` (`src/engine/pdfjsClient.ts`)
- Local MuPDF & PDF.js Workers - Loaded from `/wasm/mupdf-wasm.wasm` (`src/workers/mupdf.worker.ts`) and `/wasm/pdf.worker.min.mjs` (`src/engine/pdfjsClient.ts`)
- Local Tesseract OCR Assets - Loaded from `/wasm/tesseract-worker.min.js`, `/wasm/tesseract-core-simd-lstm.wasm.js`, and `/tessdata/eng.traineddata.gz` with `workerBlobURL: false` (`src/engine/ocrClient.ts`)
- In-memory Blob/Data URLs - `fetch(dataUrl)` for converting signature/image data URLs to PNG bytes (`src/engine/annotEngine.ts`) and `fetch(wmImgUrl)` for image watermarks (`src/features/tools/DocumentToolsModals.tsx`)
- Hyperlink Annotations - User-entered URLs (`https://...` or `#page=...`) are embedded purely as PDF `/Link` annotations inside exported PDFs (`src/features/annotate/AnnotationLayer.tsx`, `src/features/edit-text/TextEditLayer.tsx`, `src/workers/mupdf.worker.ts`); the app itself makes no outbound requests to those URLs

## Data Storage

**Databases:**
- Browser IndexedDB (`papelle-local-db`, schema v1) - Client-side persistence only; no remote database
  - Connection: Local browser origin storage (no env vars)
  - Client: `idb` (`openDB<PapelleDB>`) in `src/engine/idbSession.ts`
  - Object Stores:
    - `sessions` (keyPath `id`, stores `'current'` session: `fileName`, raw `bytes` `Uint8Array`, `overlays`, `updatedAt`) with 800ms debounced autosave in `src/store/useAppStore.ts`
    - `signatures` (keyPath `id`, stores reusable `SavedSignature` records with `label`, `dataUrl`, `createdAt`)
- Browser `localStorage` - Stores UI theme preference only under key `'papelle-theme'` (`src/store/useAppStore.ts`, cleared via `clearAllLocalData` in `src/engine/idbSession.ts`)

**File Storage:**
- Local user device only - PDFs, custom fonts, and images are opened from local file inputs / drag-and-drop into browser memory (`Uint8Array`) and exported via client-side Blob downloads (`src/app/App.tsx`, `src/app/DropZone.tsx`, `src/features/tools/DocumentToolsModals.tsx`)

**Caching:**
- Service Worker Offline Cache (Workbox via `vite-plugin-pwa`) - Precaches static app shell, JS/CSS bundles, SVG icons, local TTF/WOFF fonts, WASM binaries, `.bcmap` CMap files, and `.gz` Tesseract traineddata up to 15 MiB per file (`vite.config.ts`)
- In-Memory Font Caches - `fontBytesCache` (`Map<string, Uint8Array>`) and `registeredEmbeddedCss` (`Map<string, string>`) in `src/engine/fontMatcher.ts`

## Authentication & Identity

**Auth Provider:**
- None - No user accounts, login flows, OAuth, or identity providers exist
- Document-level PDF password handling is performed locally in the MuPDF Web Worker (`inspect`, `encrypt` using AES-256, `decrypt` in `src/workers/mupdf.worker.ts` and `src/app/PasswordModal.tsx`)

## Monitoring & Observability

**Error Tracking:**
- None - No Sentry, Datadog, or third-party error reporting SDKs

**Logs:**
- Browser console / local UI error banners and toasts only (`errorMessage`, `toast` in `src/store/useAppStore.ts`)

## CI/CD & Deployment

**Hosting:**
- Netlify (configured in `netlify.toml`) - Static site deployment publishing `dist/` built with `npm run build` on Node 22, including custom MIME headers for `/wasm/*.wasm` and `/wasm/*.mjs`, no-cache revalidate header for `/sw.js`, and SPA `/* -> /index.html` fallback

**CI Pipeline:**
- None configured in repository (`.github/` directory is not present; verification is run locally via `npm test` and `scripts/verify-*.mjs`)

## Environment Configuration

**Required env vars:**
- None - No `.env*` files exist in the repository (`package.json`, `vite.config.ts`, `netlify.toml`)

**Secrets location:**
- Not applicable - Zero API keys, tokens, or backend credentials are used by the application

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- None

---

*Integration audit: 2026-12-02*
