import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import * as mupdf from 'mupdf';

const outDir = resolve('screenshots');
mkdirSync(outDir, { recursive: true });

// Build a subsetted multi-paragraph PDF similar to user's screenshot
const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
const bodyFont = await doc.embedFont(readFileSync(resolve('public/fonts/carlito-regular.ttf')), { subset: true });
const headFont = await doc.embedFont(readFileSync(resolve('public/fonts/carlito-bold.ttf')), { subset: true });
const page = doc.addPage([612, 792]);

page.drawText('VISUAL AI STUDIO', { x: 42, y: 748, size: 8.5, font: bodyFont, color: rgb(0.25, 0.25, 0.27) });
page.drawLine({ start: { x: 42, y: 738 }, end: { x: 570, y: 738 }, thickness: 0.75, color: rgb(0.15, 0.15, 0.15) });
page.drawText('HOW TO USE THESE CLAUDE SKILLS', { x: 42, y: 706, size: 17, font: headFont, color: rgb(0.1, 0.1, 0.12) });

const lines1 = [
  'This collection includes 25 carefully selected Claude Skills designed to streamline your daily',
  'workflow across design, content creation, business, productivity, research, documentation,',
  'communication, and automation.',
];
lines1.forEach((l, i) => page.drawText(l, { x: 42, y: 672 - i * 16, size: 10.5, font: bodyFont, color: rgb(0.14, 0.14, 0.16) }));

const lines2 = [
  'A Claude Skill is a reusable workflow that teaches Claude how to perform a specific task',
  'consistently.',
];
lines2.forEach((l, i) => page.drawText(l, { x: 42, y: 620 - i * 16, size: 10.5, font: bodyFont, color: rgb(0.14, 0.14, 0.16) }));

const fixturePath = resolve('test-fixtures/12-subset-playbook.pdf');
writeFileSync(fixturePath, await doc.save());

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
const pg = await ctx.newPage();

const consoleErrors = [];
pg.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
pg.on('pageerror', (e) => consoleErrors.push(e.message));

await pg.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
await pg.locator('input[type="file"]').setInputFiles(fixturePath);
await pg.getByText('12-subset-playbook.pdf').waitFor({ timeout: 15000 });
await pg.waitForTimeout(700);

// Hover line 1 and verify tight single-line box (height < 35px, NOT a 140px giant multi-paragraph box)
const line1 = pg.getByRole('button', { name: /Edit text: This collection includes 25/i });
const lineBox = await line1.boundingBox();
await line1.hover();
await pg.waitForTimeout(150);
await pg.screenshot({ path: resolve(outDir, 'seamless-hover-line.png') });

// Click to edit line 1 ("25" -> "42")
await line1.click();
await pg.getByRole('region', { name: 'Text Inspector' }).waitFor({ timeout: 8000 });
const editor = pg.getByLabel('Edit PDF text block');
await editor.click();
await pg.keyboard.press('Control+a');
await pg.keyboard.type('This collection includes 42 carefully selected Claude Skills designed to streamline your daily');
await pg.waitForTimeout(200);
await pg.screenshot({ path: resolve(outDir, 'seamless-editing-line.png') });

// Auto-commit by clicking blank page space below the edited line (no Apply needed)
await pg.mouse.click(lineBox.x + 20, lineBox.y + 220);
await pg.getByText('Text updated').waitFor({ timeout: 15000 });
await pg.waitForTimeout(500);
await pg.screenshot({ path: resolve(outDir, 'seamless-after-commit.png') });

// Export and verify subsetted original font was preserved & old "25" removed
await pg.getByRole('button', { name: /Export/i }).click();
const [download] = await Promise.all([
  pg.waitForEvent('download'),
  pg.getByRole('button', { name: 'Download' }).click(),
]);
const exportedBytes = readFileSync(await download.path());
const mdoc = new mupdf.PDFDocument(exportedBytes);
const mp0 = mdoc.loadPage(0);
const old25 = mp0.search('25');
const new42 = mp0.search('42');
const st = mp0.toStructuredText('');
const fontNames = new Set();
st.walk({ onChar(_c, _o, f) { fontNames.add(f.getName()); } });

console.log(JSON.stringify({
  hoverLineHeightPx: Math.round(lineBox.height),
  old25Hits: old25.length,
  new42Hits: new42.length,
  fontsInExportedPdf: [...fontNames],
  consoleErrors,
}, null, 2));

await browser.close();
if (lineBox.height > 40 || old25.length !== 0 || new42.length === 0 || consoleErrors.length > 0) {
  process.exit(1);
}
