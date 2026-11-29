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

// Switch to Annotate
await page.getByRole('tab', { name: 'Annotate' }).click();
await page.waitForTimeout(300);

// Get page 0 canvas bounds
const box = await page.locator('[data-page-index="0"]').boundingBox();

// 1. Highlight drag across Executive Summary line
await page.getByRole('button', { name: 'Highlight' }).click();
await page.mouse.move(box.x + 115, box.y + 245);
await page.mouse.down();
await page.mouse.move(box.x + 340, box.y + 275);
await page.mouse.up();
await page.waitForTimeout(500);

// 2. Insert typed signature
await page.getByRole('button', { name: 'Signature' }).click();
await page.getByRole('tab', { name: 'Type' }).click();
await page.getByRole('button', { name: 'Insert Signature' }).click();
await page.waitForTimeout(250);

// 3. Add Stamp
await page.getByRole('button', { name: 'Stamp' }).click();
await page.mouse.click(box.x + 420, box.y + 120);
await page.waitForTimeout(250);

// Commit overlays
await page.getByRole('button', { name: /Apply Overlays/i }).click();
await page.getByText('Committed overlays to PDF').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);

// 4. True Redact over "Quarterly" at top left
await page.getByRole('button', { name: 'True Redact' }).click();
await page.mouse.move(box.x + 110, box.y + 100);
await page.mouse.down();
await page.mouse.move(box.x + 280, box.y + 150);
await page.mouse.up();
await page.getByText('Redaction applied permanently').waitFor({ timeout: 10000 });
await page.waitForTimeout(500);

await page.screenshot({ path: resolve(outDir, 'phase4-annotate-signature-redact.png') });

// Export and inspect PDF annotations & redaction
await page.getByRole('button', { name: /Export/i }).click();
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: 'Download' }).click(),
]);
const dlPath = await download.path();
const exportedDoc = new mupdf.PDFDocument(readFileSync(dlPath));
const p0 = exportedDoc.loadPage(0);
const annots = p0.getAnnotations().map((a) => a.getType());
const redactedHits = p0.search('Quarterly');

console.log(JSON.stringify({ annots, redactedHitsCount: redactedHits.length, consoleErrors }, null, 2));
await browser.close();

if (!annots.includes('Highlight') || redactedHits.length !== 0 || consoleErrors.length > 0) {
  process.exit(1);
}
