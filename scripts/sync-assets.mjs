import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(root, 'public');

function copyFile(srcRel, destRel) {
  const src = resolve(root, srcRel);
  const dest = resolve(pub, destRel);
  if (!existsSync(src)) {
    console.warn(`[sync-assets] Missing source: ${srcRel}`);
    return;
  }
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest);
}

function copyDir(srcRel, destRel) {
  const src = resolve(root, srcRel);
  const dest = resolve(pub, destRel);
  if (!existsSync(src)) {
    console.warn(`[sync-assets] Missing directory: ${srcRel}`);
    return;
  }
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}

// 1. WASM & Workers
copyFile('node_modules/mupdf/dist/mupdf-wasm.wasm', 'wasm/mupdf-wasm.wasm');
copyFile('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'wasm/pdf.worker.min.mjs');
copyFile('node_modules/tesseract.js/dist/worker.min.js', 'wasm/tesseract-worker.min.js');
copyFile('node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'wasm/tesseract-core-simd-lstm.wasm.js');
copyFile('node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', 'wasm/tesseract-core-simd-lstm.wasm');
copyFile('node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'wasm/tesseract-core-lstm.wasm.js');
copyFile('node_modules/tesseract.js-core/tesseract-core-lstm.wasm', 'wasm/tesseract-core-lstm.wasm');

// 2. Tesseract English traineddata (local, offline)
copyFile('node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz', 'tessdata/eng.traineddata.gz');

// 3. pdf.js CMaps & Standard Fonts (for zero external network calls)
copyDir('node_modules/pdfjs-dist/cmaps', 'cmaps');
copyDir('node_modules/pdfjs-dist/standard_fonts', 'standard_fonts');

// 4. Metric-compatible Open Source Fonts (TTF)
const fontFiles = [
  'caladea-bold.ttf',
  'caladea-bolditalic.ttf',
  'caladea-italic.ttf',
  'caladea-regular.ttf',
  'carlito-bold.ttf',
  'carlito-bolditalic.ttf',
  'carlito-italic.ttf',
  'carlito-regular.ttf',
  'liberationmono-bold.ttf',
  'liberationmono-bolditalic.ttf',
  'liberationmono-italic.ttf',
  'liberationmono-regular.ttf',
  'liberationsans-bold.ttf',
  'liberationsans-bolditalic.ttf',
  'liberationsans-italic.ttf',
  'liberationsans-regular.ttf',
  'liberationserif-bold.ttf',
  'liberationserif-bolditalic.ttf',
  'liberationserif-italic.ttf',
  'liberationserif-regular.ttf',
];

for (const file of fontFiles) {
  copyFile(`node_modules/@universal-office/font-files/${file}`, `fonts/${file}`);
}

console.log('[sync-assets] All WASM, worker, font, cmap, and tessdata assets synced to /public.');
