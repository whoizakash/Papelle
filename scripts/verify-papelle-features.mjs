import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument, rgb } from 'pdf-lib';
import * as mupdf from 'mupdf';

const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

// Ensure an image-containing PDF fixture exists (using a valid PNG embedded in pdf-lib)
const imageFixture = resolve('test-fixtures/13-image-delete.pdf');
if (!existsSync(imageFixture)) {
  const doc = await PDFDocument.create();
  const pg0 = doc.addPage([612, 792]);
  // 2x2 solid blue PNG (minimal valid base64 PNG)
  const pngB64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAADklEQVR4nGP4z4AEGJkZAAAd/wL/7o2sNwAAAABJRU5ErkJggg==';
  const pngBytes = Uint8Array.from(Buffer.from(pngB64, 'base64'));
  const embeddedImg = await doc.embedPng(pngBytes);
  pg0.drawImage(embeddedImg, { x: 80, y: 520, width: 140, height: 140 });
  pg0.drawText('Header Above Image', { x: 80, y: 700, size: 16, color: rgb(0.1, 0.1, 0.12) });
  writeFileSync(imageFixture, await doc.save());
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1366, height: 860 },
  acceptDownloads: true,
});
const page = await context.newPage();

const consoleErrors = [];
const externalRequests = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => consoleErrors.push(e.message));
page.on('request', (req) => {
  const url = req.url();
  if (!url.startsWith('http://localhost:5174') && !url.startsWith('data:') && !url.startsWith('blob:')) {
    externalRequests.push(url);
  }
});

// ---------------------------------------------------------------------------
// 1. Start with a blank document & click blank area to add text
// ---------------------------------------------------------------------------
await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /start (?:with a )?blank document/i }).click();
await page.getByText('untitled.pdf').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);

// Click in blank page container (~x: 180, y: 200 inside the page card)
const pageCard = page.locator('[data-page-index="0"]').first();
const layerBox = await pageCard.boundingBox();
await page.mouse.click(layerBox.x + 160, layerBox.y + 180);
await page.getByRole('region', { name: 'Text Inspector' }).waitFor({ timeout: 8000 });
const newEditor = page.getByLabel('Edit PDF text block');
await newEditor.click();
await page.keyboard.press('Control+a');
await page.keyboard.type('Blank document paragraph added seamlessly');
await page.screenshot({ path: resolve(outDir, 'papelle-blank-doc-add-text.png') });
await page.mouse.click(layerBox.x + 160, layerBox.y + 320);
await page.getByText('Text added').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);

// Insert a blank page using per-page bar and rotate page 1
const insertHereBtn = page.getByRole('button', { name: /\+ Insert page here/i }).first();
await insertHereBtn.click();
await page.waitForTimeout(450);
const pageCountAfterInsert = await page.getByRole('button', { name: /\+ Insert page here/i }).count();

// ---------------------------------------------------------------------------
// 2. Load 12-subset-playbook.pdf: anchored inspector, Duplicate & Delete line, History revert
// ---------------------------------------------------------------------------
await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/12-subset-playbook.pdf'));
await page.getByText('12-subset-playbook.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(700);

const line2 = page.getByRole('button', { name: /Edit text: A Claude Skill is a reusable workflow/i });
await line2.click();
await page.getByRole('region', { name: 'Text Inspector' }).waitFor({ timeout: 8000 });
await page.waitForTimeout(350);
const inspectorBox = await page.getByRole('region', { name: 'Text Inspector' }).boundingBox();
const pageCardBox = await page.locator('[data-page-index="0"]').first().boundingBox();
const inspectorOutsidePage =
  inspectorBox && pageCardBox ? inspectorBox.y + inspectorBox.height <= pageCardBox.y + 4 : false;
const pristineStyle = await page.getByLabel('Edit PDF text block').evaluate((el) => {
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, color: cs.color, boxShadow: cs.boxShadow };
});
const pristineTransparentOnClick =
  pristineStyle.bg === 'rgba(0, 0, 0, 0)' &&
  pristineStyle.color === 'rgba(0, 0, 0, 0)' &&
  pristineStyle.boxShadow === 'none';
await page.screenshot({ path: resolve(outDir, 'papelle-inline-inspector.png') });

// Duplicate the line
await page.getByRole('button', { name: 'Duplicate text' }).click();
await page.getByText('Duplicated text line').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);

// Edit one line and then delete another line
const dupLinesBeforeDelete = await page.getByRole('button', { name: /Edit text: A Claude Skill is a reusable workflow/i }).count();
await page.getByRole('button', { name: /Edit text: A Claude Skill is a reusable workflow/i }).first().click();
await page.getByRole('button', { name: 'Delete text line' }).click();
await page.getByText('Deleted text line').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);

// Open Edit History modal and check it lists steps, then revert 1 step
await page.getByRole('button', { name: 'Edit history' }).click();
await page.getByText('Edit History').waitFor({ timeout: 5000 });
await page.waitForTimeout(350);
await page.screenshot({ path: resolve(outDir, 'papelle-undo-history.png') });
await page.getByRole('button', { name: 'Revert' }).first().click();
await page.waitForTimeout(400);

// Rotate page 1 right via per-page bar & revert back via Undo
await page.getByRole('button', { name: 'Rotate page 1 right' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: resolve(outDir, 'papelle-per-page-controls.png') });
await page.getByRole('button', { name: /Undo/i }).click();
await page.waitForTimeout(400);

// ---------------------------------------------------------------------------
// 3. Quick Form Symbol (✓) & Delete Existing PDF Image on 13-image-delete.pdf
// ---------------------------------------------------------------------------
await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(imageFixture);
await page.getByText('13-image-delete.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(700);

// Switch to Annotate tool
await page.getByRole('tab', { name: 'Annotate' }).click();
await page.waitForTimeout(200);

// Place Checkmark symbol
await page.getByRole('button', { name: 'Place Checkmark (✓)' }).click();
const pageArea = page.locator('[data-page-index="0"]').first();
const pgBox = await pageArea.boundingBox();
await page.mouse.click(pgBox.x + 260, pgBox.y + 150);
await page.getByTestId('symbol-action-popup').waitFor({ timeout: 5000 });
await page.waitForTimeout(200);
await page.getByRole('button', { name: /Apply Overlays/i }).click();
await page.getByText('Committed overlays to PDF').waitFor({ timeout: 10000 });
await page.waitForTimeout(300);

// Verify Delete Image button was removed from navbar, and clicking existing image pops up Delete button
const navDeleteBtnCount = await page.getByRole('button', { name: /Delete.*Image/i }).count();
if (navDeleteBtnCount !== 0) throw new Error(`Expected no Delete Image nav button, found ${navDeleteBtnCount}`);
await page.getByRole('button', { name: 'Highlight', exact: true }).click();
const imgCenterX = pgBox.x + 150 * (pgBox.width / 612);
const imgCenterY = pgBox.y + 202 * (pgBox.height / 792);
await page.mouse.click(imgCenterX, imgCenterY);
const deleteImgBtn = page.getByRole('button', { name: 'Delete PDF image' });
await deleteImgBtn.waitFor({ timeout: 10000 });
await page.screenshot({ path: resolve(outDir, 'papelle-delete-image-hover.png') });
await deleteImgBtn.click();
await page.getByText('Image deleted from PDF').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);
await page.screenshot({ path: resolve(outDir, 'papelle-after-delete-image.png') });

// Export final PDF and verify with MuPDF that 0 images remain
await page.getByRole('button', { name: /Export/i }).click();
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: 'Download' }).click(),
]);
const exportedBytes = readFileSync(await download.path());
const mdoc = new mupdf.PDFDocument(exportedBytes);
const mp0 = mdoc.loadPage(0);
let remainingImages = 0;
mp0.toStructuredText('preserve-images').walk({
  onImageBlock() {
    remainingImages += 1;
  },
});

console.log(
  JSON.stringify(
    {
      pageCountAfterInsert,
      inspectorOutsidePage,
      pristineTransparentOnClick,
      dupLinesBeforeDelete,
      remainingImagesAfterDelete: remainingImages,
      consoleErrors,
      externalRequests,
    },
    null,
    2
  )
);

await browser.close();
if (
  consoleErrors.length > 0 ||
  externalRequests.length > 0 ||
  remainingImages !== 0 ||
  !inspectorOutsidePage ||
  !pristineTransparentOnClick
) {
  process.exitCode = 1;
}
