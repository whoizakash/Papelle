import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

// 1. Build a CropBox-offset + subsetted PDF where 'S' is missing from initial subset on line 2
const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
const bodyFont = await doc.embedFont(readFileSync(resolve('public/fonts/carlito-regular.ttf')), { subset: true });
const pg = doc.addPage([612, 820]);
pg.setCropBox(0, 24, 612, 772);
pg.drawText('1. CHARACTER FOUNDATION', { x: 42, y: 600, size: 12, font: bodyFont, color: rgb(0.12, 0.12, 0.14) });

const fixturePath = resolve('test-fixtures/15-cropbox-hybrid.pdf');
writeFileSync(fixturePath, await doc.save());

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(e.message));

await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(fixturePath);
await page.getByText('15-cropbox-hybrid.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(700);

const pageCard = page.locator('[data-page-index="0"]').first();
const pageRect = await pageCard.boundingBox();
const lineBtn = page.getByRole('button', { name: /Edit text: 1\. CHARACTER FOUNDATION/i });
const beforeBox = await lineBtn.boundingBox();

// Expected canvas top-down baseline in viewport coords: CropBox top is 796 (24+772), baseline is 600 -> 196pt from top
const scale = pageRect.width / 612;
const expectedBaselinePx = pageRect.y + (796 - 600) * scale;
const boxContainsBaselineBefore =
  beforeBox.y < expectedBaselinePx && beforeBox.y + beforeBox.height >= expectedBaselinePx - 1;

// Append 'SSS' (missing from initial subset -> triggers hybrid fallback font) and Apply
await lineBtn.click();
const ed = page.getByLabel('Edit PDF text block');
await ed.click();
await page.keyboard.press('End');
await page.keyboard.type('SSS');
// Auto-commit by clicking blank space outside the text block
await page.mouse.click(pageRect.x + 40, pageRect.y + 40);
await page.getByText('Text updated').waitFor({ timeout: 10000 });
await page.waitForTimeout(600);

const afterBtn = page.getByRole('button', { name: /Edit text: 1\. CHARACTER FOUNDATIONSSS/i });
const afterCount = await afterBtn.count();
const afterBox = await afterBtn.boundingBox();
await afterBtn.hover();
await page.waitForTimeout(150);
await page.screenshot({ path: resolve('screenshots/cropbox-hybrid-check.png') });

const boxContainsBaselineAfter =
  afterBox.y < expectedBaselinePx && afterBox.y + afterBox.height >= expectedBaselinePx - 1;
const widthExpandedForSSS = afterBox.width > beforeBox.width + 8;

console.log(
  JSON.stringify(
    {
      boxContainsBaselineBefore,
      afterCount,
      boxContainsBaselineAfter,
      widthExpandedForSSS,
      beforeBox,
      afterBox,
      consoleErrors,
    },
    null,
    2
  )
);

await browser.close();
if (!boxContainsBaselineBefore || afterCount !== 1 || !boxContainsBaselineAfter || !widthExpandedForSSS || consoleErrors.length > 0) {
  process.exitCode = 1;
}
