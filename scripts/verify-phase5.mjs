import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';

const url = 'http://localhost:5174/';
const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
const page = await context.newPage();

const consoleErrors = [];
const externalRequests = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(err.message));
page.on('request', (req) => {
  const reqUrl = req.url();
  if (!reqUrl.startsWith(url) && !reqUrl.startsWith('data:') && !reqUrl.startsWith('blob:')) {
    externalRequests.push(reqUrl);
  }
});

// Create a real scanned-text image-only PDF via headless browser canvas
const pngBase64 = await page.evaluate(() => {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 400;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 48px Arial, sans-serif';
  ctx.fillText('SCANNED REPORT 2026', 60, 140);
  ctx.font = '32px Arial, sans-serif';
  ctx.fillText('Total Revenue: $4,500', 60, 220);
  return c.toDataURL('image/png').split(',')[1];
});
const scanDoc = await PDFDocument.create();
const scanImg = await scanDoc.embedPng(Buffer.from(pngBase64, 'base64'));
const scanPage = scanDoc.addPage([612, 792]);
scanPage.drawImage(scanImg, { x: 40, y: 440, width: 532, height: 236 });
writeFileSync(resolve('test-fixtures/10-scanned-text.pdf'), await scanDoc.save());

// 1. Test AcroForm filling
await page.goto(url, { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/09-acroform.pdf'));
await page.getByText('09-acroform.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(400);

const nameInput = page.getByRole('textbox', { name: /full_name/i });
await nameInput.fill('Tim Cook');
await nameInput.press('Enter');
await page.getByText(/Updated "full_name"/i).waitFor({ timeout: 10000 });

// 2. Test Watermark & Compress in More mode
await page.getByRole('tab', { name: 'More' }).click();
await page.getByRole('button', { name: 'Watermark' }).click();
await page.getByRole('button', { name: 'Apply' }).click();
await page.getByText('Watermark applied').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);
await page.screenshot({ path: resolve(outDir, 'phase5-forms-watermark.png') });

// Compress preview & apply
await page.getByRole('button', { name: 'Compress' }).click();
await page.getByRole('button', { name: 'Preview Size' }).click();
await page.getByText(/Estimated size:/i).waitFor({ timeout: 10000 });
await page.getByRole('button', { name: 'Apply Compression' }).click();
await page.getByText(/Compressed/i).waitFor({ timeout: 10000 });

// Visual Diff modal
await page.getByRole('button', { name: 'Compare' }).click();
await page.getByRole('dialog', { name: /Visual Diff/i }).locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
await page.getByText(/differing pixels detected/i).waitFor({ timeout: 10000 });
await page.waitForTimeout(300);
await page.screenshot({ path: resolve(outDir, 'phase5-compress-diff.png') });
await page.keyboard.press('Escape');

// 3. Test Local Tesseract.js OCR on scanned PDF (via Edit Text scanned-page banner, since OCR was removed from More tab)
await page.locator('input[type="file"]').first().setInputFiles(resolve('test-fixtures/10-scanned-text.pdf'));
await page.getByText('10-scanned-text.pdf').waitFor({ timeout: 10000 });
await page.getByRole('tab', { name: 'More' }).click();
const moreOcrCount = await page.getByRole('button', { name: 'OCR Page' }).count();
if (moreOcrCount !== 0) {
  throw new Error(`Expected OCR Page button removed from More tab, found ${moreOcrCount}`);
}
await page.getByRole('tab', { name: 'Edit Text' }).click();
await page.getByRole('button', { name: /Scanned page detected/i }).click();
await page.getByText(/OCR complete/i).waitFor({ timeout: 45000 });
await page.waitForTimeout(400);
const ocrBlocks = await page.locator('[aria-label^="Edit text:"]').count();
await page.screenshot({ path: resolve(outDir, 'phase5-ocr.png') });

console.log(JSON.stringify({ ocrBlocks, consoleErrors, externalRequests }, null, 2));
await browser.close();

if (ocrBlocks < 1 || consoleErrors.length > 0 || externalRequests.length > 0) {
  process.exit(1);
}
