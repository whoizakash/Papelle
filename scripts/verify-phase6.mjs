import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

// 1. Generate a 200-page test PDF
const bigDoc = await PDFDocument.create();
const font = await bigDoc.embedFont(StandardFonts.Helvetica);
for (let i = 0; i < 200; i++) {
  const p = bigDoc.addPage([612, 792]);
  p.drawText(`Papelle Performance Benchmark — Page ${i + 1} of 200`, { x: 64, y: 720, size: 16, font });
  p.drawText('Virtualized rendering keeps memory bounded while scrolling large documents.', { x: 64, y: 690, size: 11, font });
}
const bigPath = resolve('test-fixtures/11-200pages.pdf');
writeFileSync(bigPath, await bigDoc.save());

const browser = await chromium.launch();

// 2. Responsive Mobile (390x844) & Tablet (820x1180)
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
  await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
  await page.getByText('01-word-style.pdf').waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);

  const mobileCheck = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Mobile Tool Bar"]');
    const btns = Array.from(nav?.querySelectorAll('button') ?? []);
    const minTarget = Math.min(...btns.map((b) => b.getBoundingClientRect().height));
    const overflowX = document.documentElement.scrollWidth > window.innerWidth;
    return { hasMobileNav: Boolean(nav), minTarget, overflowX };
  });
  await page.screenshot({ path: resolve(outDir, 'phase6-mobile.png') });
  console.log('Mobile check:', mobileCheck);
  if (!mobileCheck.hasMobileNav || mobileCheck.minTarget < 44 || mobileCheck.overflowX) {
    throw new Error(`Mobile check failed: ${JSON.stringify(mobileCheck)}`);
  }
  await page.close();
}

{
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
  await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
  await page.getByText('01-word-style.pdf').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Toggle page thumbnails' }).click();
  await page.getByText('Pages (2)').waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(outDir, 'phase6-tablet.png') });
  await page.close();
}

// 3. 200-page virtualization & scroll timing test
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  const t0 = Date.now();
  await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
  await page.locator('input[type="file"]').setInputFiles(bigPath);
  await page.getByText('Pages (200)').waitFor({ timeout: 25000 });
  await page.waitForTimeout(500);
  const openMs = Date.now() - t0;

  const mountedCanvases = await page.evaluate(() => document.querySelectorAll('canvas').length);
  await page.screenshot({ path: resolve(outDir, 'phase6-200pages.png') });
  console.log('200-page check:', { openMs, mountedCanvases });
  if (mountedCanvases > 25) {
    throw new Error(`Expected virtualized rendering (<25 canvases), got ${mountedCanvases}`);
  }
  await page.close();
}

// 4. Production Preview Offline PWA & Zero-Network Verification
const preview = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], {
  stdio: 'pipe',
  shell: true,
});

await new Promise((res) => setTimeout(res, 2200));

try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const page = await ctx.newPage();
  const externalReqs = [];
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('http://localhost:4173') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      externalReqs.push(u);
    }
  });

  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' });
  // Wait for Service Worker registration & precache
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) {
      await navigator.serviceWorker.ready;
    }
  });
  await page.waitForTimeout(800);

  // Switch context offline and reload from SW cache!
  await ctx.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Drop a PDF to begin').waitFor({ timeout: 10000 });
  await page.locator('input[type="file"]').setInputFiles(resolve('test-fixtures/01-word-style.pdf'));
  await page.getByText('Pages (2)').waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(outDir, 'phase6-offline-pwa.png') });
  console.log('Offline PWA check:', { ok: true, externalReqs });
  if (externalReqs.length > 0) {
    throw new Error(`External requests detected: ${externalReqs.join(', ')}`);
  }
} finally {
  preview.kill();
  await browser.close();
}
