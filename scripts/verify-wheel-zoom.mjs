import { resolve } from 'node:path';
import { chromium } from 'playwright';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(e.message));

await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/12-subset-playbook.pdf'));
await page.getByText('12-subset-playbook.pdf').waitFor({ timeout: 15000 });
await page.waitForTimeout(500);

const pageCard = page.locator('[data-page-index="0"]').first();
const initialCard = await pageCard.boundingBox();
const initialHeader = await page.locator('header').boundingBox();
const initialVvScale = await page.evaluate(() => window.visualViewport?.scale ?? 1);
const initialZoomLabel = await page.getByTitle(/Fit Width/i).innerText();

// Move cursor onto the active PDF and Ctrl + Wheel Up twice (zoom in)
await page.mouse.move(initialCard.x + initialCard.width / 2, initialCard.y + 200);
await page.keyboard.down('Control');
await page.mouse.wheel(0, -120);
await page.mouse.wheel(0, -120);
await page.keyboard.up('Control');
await page.waitForTimeout(250);

const zoomedInCard = await pageCard.boundingBox();
const zoomedInHeader = await page.locator('header').boundingBox();
const zoomedInVvScale = await page.evaluate(() => window.visualViewport?.scale ?? 1);
const zoomedInLabel = await page.getByTitle(/Fit Width/i).innerText();

// Ctrl + Wheel Down once (zoom out)
await page.keyboard.down('Control');
await page.mouse.wheel(0, 120);
await page.keyboard.up('Control');
await page.waitForTimeout(250);

const zoomedOutCard = await pageCard.boundingBox();
const zoomedOutLabel = await page.getByTitle(/Fit Width/i).innerText();

// Regular mouse wheel without Ctrl should NOT zoom
await page.mouse.wheel(0, 150);
await page.waitForTimeout(150);
const afterPlainWheelLabel = await page.getByTitle(/Fit Width/i).innerText();

const onlyPdfZoomedIn =
  zoomedInCard.width > initialCard.width + 40 &&
  Math.abs(zoomedInHeader.height - initialHeader.height) < 1 &&
  zoomedInVvScale === initialVvScale;
const zoomedOutProperly = zoomedOutCard.width < zoomedInCard.width - 20;
const plainWheelDidNotZoom = afterPlainWheelLabel === zoomedOutLabel;

console.log(
  JSON.stringify(
    {
      initialZoomLabel,
      zoomedInLabel,
      zoomedOutLabel,
      afterPlainWheelLabel,
      initialCardWidth: initialCard.width,
      zoomedInCardWidth: zoomedInCard.width,
      zoomedOutCardWidth: zoomedOutCard.width,
      initialHeaderHeight: initialHeader.height,
      zoomedInHeaderHeight: zoomedInHeader.height,
      onlyPdfZoomedIn,
      zoomedOutProperly,
      plainWheelDidNotZoom,
      consoleErrors,
    },
    null,
    2
  )
);

await browser.close();
if (!onlyPdfZoomedIn || !zoomedOutProperly || !plainWheelDidNotZoom || consoleErrors.length > 0) {
  process.exitCode = 1;
}
