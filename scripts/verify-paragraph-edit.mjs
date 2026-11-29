import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

// Create a tightly spaced 3-line paragraph on off-white #F4F4F4 background matching the user's PDF
const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
const bodyFont = await doc.embedFont(readFileSync(resolve('public/fonts/carlito-regular.ttf')), { subset: true });
const pg = doc.addPage([612, 792]);
pg.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: rgb(0.955, 0.955, 0.96) });

const pLines = [
  'The goal is to make the character feel real across different daily-life moments: waking up in a hotel room,',
  'taking a mirror selfie, sitting in a cafe, walking through a city, eating dinner, traveling, or posing in an elevator.',
  'The scene can change, but the character identity should stay consistent.',
];
pLines.forEach((line, idx) => {
  pg.drawText(line, { x: 40, y: 660 - idx * 12, size: 10, font: bodyFont, color: rgb(0.12, 0.12, 0.14) });
});

const fixturePath = resolve('test-fixtures/14-tight-paragraph.pdf');
writeFileSync(fixturePath, await doc.save());

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(e.message));

await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(fixturePath);
await page.getByText('14-tight-paragraph.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(700);

const line1Btn = page.getByRole('button', { name: /Edit text: The goal is to make the character/i });
const line2Btn = page.getByRole('button', { name: /Edit text: taking a mirror selfie/i });
const line3Btn = page.getByRole('button', { name: /Edit text: The scene can change/i });

const allThreePresent =
  (await line1Btn.count()) === 1 &&
  (await line2Btn.count()) === 1 &&
  (await line3Btn.count()) === 1;

await line1Btn.click();
const editor = page.getByLabel('Edit PDF text block');
await editor.waitFor({ timeout: 5000 });
const beforeText = await editor.innerText();
await editor.click();
await page.keyboard.press('End');
await page.keyboard.type(' ');
await page.waitForTimeout(200);

const metricsAfterEdit = await editor.evaluate((el) => {
  const cs = getComputedStyle(el);
  return {
    innerText: el.innerText,
    letterSpacing: cs.letterSpacing,
    backgroundColor: cs.backgroundColor,
    lineHeight: cs.lineHeight,
  };
});

await page.screenshot({ path: resolve(outDir, 'paragraph-edit-check.png') });
await page.getByRole('button', { name: 'Apply' }).click();
await page.getByText('Text updated').waitFor({ timeout: 10000 });
await page.waitForTimeout(400);

const allThreeStillSeparated =
  (await page.getByRole('button', { name: /Edit text: The goal is to make the character/i }).count()) === 1 &&
  (await page.getByRole('button', { name: /Edit text: taking a mirror selfie/i }).count()) === 1 &&
  (await page.getByRole('button', { name: /Edit text: The scene can change/i }).count()) === 1;

const noLine2Leak = !beforeText.includes('mirror selfie');
const letterSpacingPx = metricsAfterEdit.letterSpacing === 'normal' ? 0 : parseFloat(metricsAfterEdit.letterSpacing);
const trackingHealthy = Number.isFinite(letterSpacingPx) && letterSpacingPx >= -0.6;

console.log(
  JSON.stringify(
    {
      allThreePresent,
      noLine2Leak,
      letterSpacingPx,
      trackingHealthy,
      sampledBackgroundColor: metricsAfterEdit.backgroundColor,
      allThreeStillSeparated,
      consoleErrors,
    },
    null,
    2
  )
);

await browser.close();
if (!allThreePresent || !noLine2Leak || !trackingHealthy || !allThreeStillSeparated || consoleErrors.length > 0) {
  process.exitCode = 1;
}
