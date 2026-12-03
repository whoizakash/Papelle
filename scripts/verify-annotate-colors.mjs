import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(e.message));

await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/12-subset-playbook.pdf'));
await page.getByText('12-subset-playbook.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(400);

// Switch to Annotate
await page.getByRole('tab', { name: 'Annotate' }).click();
await page.waitForTimeout(250);

// Verify swatch sizes and vertical alignment
const presetGroup = page.getByRole('group', { name: 'Color presets' });
const swatches = await presetGroup.locator('button').all();
const boxes = [];
for (const btn of swatches) {
  boxes.push(await btn.boundingBox());
}
const allUniformSize = boxes.every((b) => Math.abs(b.width - 18) < 1 && Math.abs(b.height - 18) < 1);
const centerYs = boxes.map((b) => b.y + b.height / 2);
const maxYDrift = Math.max(...centerYs) - Math.min(...centerYs);
const swatchesWellSpaced = boxes.slice(1).every((b, idx) => b.x - (boxes[idx].x + boxes[idx].width) >= 6);

// Test sliding Opacity slider with real mouse pointer drag
const slider = page.getByLabel('Opacity');
const sBox = await slider.boundingBox();
const initialOpacity = await slider.inputValue();
await page.mouse.move(sBox.x + sBox.width * 0.4, sBox.y + sBox.height / 2);
await page.mouse.down();
await page.mouse.move(sBox.x + sBox.width * 0.85, sBox.y + sBox.height / 2, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(150);
const slidOpacity = await slider.inputValue();
const readoutVisible = await page.getByText(`${Math.round(Number(slidOpacity) * 100)}%`).isVisible();

// Open color wheel, pick custom hue/color on wheel canvas
await page.getByRole('button', { name: 'Open color wheel' }).click();
const dialog = page.getByRole('dialog', { name: 'Color wheel picker' });
await dialog.waitFor({ timeout: 5000 });
const wheelCanvas = dialog.locator('canvas');
const wBox = await wheelCanvas.boundingBox();
await page.mouse.click(wBox.x + wBox.width * 0.78, wBox.y + wBox.height * 0.72);
await page.waitForTimeout(150);
const chosenHex = await dialog.getByLabel('Hex color').inputValue();
await page.screenshot({ path: resolve(outDir, 'annotate-color-wheel-light.png') });

// Toggle Dark mode and screenshot bar + wheel
await page.getByRole('button', { name: /Switch to dark mode/i }).click();
await page.waitForTimeout(200);
await page.screenshot({ path: resolve(outDir, 'annotate-color-wheel-dark.png') });

// Close wheel and verify highlight with chosen custom color & slid opacity commits cleanly
await page.keyboard.press('Escape');

// Test right-click Underline -> Squiggly menu
const separateSquigglyBtnCount = await page.getByRole('button', { name: 'Squiggly' }).count();
const underlineBtn = page.getByRole('button', { name: /Underline \(Right-click for options\)/i });
await underlineBtn.click({ button: 'right' });
const underlineMenu = page.getByRole('menu', { name: 'Underline style options' });
await underlineMenu.waitFor({ timeout: 5000 });
await page.screenshot({ path: resolve(outDir, 'underline-context-menu.png') });
await underlineMenu.getByRole('menuitemradio', { name: 'Squiggly' }).click();
await page.waitForTimeout(150);
const squigglyBtnActive = await page.getByRole('button', { name: /Squiggly Underline \(Right-click for options\)/i }).getAttribute('aria-pressed');

// Switch back to Highlight and draw highlight
await page.getByRole('button', { name: 'Highlight', exact: true }).click();
const pgBox = await page.locator('[data-page-index="0"]').first().boundingBox();
await page.mouse.move(pgBox.x + 120, pgBox.y + 200);
await page.mouse.down();
await page.mouse.move(pgBox.x + 280, pgBox.y + 225);
await page.mouse.up();
await page.waitForTimeout(450);

console.log(
  JSON.stringify(
    {
      swatchCount: boxes.length,
      allUniformSize,
      maxYDrift: Math.round(maxYDrift * 100) / 100,
      swatchesWellSpaced,
      initialOpacity,
      slidOpacity,
      readoutVisible,
      chosenHex,
      separateSquigglyBtnCount,
      squigglyBtnActive,
      consoleErrors,
    },
    null,
    2
  )
);

await browser.close();
if (
  !allUniformSize ||
  maxYDrift > 1.5 ||
  !swatchesWellSpaced ||
  Number(slidOpacity) <= Number(initialOpacity) ||
  !readoutVisible ||
  !/^#[0-9A-F]{6}$/.test(chosenHex) ||
  separateSquigglyBtnCount !== 0 ||
  squigglyBtnActive !== 'true' ||
  consoleErrors.length > 0
) {
  process.exitCode = 1;
}
