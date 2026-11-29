import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import * as mupdf from 'mupdf';

const url = 'http://localhost:5174/';
const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(err.message));

await page.goto(url, { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
await page.getByText('Pages (2)').waitFor({ timeout: 15000 });
await page.waitForTimeout(800);

// Click the heading text block to enter inline edit mode
const headingBtn = page.getByRole('button', { name: /Edit text: Quarterly Business Review/i });
await headingBtn.click();
await page.getByRole('region', { name: 'Text Inspector' }).waitFor({ timeout: 8000 });
await page.waitForTimeout(250);

// Edit the text inside contenteditable
const editor = page.getByLabel('Edit PDF text block');
await editor.click();
await page.keyboard.press('Control+a');
await page.keyboard.type('Quarterly Business Review — Q1 2027');
await page.waitForTimeout(200);
await page.screenshot({ path: resolve(outDir, 'phase3-editing-inline.png') });

// Commit edit
await page.getByRole('button', { name: 'Apply' }).click();
await page.getByText('Text updated').waitFor({ timeout: 15000 });
await page.waitForTimeout(600);
await page.screenshot({ path: resolve(outDir, 'phase3-after-commit.png') });

// Verify exported PDF truly removed "Q4 2026" and contains "Q1 2027"
await page.getByRole('button', { name: /Export/i }).click();
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: 'Download' }).click(),
]);
const dlPath = await download.path();
const exportedBytes = readFileSync(dlPath);
const exportedDoc = new mupdf.PDFDocument(exportedBytes);
const exportedPage = exportedDoc.loadPage(0);
const oldHits = exportedPage.search('Q4 2026');
const newHits = exportedPage.search('Q1 2027');

// Test Find & Replace on invoice
await page.locator('input[type="file"]').first().setInputFiles(resolve('test-fixtures/02-invoice.pdf'));
await page.getByText('02-invoice.pdf').waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
await page.getByRole('button', { name: /Search & Replace/i }).click();
await page.getByPlaceholder('Find text…').fill('Acme Design Systems');
await page.getByPlaceholder('Replace with…').fill('Cupertino Design Labs');
await page.getByRole('button', { name: 'Find', exact: true }).click();
await page.getByText('1 / 1').waitFor({ timeout: 5000 });
await page.getByRole('button', { name: 'Replace', exact: true }).click();
await page.getByText('Replaced match').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);
await page.screenshot({ path: resolve(outDir, 'phase3-find-replace.png') });

// Verify diverse PDFs load & group blocks cleanly
const diverseResults = {};
for (const fname of [
  '03-multicolumn.pdf',
  '04-latex-academic.pdf',
  '05-rotated-mixed.pdf',
  '06-unicode-ligatures.pdf',
  '07-mono-code.pdf',
  '08-standard14.pdf',
]) {
  await page.locator('input[type="file"]').first().setInputFiles(resolve('test-fixtures', fname));
  await page.getByText(fname).waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  const blockCount = await page.locator('[aria-label^="Edit text:"]').count();
  diverseResults[fname] = blockCount;
}

console.log(JSON.stringify({
  oldHitsAfterExport: oldHits.length,
  newHitsAfterExport: newHits.length,
  diverseResults,
  consoleErrors,
}, null, 2));

await browser.close();
if (oldHits.length !== 0 || newHits.length === 0 || consoleErrors.length > 0) {
  process.exit(1);
}
