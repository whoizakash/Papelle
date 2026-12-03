---
last_mapped_commit: 75f380a75f5cecd0c165c8079a4342fd810c45fe
last_mapped_at: 2026-12-02
---
# Coding Conventions

**Analysis Date:** 2026-12-02

## Naming Patterns

**Files:**
- React components: `PascalCase.tsx` (e.g., `src/app/PageViewport.tsx`, `src/components/AppleUI.tsx`, `src/features/edit-text/TextEditLayer.tsx`)
- Non-component TypeScript modules (engines, helpers, stores, workers, types): `camelCase.ts` (e.g., `src/engine/fontMatcher.ts`, `src/features/pages/pageOps.ts`, `src/store/useAppStore.ts`, `src/workers/mupdf.worker.ts`)
- Unit test files: `<module>.test.ts` inside `__tests__/` subdirectories (e.g., `src/engine/__tests__/textGrouper.test.ts`, `src/features/pages/__tests__/pageOps.test.ts`)
- Node/Playwright automation scripts: `kebab-case.mjs` in `scripts/` (e.g., `scripts/verify-phase3.mjs`, `scripts/generate-test-pdfs.mjs`)

**Functions:**
- `camelCase` for helpers, engine functions, async actions, and event handlers (`handleDownloadExport`, `commitTextBlockEdit`, `computeReorderedIndices`, `stripSubsetPrefix`)
- `handle*` prefix for UI event/action callbacks (`handleOpenFile`, `handleCommit`, `handleFlush`, `handleTouchStart`, `handleRequestOcr`)
- `compute*` / `parse*` / `build*` prefixes for pure calculation helpers (`computeDeletedIndices`, `parsePageRanges`, `buildDashedSelectionPath`, `buildCssFontStack`)
- `use*` prefix reserved for Zustand store hook `useAppStore` (`src/store/useAppStore.ts`); components rely on standard React hooks rather than custom `use*` hook files

**Variables:**
- `camelCase` for local variables, refs, and Zustand state slices (`pdfBytes`, `activeTextDraft`, `committingRef`, `viewportRef`)
- `UPPER_SNAKE_CASE` for module-level constants, lookup tables, and design tokens (`SPRING_CONFIG`, `BUNDLED_FONT_FAMILIES`, `TTF_MAP`, `TOOL_OPTIONS`, `COLOR_PRESETS`, `SELECTION_BORDER_PAD_X`, `DB_NAME`)
- `*Ref` suffix for React refs (`canvasRef`, `wrapperRef`, `editableRef`, `pinchStartDist`)

**Types:**
- `PascalCase` for TypeScript `interface` and `type` declarations (`AppState`, `TextBlock`, `TextEditDraft`, `OverlayObject`, `MainTool`, `AnnotateSubTool`, `DocumentCommand`)
- Component props interfaces named `<ComponentName>Props` (`SegmentedControlProps`, `ModalSheetProps`, `PageViewportProps`, `TextInspectorProps`)
- Shared domain types centralized in `src/types/papelle.ts`; component-local prop and helper interfaces stay in the owning file

## Code Style

**Formatting:**
- No Prettier config file is present in the repository; formatting follows consistent hand-maintained rules:
  - 2-space indentation
  - Single quotes for TypeScript/CSS strings (`'edit-text'`, `'@tailwindcss/vite'`)
  - Semicolons required
  - Trailing commas in multiline objects, arrays, and parameter lists
  - Double quotes in JSX attributes (`className="..."`, `aria-label="..."`)

**Linting & Type Checking:**
- No ESLint configuration file is present; static quality gates rely on strict TypeScript compilation (`tsc -b` in `npm run build` via `package.json`).
- `tsconfig.json` enforces:
  - `"strict": true`
  - `"noUnusedLocals": true`
  - `"noUnusedParameters": true`
  - `"noFallthroughCasesInSwitch": true`
  - `"isolatedModules": true`
  - `"target": "ES2022"`, `"jsx": "react-jsx"`
- Note that `tsconfig.json` has `"exclude": ["src/**/__tests__"]`, so test files are type-checked/transformed by Vitest rather than `tsc -b`.

**Styling & Design System:**
- **Tailwind CSS v4** (`@tailwindcss/vite` plugin in `vite.config.ts`, imported via `@import 'tailwindcss';` in `src/index.css`) combined with CSS custom properties for light/dark theming.
- **Theme CSS Variables (`src/index.css`):** Semantic tokens defined on `:root` (light) and `:root[data-theme='dark']` (dark):
  - Surfaces: `--bg-canvas`, `--bg-shell`, `--bg-glass`, `--bg-glass-strong`, `--bg-control`, `--bg-control-hover`, `--bg-segment-active`
  - Text: `--text-primary`, `--text-secondary`, `--text-tertiary`
  - Accents & status: `--accent`, `--accent-soft`, `--danger`, `--success`, `--warning`
  - Borders & elevation: `--hairline`, `--hairline-strong`, `--shadow-glass`, `--shadow-popover`, `--shadow-page`
- **Utility classes in `src/index.css`:** `.glass-surface`, `.glass-popover`, `.hairline`, `.hairline-b`, `.hairline-t`, `.hairline-r`, `.hairline-l`, `.focus-ring`, `.no-print`, and `.papelle-text-layer`.
- **Self-hosted Fonts:** UI fonts (`@fontsource/inter`, `@fontsource/dancing-script`) imported in `src/index.css`; metric-compatible PDF editing fonts (`Liberation Sans`, `Liberation Serif`, `Liberation Mono`, `Carlito`, `Caladea`) declared via `@font-face` in `src/styles/fonts.css` pointing to `/fonts/*.ttf`.
- **Shared Apple-style UI primitives (`src/components/AppleUI.tsx`):** `SegmentedControl`, `PillButton`, `IconButton`, `Switch`, `Slider`, `ModalSheet`, and shared `SPRING_CONFIG` for Framer Motion (`framer-motion`). Components combine Tailwind layout/spacing utilities with inline `style={{ ... }}` referencing CSS variables (`var(--bg-control)`, `var(--hairline)`, `var(--text-primary)`).

## Import Organization

**Order:**
1. React and framework imports (`import React, { useEffect, useRef, useState } from 'react';`)
2. Third-party library imports (`framer-motion`, `pdf-lib`, `zustand`, `@dnd-kit/core`)
3. Internal engine, store, and shared component imports (`../store/useAppStore`, `../components/AppleUI`, `../../engine/mupdfClient`)
4. Sibling/feature imports (`./textEditCallbacks`, `./UndoHistoryModal`)
5. Type-only imports (`import type { ... }`), typically grouped at the top or placed with their module group using `import type`

**Path Aliases:**
- None configured (`tsconfig.json` and `vite.config.ts` use standard relative paths such as `../engine/...`, `../../components/...`).

## Component & State Patterns

**React Components:**
- Functional components typed as `React.FC<Props>` (`export const Toolbar: React.FC<ToolbarProps> = ...`) or named generic `export function` when generic type parameters are needed (e.g., `SegmentedControl<T extends string>` in `src/components/AppleUI.tsx`).
- `React.memo` used for heavy list items such as `PageCard` in `src/app/PageViewport.tsx`.
- `createPortal(..., document.body)` used for modal sheets (`ModalSheet` in `src/components/AppleUI.tsx`).
- Accessibility attributes (`role`, `aria-label`, `aria-modal`, `aria-selected`, `aria-pressed`, `data-testid`, `data-page-index`) are applied consistently on interactive controls and canvas containers, and relied upon directly by Playwright verification scripts.

**Zustand Store (`src/store/useAppStore.ts`):**
- Single global store created with `create<AppState>((set, get) => ({ ... }))`.
- Components subscribe via granular atomic selectors (`useAppStore((s) => s.pdfDoc)`) to avoid unnecessary re-renders.
- Imperative non-reactive reads inside event listeners or async handlers use `useAppStore.getState()` (e.g., keyboard shortcuts and export in `src/app/App.tsx`, wheel zoom in `src/app/PageViewport.tsx`).
- Document edits flow through `applyDocumentEdit(label, nextBytes, nextOverlays)` and `commitOverlaysChange(label, nextOverlays)`, pushing `DocumentCommand` entries onto `undoStack`, clearing `redoStack`, disposing prior `PDFDocumentProxy` instances via `setTimeout(() => disposePdfDoc(pdfDoc), 0)`, and debouncing IndexedDB persistence (`scheduleAutosave`, 800ms).

**Cross-Component Text Edit Coordination:**
- Active inline text edit callbacks (`commit`, `flush`, `duplicate`, `deleteLine`, `makeLink`, `cancel`) are bridged between `TextEditLayer` (`src/features/edit-text/TextEditLayer.tsx`) and `TextInspector` / `useAppStore` via `src/features/edit-text/textEditCallbacks.ts` using module-level subscription (`subscribeTextEditActions`) and serialized promise locking (`runSerializedFlush`).

**Web Worker RPC (`src/engine/mupdfClient.ts` & `src/workers/mupdf.worker.ts`):**
- Singleton `mupdfClient` manages a lazy-instantiated ES module `Worker` (`type: 'module'`), correlating requests via incrementing `id` and `Map<number, PendingCall>`.
- Input `Uint8Array` buffers are defensively copied (`new Uint8Array(bytes)`) before `postMessage` to prevent detached buffer issues when transferring `ArrayBuffer`s.

## Error Handling

**Patterns:**
- **Worker boundary (`src/workers/mupdf.worker.ts`):** Top-level `try { ... } catch (err)` catches all MuPDF/worker exceptions, extracts `err instanceof Error ? err.message : String(err)`, and posts `{ id: req.id, ok: false, error: message }`. Sentinel error strings like `'PASSWORD_REQUIRED'` are thrown for expected flow control.
- **Store & UI actions:** Async actions (`openPdfFile` in `src/store/useAppStore.ts`, `handleRequestOcr` in `src/app/App.tsx`, `handleCommit` in `src/features/edit-text/TextEditLayer.tsx`, `handleOcr` in `src/features/tools/MoreToolsContextualBar.tsx`) wrap async work in `try / catch`, normalizing `err instanceof Error ? err.message : fallback` into either `errorMessage` state (rendered via `role="alert"` in `src/app/DropZone.tsx`) or transient toast notifications (`showToast(msg)`).
- **Non-critical / optional metadata queries:** Calls such as `mupdfClient.getWidgets(...)`, `mupdfClient.getPageFontHints(...)`, `mupdfClient.extractPageFonts(...)`, IndexedDB reads/writes in `src/engine/idbSession.ts`, `localStorage` access in `src/store/useAppStore.ts`, and cancelled render tasks in `src/app/PageViewport.tsx` use `.catch(() => [])` or empty `catch {}` blocks to degrade gracefully without blocking document rendering.
- **Strict validation throws:** Core engine invariants throw explicit `Error` instances when preconditions fail (e.g., `throw new Error(\`Failed to load local font /fonts/${ttfFile}\`)` in `src/engine/fontMatcher.ts`, `throw new Error(\`Page ${block.pageIndex + 1} not found\`)` in `src/engine/textEditor.ts`).

## Logging

**Framework:** None (`console` in `src/` is unused)

**Patterns:**
- Application source under `src/` contains zero `console.log`, `console.warn`, or `console.error` calls; user-visible status and failure feedback goes exclusively through `useAppStore.getState().showToast(...)` and `errorMessage`.
- Node scripts under `scripts/` (`scripts/sync-assets.mjs`, `scripts/verify-*.mjs`) use `console.log` (often JSON-serialized diagnostics) and `console.warn`.

## Comments

**When to Comment:**
- Inline comments explain non-obvious invariants, coordinate-system quirks, and PDF engine edge cases rather than narrating syntax (e.g., `// Double-buffer onto an offscreen canvas so the visible canvas never flashes blank white` in `src/engine/pdfjsClient.ts`, `// Never crush words/spaces with extreme negative tracking when glyph metrics differ` in `src/features/edit-text/TextEditLayer.tsx`, `// Auto fit-width ONLY when opening a document (not on every text/annotation commit)` in `src/app/App.tsx`).
- Short section header comments separate logical JSX regions (`{/* Left: Sidebar & File */}`, `{/* Center: Segmented Control (Desktop & Tablet) */}` in `src/app/Toolbar.tsx`).

**JSDoc/TSDoc:**
- Sparse and selective: used on tricky geometric or low-level helper functions (e.g., `buildDashedSelectionPath` in `src/components/TextSelectionBorder.tsx`), while most exported functions rely on descriptive TypeScript signatures and parameter/return types.

## Function Design

**Size:**
- Pure helper functions in `src/features/pages/pageOps.ts`, `src/features/edit-text/textEditCallbacks.ts`, and `src/engine/fontMatcher.ts` are kept concise and single-purpose (typically 10–40 lines).
- Large canvas/overlay interaction components (`src/features/edit-text/TextEditLayer.tsx`, `src/features/annotate/AnnotationLayer.tsx`, `src/features/annotate/AnnotateContextualBar.tsx`) co-locate module-private pure helpers at the top of the file above the React component.

**Parameters:**
- Functions with 1–4 parameters use positional arguments; complex engine or worker calls (`createAnnotation` in `src/engine/mupdfClient.ts`) accept a typed options object (`payload: { ... }`).

**Return Values:**
- Async operations return typed `Promise<T>` (`Promise<Uint8Array>`, `Promise<PageMeta[]>`, `Promise<SavedSession | null>`).
- Pure list/index transforms return new arrays/objects without mutating inputs (`computeReorderedIndices`, `computeDeletedIndices` in `src/features/pages/pageOps.ts`).

## Module Design

**Exports:**
- Named exports are preferred across all modules (`export const Toolbar`, `export function matchPdfFont`, `export const useAppStore`).
- `src/app/App.tsx` includes `export default App;` alongside `export const App`; other modules use named exports only.

**Barrel Files:**
- Not used. Modules import directly from the specific target file (e.g., `../engine/pdfjsClient`, `../../components/AppleUI`).

---

*Convention analysis: 2026-12-02*
