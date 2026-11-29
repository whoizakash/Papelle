# Folio — Private PDF Editor

Folio is a private, minimal, Apple-style PDF editor that runs **100% client-side** in the browser with **zero backend**, **zero analytics**, and **zero runtime network requests**. Its core focus is seamless, in-place editing of existing PDF text where edits match the original document visually and old text is permanently removed from the PDF content stream.

## Quick Start

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
npm run preview
```

## Architecture

- **`src/app/`**: Application shell (`App.tsx`, `DropZone.tsx`, `Toolbar.tsx`, `MobileBottomBar.tsx`, `PageViewport.tsx`, `PasswordModal.tsx`, `KeyboardShortcutsModal.tsx`).
- **`src/components/`**: Apple HIG UI primitives (`GlassPanel`, `SegmentedControl`, `PillButton`, `IconButton`, `ModalSheet`, `Slider`, `Switch`) and a consistent 1.5px stroke SVG icon set (`Icon.tsx`).
- **`src/engine/`**:
  - `pdfjsClient.ts`: Local `pdf.js` rendering, text extraction, color extraction, and outline loading using local `/wasm/pdf.worker.min.mjs`, `/cmaps/`, and `/standard_fonts/`.
  - `mupdfClient.ts` & `src/workers/mupdf.worker.ts`: Off-main-thread MuPDF WASM worker for redaction-based text removal, page rearrangement, rotation, grafting/merging, splitting, compression, AES-256 encryption/decryption, metadata editing/stripping, AcroForm widget reading/writing, flattening, real PDF annotations, and pixel visual diff.
  - `textGrouper.ts`: Groups `pdf.js` text items into logical lines and paragraphs by baseline proximity, rotation angle, column boundaries, RTL detection, and ligature normalization.
  - `fontMatcher.ts`: 4-tier font matching pipeline mapping embedded PDF fonts to metric-compatible local TTFs (`Carlito`, `Caladea`, `Liberation Sans`, `Liberation Serif`, `Liberation Mono`) plus in-memory user font uploads.
  - `textEditor.ts`: True text removal via MuPDF redaction + baseline-accurate text insertion via `pdf-lib` + `@pdf-lib/fontkit`.
  - `ocrClient.ts`: Local `tesseract.js` OCR using `/wasm/tesseract-*` and `/tessdata/eng.traineddata.gz` with background color sampling for scanned pages.
  - `idbSession.ts`: IndexedDB autosave and opted-in signature storage with one-click local data wipe.
- **`src/features/`**: Modular feature layers for `edit-text`, `pages`, `annotate`, `forms`, and `tools`.
- **`src/store/useAppStore.ts`**: Zustand store with command-pattern unlimited undo/redo (`DocumentCommand[]`) until export.

## Known Limitations

- **Exact Proprietary Fonts**: If a PDF uses an embedded proprietary font subset (e.g., proprietary corporate typefaces) that does not contain all glyphs needed for new characters, Folio substitutes the closest metric-compatible bundled font (`Carlito` for Calibri, `Caladea` for Cambria, `Liberation Sans/Serif/Mono` for Arial/Helvetica/Times/Courier) and displays a `"Font substituted"` chip with an option to upload your own `.ttf`/`.otf` in memory.
- **Complex Multi-Script Shaping**: While Unicode, accents, Greek, Cyrillic, and RTL direction are preserved, advanced OpenType shaping (e.g., complex Arabic contextual ligatures or Devanagari conjuncts) depends on the browser/fontkit subsetting engine and may render differently between the browser preview and exported PDF.
- **OCR Language**: English (`eng.traineddata.gz`) is bundled locally for zero-network offline OCR; additional Tesseract languages are not bundled to keep offline cache size manageable.
- **Rotated Page Content Re-insertion**: While horizontal and arbitrarily rotated text spans on standard pages preserve angle cleanly, pages with non-zero `/Rotate` metadata boxes may require normalizing page rotation before complex multi-line reflow.
