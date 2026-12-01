# Papelle — Implementation Plan

## Vision & Hard Constraints
Papelle is a 100% client-side, private, minimal, Apple-style PDF editor whose primary focus is **seamless editing of existing text** inside PDFs so edits look indistinguishable from the original document and old text is permanently removed from the content stream.

- **Zero backend / zero runtime network calls**: All fonts, WASM binaries (`mupdf`, `pdf.js`, `tesseract.js` core & `eng` traineddata), and Web Workers are bundled locally.
- **No gates**: Opens straight to a centered drop zone.
- **Offline-first PWA**: Service Worker precaches app shell, WASM, workers, and fonts.
- **Non-destructive editing**: Command-pattern undo/redo stack in memory until export; optional IndexedDB autosave with explicit "Clear all local data".

---

## Architecture

### Directory Layout
- `src/app/` — App shell, error boundary, keyboard shortcuts sheet, password prompt, restore-session prompt.
- `src/components/` — Apple HIG UI primitives (`GlassPanel`, `SegmentedControl`, `PillButton`, `Popover`, `BottomSheet`, `Icon`, `Slider`, `Switch`, `ColorSwatch`, `ContextMenu`).
- `src/engine/`
  - `pdfEngine.ts` — Async RPC facade over Web Workers.
  - `textGrouper.ts` — Groups `pdf.js` text items into lines and paragraphs (baseline tolerance, font/size matching, column separation, rotation, RTL, ligatures).
  - `fontMatcher.ts` — 4-tier matching (embedded font check → fuzzy-name mapping to bundled Liberation/Carlito/Caladea/Inter → substitution chip + picker → in-memory TTF/OTF/WOFF2 upload).
  - `commandHistory.ts` — Reversible command pattern (`execute`, `undo`, `redo`, compound commands).
  - `idbSession.ts` — IndexedDB persistence (`idb`) for session recovery and opted-in signatures.
- `src/workers/`
  - `mupdf.worker.ts` — MuPDF WASM operations: redaction-based text removal, text insertion, page ops, annotations, forms, watermark, compression, encryption, metadata, visual diff.
  - `ocr.worker.ts` — Local Tesseract.js OCR for scanned pages.
- `src/features/`
  - `edit-text/` — Hover/select overlays, `contenteditable` editor matching original metrics, floating text inspector, Find & Replace, OCR edit-in-place with background color sampling.
  - `pages/` — Virtualized thumbnail sidebar (`dnd-kit`), multi-select, rotate/delete/duplicate/insert/extract/crop/resize, page numbers, headers/footers, Bates numbering, Merge modal, Split + ZIP (`fflate`).
  - `annotate/` — Text markup annotations, sticky notes, freehand ink/eraser, shapes/callouts/stamps, Add Text, Add Image, whiteout/redaction, signature pad/type/upload, links & outline editor.
  - `forms/` — AcroForm detection, fill, flatten, basic field creation.
  - `tools/` — Watermark, Compress, Encrypt/Decrypt, Metadata, Flatten, PDF↔Images, Search, Visual Diff.
  - `export/` — Download PDF, Print, Save As, `beforeunload` guard.
- `src/store/` — Zustand stores (`documentStore`, `uiStore`, `selectionStore`).
- `public/fonts/`, `public/wasm/`, `public/tessdata/` — Local bundled static assets.

---

## Phased Build & Browser Verification Plan

### Phase 1: Shell, Design System, Drop Zone, Rendering, Thumbnails, PWA
- Scaffold Vite + React + TypeScript + Tailwind CSS + Framer Motion + Zustand + `pdfjs-dist` + `mupdf` + `idb`.
- Bundle local fonts (`Inter`, `Liberation Sans/Serif/Mono`, `Carlito`, `Caladea`, `Dancing Script`) into `/public/fonts` and WASM files into `/public/wasm`.
- Implement Apple HIG design tokens (light/dark system theme + manual toggle, liquid glass surfaces, 0.5px hairlines, SF-style 1.5px SVG icon set, spring motion respecting `prefers-reduced-motion`).
- Build minimal empty state ("Drop a PDF to begin" + "Open File" + drag-and-drop).
- Virtualized progressive `pdf.js` page canvas rendering, smooth zoom (fit width, fit page, 25–400%), collapsible thumbnail sidebar, PWA manifest + Service Worker offline cache, IndexedDB autosave & "Clear all local data".
- **Browser Test & Screenshot**: Empty state (light/dark), opened multi-page PDF, zoom & thumbnails, zero external network requests.

### Phase 2: Page Operations, Merge & Split
- `dnd-kit` drag-to-reorder thumbnails, Shift/Cmd multi-select.
- Delete, duplicate, rotate 90°, insert blank page, extract selected pages.
- Crop & resize pages, page numbers, headers/footers, Bates numbering.
- Merge modal (drop multiple PDFs/images, reorder visually, insert at chosen position).
- Split modal (page ranges, every N pages, by bookmarks) exporting ZIP via `fflate`.
- Command-pattern undo/redo + Vitest unit tests for page operations.
- **Browser Test & Screenshot**: Reorder, rotate, insert, merge, split export, undo/redo.

### Phase 3: Seamless Text Editing Engine
- Build `textGrouper.ts` + Vitest tests (lines, paragraphs, columns, rotated text, RTL, ligatures, superscript/subscript).
- Build `fontMatcher.ts` + Vitest tests (embedded glyph check, fuzzy-name map, substitution UI chip, custom font upload).
- Build MuPDF worker pipeline: true text removal via MuPDF redaction (zero selectable/searchable remnant) + baseline-accurate text insertion with matched font, size, color, weight, italic, letter-spacing, and re-wrap width.
- Hover outline, click-to-edit `contenteditable` overlay, floating Apple text inspector.
- Generate & test against 10 diverse synthetic test PDFs (Word-style, LaTeX-style, invoice, multi-column, rotated, CJK/Unicode/RTL, ligatures, scanned, etc.) via Playwright/Node script & browser visual inspection.
- **Browser Test & Screenshot**: Before/during/after editing existing text, verifying old text is unselectable/unsearchable after export.

### Phase 4: Annotations, Images, Signatures & Redaction
- Real PDF annotations: highlight, underline, strikethrough, squiggly, sticky notes.
- Freehand pen & eraser (Apple Pencil / pointer events), shapes (rect, ellipse, line, arrow, cloud/callout), stamps.
- Add Text box & Add Image (drag/drop/paste, resize, rotate, crop, opacity, lock aspect ratio, z-order, snap guides, marquee select, multi-object grouping).
- Whiteout vs true Redaction (MuPDF redaction permanently strips content).
- Signature (draw, type with bundled script font, upload) + date/initials stamps.
- **Browser Test & Screenshot**: Annotations, image placement, signature, true redaction verification.

### Phase 5: Forms, Document Tools, OCR & Find/Replace
- AcroForm detection, interactive filling, flattening, basic field creation.
- Links (URL & internal page) & Bookmark/Outline editor.
- Watermark (text/image, opacity, angle, tiling), Compress (presets + size readout), AES-256 Encrypt/Decrypt, Metadata editor/strip, Flatten annotations, PDF ↔ Images.
- Local Tesseract.js OCR for scanned pages ("Make text editable") + background pixel sampling cover-and-replace.
- Document-wide Find & Replace with match preview.
- Visual Diff tool (compare two PDFs).
- **Browser Test & Screenshot**: Forms, watermark, compression size delta, OCR edit, Find & Replace, Visual Diff.

### Phase 6: Responsive, Accessibility, Performance & Offline Polish
- Responsive tablet (700–1099px overlays) and mobile (<700px bottom bar, bottom sheets, 44px targets, pinch-to-zoom, double-tap fit width, long-press context menu, safe-area insets).
- Accessibility audit (keyboard navigation, `?` shortcut sheet, ARIA labels, focus rings, contrast).
- 200+ page performance & memory virtualization verification.
- Offline & zero-network audit + Lighthouse check + README & Known Limitations.
