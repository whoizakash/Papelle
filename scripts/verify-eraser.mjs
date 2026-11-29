import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import * as mupdf from 'mupdf';

const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(e.message));

await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/12-subset-playbook.pdf'));
await page.getByText('12-subset-playbook.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(400);

await page.getByRole('tab', { name: 'Annotate' }).click();
await page.waitForTimeout(250);

const pgBox = await page.locator('[data-page-index="0"]').first().boundingBox();

// 1. Add Highlight on line 1
await page.getByRole('button', { name: 'Highlight', exact: true }).click();
await page.mouse.move(pgBox.x + 80, pgBox.y + 215);
await page.mouse.down();
await page.mouse.move(pgBox.x + 360, pgBox.y + 235);
await page.mouse.up();
await page.waitForTimeout(400);

// 2. Add Underline on line 2
await page.getByRole('button', { name: /Underline \(Right-click for options\)/i }).click();
await page.mouse.move(pgBox.x + 80, pgBox.y + 245);
await page.mouse.down();
await page.mouse.move(pgBox.x + 360, pgBox.y + 265);
await page.mouse.up();
await page.waitForTimeout(400);

// 3. Add Strikethrough on line 3
await page.getByRole('button', { name: 'Strikethrough' }).click();
await page.mouse.move(pgBox.x + 80, pgBox.y + 275);
await page.mouse.down();
await page.mouse.move(pgBox.x + 360, pgBox.y + 295);
await page.mouse.up();
await page.waitForTimeout(400);

// 4. Right-click Eraser button and change size to 40px
const eraserBtn = page.getByRole('button', { name: /Eraser/i });
await eraserBtn.click({ button: 'right' });
const sizeDialog = page.getByRole('dialog', { name: 'Eraser size options' });
await sizeDialog.waitFor({ timeout: 5000 });
await page.screenshot({ path: resolve(outDir, 'eraser-size-menu.png') });
await sizeDialog.getByRole('button', { name: '40px' }).click();
await page.waitForTimeout(150);

// 5. Hover PDF and check custom eraser cursor & cursor: none
await page.mouse.move(pgBox.x + 200, pgBox.y + 225);
await page.waitForTimeout(150);
const cursorEl = page.getByTestId('eraser-cursor');
await cursorEl.waitFor({ timeout: 5000 });
const cursorBox = await cursorEl.boundingBox();
const layerCssCursor = await cursorEl.evaluate((el) => getComputedStyle(el.parentElement).cursor);
await page.screenshot({ path: resolve(outDir, 'eraser-cursor-active.png') });

// 6. Sweep eraser across highlight, underline, and strikethrough
await page.mouse.down();
await page.mouse.move(pgBox.x + 200, pgBox.y + 255, { steps: 6 });
await page.mouse.move(pgBox.x + 200, pgBox.y + 285, { steps: 6 });
await page.mouse.up();
await page.getByText(/Erased 3 markups/i).waitFor({ timeout: 10000 });
await page.waitForTimeout(400);
await page.screenshot({ path: resolve(outDir, 'after-eraser.png') });

// 7. Export PDF and inspect via MuPDF: 0 annotations remaining, all PDF text intact
await page.getByRole('button', { name: /Export/i }).click();
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: 'Download' }).click(),
]);
const exportedBytes = readFileSync(await download.path());
const mdoc = new mupdf.PDFDocument(exportedBytes);
const mp0 = mdoc.loadPage(0);
const remainingAnnots = mp0.getAnnotations().length;
const textLine1Intact = mp0.search('This collection includes 25').length > 0;
const textLine2Intact = mp0.search('workflow across design').length > 0;
const textLine3Intact = mp0.search('communication, and automation').length > 0;

console.log(
  JSON.stringify(
    {
      cursorSizePx: cursorBox ? Math.round(cursorBox.width) : 0,
      layerCssCursor,
      remainingAnnots,
      textLine1Intact,
      textLine2Intact,
      textLine3Intact,
      consoleErrors,
    },
    null,
    2
  )
);

await browser.close();
if (
  Math.round(cursorBox?.width ?? 0) !== 40 ||
  layerCssCursor !== 'none' ||
  remainingAnnots !== 0 ||
  !textLine1Intact ||
  !textLine2Intact ||
  !textLine3Intact ||
  consoleErrors.length > 0
) {
  process.exitCode = 1;
}
