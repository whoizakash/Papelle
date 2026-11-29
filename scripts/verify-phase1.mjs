import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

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

await page.goto(url, { waitUntil: 'networkidle' });
await page.getByText('Drop a PDF to begin').waitFor();
await page.waitForTimeout(350);
await page.screenshot({ path: resolve(outDir, 'phase1-empty-light.png') });

// Toggle dark mode
await page.getByRole('button', { name: /Switch to dark mode/i }).click();
await page.waitForTimeout(350);
const darkAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
await page.screenshot({ path: resolve(outDir, 'phase1-empty-dark.png') });

// Toggle back to light mode
await page.getByRole('button', { name: /Switch to light mode/i }).click();
await page.waitForTimeout(250);

// Upload test PDF
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
await page.getByText('Pages (2)').waitFor({ timeout: 15000 });
await page.waitForTimeout(900);

// Verify canvas rendered pixels
const canvasStats = await page.evaluate(() => {
  const canvases = Array.from(document.querySelectorAll('canvas'));
  return canvases.map((c) => ({ w: c.width, h: c.height }));
});

// Test zoom in
await page.getByRole('button', { name: 'Zoom in' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: resolve(outDir, 'phase1-opened-pdf.png') });

console.log(JSON.stringify({
  darkAttr,
  canvasStats,
  consoleErrors,
  externalRequests,
}, null, 2));

await browser.close();
if (consoleErrors.length > 0 || externalRequests.length > 0) {
  process.exit(1);
}
