import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const url = 'http://localhost:5174/';
const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(err.message));

await page.goto(url, { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
await page.getByText('Pages (2)').waitFor({ timeout: 15000 });

// Switch to Pages tool
await page.getByRole('tab', { name: 'Pages' }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: resolve(outDir, 'phase2-pages-bar.png') });

// Duplicate page 1 -> 3 pages
await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
await page.getByText('Pages (3)').waitFor({ timeout: 10000 });

// Rotate page 1
await page.getByRole('button', { name: 'Rotate Right' }).click();
await page.waitForTimeout(400);

// Insert blank page -> 4 pages
await page.getByRole('button', { name: 'Blank Page' }).click();
await page.getByText('Pages (4)').waitFor({ timeout: 10000 });

// Merge another PDF -> 5 pages
await page.getByRole('button', { name: 'Merge / Insert' }).click();
await page.getByRole('dialog').locator('input[type="file"]').setInputFiles(resolve('test-fixtures/02-invoice.pdf'));
await page.getByRole('button', { name: /Combine \(1\)/ }).click();
await page.getByText('Pages (5)').waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
await page.screenshot({ path: resolve(outDir, 'phase2-after-ops.png') });

// Undo merge -> back to 4 pages
await page.getByRole('button', { name: /Undo/i }).click();
await page.getByText('Pages (4)').waitFor({ timeout: 10000 });

console.log(JSON.stringify({ pagesAfterOps: 5, pagesAfterUndo: 4, consoleErrors }, null, 2));
await browser.close();
if (consoleErrors.length > 0) process.exit(1);
