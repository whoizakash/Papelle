import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'test-fixtures');
mkdirSync(outDir, { recursive: true });

function loadFontBytes(name) {
  return readFileSync(resolve(root, 'public/fonts', name));
}

async function makeWordStylePdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const carlitoReg = await doc.embedFont(loadFontBytes('carlito-regular.ttf'));
  const carlitoBold = await doc.embedFont(loadFontBytes('carlito-bold.ttf'));
  const carlitoItalic = await doc.embedFont(loadFontBytes('carlito-italic.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('Quarterly Business Review — Q4 2026', {
    x: 64,
    y: 716,
    size: 20,
    font: carlitoBold,
    color: rgb(0.11, 0.11, 0.12),
  });
  page.drawText('Prepared by Product Operations • Confidential Internal Draft', {
    x: 64,
    y: 692,
    size: 11,
    font: carlitoItalic,
    color: rgb(0.43, 0.43, 0.45),
  });
  page.drawText('Executive Summary', {
    x: 64,
    y: 648,
    size: 14,
    font: carlitoBold,
    color: rgb(0, 0.48, 1),
  });

  const para = [
    'Annual recurring revenue grew by 28% year-over-year across North America and',
    'Europe, driven primarily by enterprise adoption and lower customer churn.',
    'Operating margins improved by 420 basis points following infrastructure updates.',
  ];
  para.forEach((line, i) => {
    page.drawText(line, {
      x: 64,
      y: 622 - i * 18,
      size: 11.5,
      font: carlitoReg,
      color: rgb(0.15, 0.15, 0.16),
    });
  });

  const page2 = doc.addPage([612, 792]);
  page2.drawText('Appendix: Regional Breakdown', {
    x: 64,
    y: 720,
    size: 16,
    font: carlitoBold,
    color: rgb(0.11, 0.11, 0.12),
  });
  page2.drawText('North America contributed $14.2M while EMEA reached $8.6M in net bookings.', {
    x: 64,
    y: 688,
    size: 11.5,
    font: carlitoReg,
    color: rgb(0.15, 0.15, 0.16),
  });

  writeFileSync(resolve(outDir, '01-word-style.pdf'), await doc.save());
}

async function makeInvoicePdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const sans = await doc.embedFont(loadFontBytes('liberationsans-regular.ttf'));
  const sansBold = await doc.embedFont(loadFontBytes('liberationsans-bold.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('INVOICE #INV-2026-0418', { x: 56, y: 724, size: 19, font: sansBold, color: rgb(0.1, 0.1, 0.1) });
  page.drawText('Northwind Studio LLC', { x: 56, y: 696, size: 11, font: sansBold, color: rgb(0.2, 0.2, 0.2) });
  page.drawText('1200 Market Street, Suite 400, San Francisco, CA 94102', { x: 56, y: 680, size: 10, font: sans, color: rgb(0.4, 0.4, 0.4) });

  page.drawText('Bill To:', { x: 56, y: 640, size: 10, font: sansBold, color: rgb(0.4, 0.4, 0.4) });
  page.drawText('Acme Design Systems Inc.', { x: 56, y: 624, size: 11, font: sans, color: rgb(0.1, 0.1, 0.1) });
  page.drawText('Due Date: December 15, 2026', { x: 380, y: 624, size: 11, font: sansBold, color: rgb(0.1, 0.1, 0.1) });

  const rows = [
    ['Design System Audit', '1', '$2,400.00', '$2,400.00'],
    ['Frontend Engineering Sprint', '2', '$3,200.00', '$6,400.00'],
    ['Accessibility Review', '1', '$1,100.00', '$1,100.00'],
  ];
  page.drawText('Description', { x: 56, y: 565, size: 10.5, font: sansBold });
  page.drawText('Qty', { x: 320, y: 565, size: 10.5, font: sansBold });
  page.drawText('Rate', { x: 390, y: 565, size: 10.5, font: sansBold });
  page.drawText('Total', { x: 485, y: 565, size: 10.5, font: sansBold });
  page.drawLine({ start: { x: 56, y: 557 }, end: { x: 556, y: 557 }, thickness: 0.75, color: rgb(0.8, 0.8, 0.8) });

  rows.forEach((r, idx) => {
    const y = 536 - idx * 24;
    page.drawText(r[0], { x: 56, y, size: 10.5, font: sans });
    page.drawText(r[1], { x: 325, y, size: 10.5, font: sans });
    page.drawText(r[2], { x: 390, y, size: 10.5, font: sans });
    page.drawText(r[3], { x: 485, y, size: 10.5, font: sans });
  });

  page.drawText('Subtotal: $9,900.00', { x: 430, y: 440, size: 11, font: sans });
  page.drawText('Total Due: $9,900.00', { x: 422, y: 418, size: 12.5, font: sansBold, color: rgb(0, 0.48, 1) });

  writeFileSync(resolve(outDir, '02-invoice.pdf'), await doc.save());
}

async function makeMultiColumnPdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const serif = await doc.embedFont(loadFontBytes('liberationserif-regular.ttf'));
  const serifBold = await doc.embedFont(loadFontBytes('liberationserif-bold.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('Two-Column Technical Newsletter', { x: 54, y: 730, size: 18, font: serifBold });
  const leftLines = [
    'Local-first software keeps user data on',
    'the client device while offering instant',
    'responsiveness and full offline utility.',
    'Modern WebAssembly engines make complex',
    'document manipulation practical right',
    'inside a standard web browser tab.',
  ];
  const rightLines = [
    'By pairing pdf.js rendering with MuPDF',
    'redaction and font subsetting, edits',
    'modify the underlying content stream',
    'instead of painting opaque boxes over',
    'existing text items, leaving zero stale',
    'tokens behind in search indices.',
  ];
  leftLines.forEach((l, i) => page.drawText(l, { x: 54, y: 686 - i * 16, size: 10.5, font: serif }));
  rightLines.forEach((l, i) => page.drawText(l, { x: 324, y: 686 - i * 16, size: 10.5, font: serif }));

  writeFileSync(resolve(outDir, '03-multicolumn.pdf'), await doc.save());
}

async function makeLatexAcademicPdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const caladea = await doc.embedFont(loadFontBytes('caladea-regular.ttf'));
  const caladeaBold = await doc.embedFont(loadFontBytes('caladea-bold.ttf'));
  const caladeaItalic = await doc.embedFont(loadFontBytes('caladea-italic.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('On Exact Baseline Alignment in PDF Content Streams', {
    x: 84,
    y: 716,
    size: 15,
    font: caladeaBold,
  });
  page.drawText('A. Lovelace, C. Babbage', { x: 220, y: 694, size: 11, font: caladeaItalic });
  page.drawText('Abstract', { x: 280, y: 662, size: 11, font: caladeaBold });
  page.drawText(
    'We examine deterministic glyph placement across heterogeneous font subsets.',
    { x: 90, y: 642, size: 10, font: caladea }
  );
  page.drawText(
    'When replacing spans, preserving ascender metrics avoids vertical drift.',
    { x: 90, y: 628, size: 10, font: caladea }
  );
  page.drawText('1. Introduction', { x: 72, y: 590, size: 12, font: caladeaBold });
  page.drawText(
    'Academic typesetting frequently mixes ligatures such as fi and fl with compact',
    { x: 72, y: 570, size: 10.5, font: caladea }
  );
  page.drawText(
    'mathematical notation and tight leading across dense single-column layouts.',
    { x: 72, y: 555, size: 10.5, font: caladea }
  );

  writeFileSync(resolve(outDir, '04-latex-academic.pdf'), await doc.save());
}

async function makeRotatedMixedPdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const sans = await doc.embedFont(loadFontBytes('liberationsans-regular.ttf'));
  const sansBold = await doc.embedFont(loadFontBytes('liberationsans-bold.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('Standard Horizontal Heading', { x: 72, y: 720, size: 16, font: sansBold });
  page.drawText('Normal paragraph line for comparison.', { x: 72, y: 690, size: 12, font: sans });
  page.drawText('Rotated Margin Stamp (90°)', {
    x: 42,
    y: 340,
    size: 12,
    font: sansBold,
    color: rgb(0.8, 0.1, 0.1),
    rotate: degrees(90),
  });
  page.drawText('Diagonal Watermark Draft', {
    x: 180,
    y: 360,
    size: 24,
    font: sansBold,
    color: rgb(0.6, 0.6, 0.65),
    rotate: degrees(35),
  });

  writeFileSync(resolve(outDir, '05-rotated-mixed.pdf'), await doc.save());
}

async function makeUnicodeLigaturesPdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const sans = await doc.embedFont(loadFontBytes('liberationsans-regular.ttf'));
  const serif = await doc.embedFont(loadFontBytes('liberationserif-regular.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('Unicode, Accents & Ligatures Test', { x: 64, y: 720, size: 16, font: sans });
  page.drawText('Café résumé naïve jalapeño — Zürich & São Paulo (€420, £310, ¥5000)', {
    x: 64,
    y: 686,
    size: 11.5,
    font: sans,
  });
  page.drawText('Ligatures: office waffle efficient offline ﬂower ﬁle.', {
    x: 64,
    y: 660,
    size: 11.5,
    font: serif,
  });
  page.drawText('Greek & Cyrillic: Αλφα Βήτα Γάμμα — Привет мир!', {
    x: 64,
    y: 634,
    size: 11.5,
    font: sans,
  });

  writeFileSync(resolve(outDir, '06-unicode-ligatures.pdf'), await doc.save());
}

async function makeMonoCodePdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const mono = await doc.embedFont(loadFontBytes('liberationmono-regular.ttf'));
  const monoBold = await doc.embedFont(loadFontBytes('liberationmono-bold.ttf'));

  const page = doc.addPage([612, 792]);
  page.drawText('// Configuration Reference', { x: 56, y: 724, size: 13, font: monoBold, color: rgb(0, 0.45, 0.85) });
  const lines = [
    'const engine = createPdfEngine({',
    '  offlineOnly: true,',
    '  redactionMode: "remove-underlying-text",',
    '  maxUndoDepth: Infinity,',
    '});',
  ];
  lines.forEach((l, i) => page.drawText(l, { x: 56, y: 694 - i * 16, size: 10.5, font: mono }));
  writeFileSync(resolve(outDir, '07-mono-code.pdf'), await doc.save());
}

async function makeStandard14Pdf() {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const helvBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const times = await doc.embedFont(StandardFonts.TimesRoman);

  const page = doc.addPage([612, 792]);
  page.drawText('Standard-14 Helvetica Bold Heading', { x: 60, y: 720, size: 17, font: helvBold });
  page.drawText('Body copy rendered using unembedded Standard-14 Helvetica font.', {
    x: 60,
    y: 690,
    size: 11.5,
    font: helv,
  });
  page.drawText('Secondary paragraph using Standard-14 Times-Roman.', {
    x: 60,
    y: 664,
    size: 11.5,
    font: times,
  });
  writeFileSync(resolve(outDir, '08-standard14.pdf'), await doc.save());
}

async function makeFormPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();

  page.drawText('Employee Onboarding Form', { x: 60, y: 724, size: 18, font: helv });
  page.drawText('Full Name:', { x: 60, y: 676, size: 11, font: helv });
  const nameField = form.createTextField('full_name');
  nameField.setText('Jane Doe');
  nameField.addToPage(page, { x: 150, y: 668, width: 260, height: 22 });

  page.drawText('Accept Policy:', { x: 60, y: 632, size: 11, font: helv });
  const check = form.createCheckBox('accept_policy');
  check.check();
  check.addToPage(page, { x: 150, y: 628, width: 16, height: 16 });

  page.drawText('Department:', { x: 60, y: 588, size: 11, font: helv });
  const dropdown = form.createDropdown('department');
  dropdown.addOptions(['Engineering', 'Design', 'Product', 'Operations']);
  dropdown.select('Design');
  dropdown.addToPage(page, { x: 150, y: 580, width: 200, height: 22 });

  writeFileSync(resolve(outDir, '09-acroform.pdf'), await doc.save());
}

async function makeScannedImagePdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  // Create a clean uncompressed PNG in-memory? Even simpler: draw a crisp raster-like background box with vector?
  // Wait: for a true image-only page, embed a valid tiny PNG with text rendered via Canvas? In Node without canvas,
  // let's construct a tiny 2-color BMP/PNG or test OCR with a real rendered PNG from Playwright!
  // For now embed a minimal valid PNG image on the page so it's an image-only page with 0 PDF text items.
  const minimalPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAMgAAAAyCAAAAACX8Y5PAAAA' +
    'I0lEQVR4nGNgGAWjYBSMglEwCkbBKBgFo2AUjIJRMAqGFwAA' +
    'yIAAAQAA//8AAAD//wMDAwAAAAABJRU5ErkJggg==';
  const img = await doc.embedPng(Buffer.from(minimalPngBase64, 'base64'));
  page.drawImage(img, { x: 50, y: 550, width: 512, height: 180 });
  writeFileSync(resolve(outDir, '10-image-only.pdf'), await doc.save());
}

await makeWordStylePdf();
await makeInvoicePdf();
await makeMultiColumnPdf();
await makeLatexAcademicPdf();
await makeRotatedMixedPdf();
await makeUnicodeLigaturesPdf();
await makeMonoCodePdf();
await makeStandard14Pdf();
await makeFormPdf();
await makeScannedImagePdf();

console.log('[generate-test-pdfs] Generated 10 test PDFs in /test-fixtures');
