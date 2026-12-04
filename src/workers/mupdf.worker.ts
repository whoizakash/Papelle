/// <reference lib="webworker" />
import type * as MuPdfNS from 'mupdf';
import { clampPageDimensionPt, clampRenderScale, sanitizeLinkUri } from '../engine/fileValidation';
import { repairSubsetTtfWithToUnicode } from '../engine/ttfPatcher';

let mupdfMod: typeof MuPdfNS | null = null;

async function getMuPdf(): Promise<typeof MuPdfNS> {
  if (!mupdfMod) {
    globalThis.$libmupdf_wasm_Module = {
      locateFile: (file: string) => (file.endsWith('.wasm') ? '/wasm/mupdf-wasm.wasm' : file),
    };
    mupdfMod = await import('mupdf');
  }
  return mupdfMod;
}

export type MuPdfRequest =
  | { id: number; type: 'inspect'; bytes: Uint8Array; password?: string }
  | { id: number; type: 'metadata'; bytes: Uint8Array }
  | { id: number; type: 'rearrange'; bytes: Uint8Array; pageOrder: number[] }
  | { id: number; type: 'rotatePages'; bytes: Uint8Array; pageIndices: number[]; deltaDeg: number }
  | { id: number; type: 'insertBlankPage'; bytes: Uint8Array; afterIndex: number; width: number; height: number }
  | { id: number; type: 'merge'; docs: Uint8Array[]; insertAt?: number }
  | { id: number; type: 'extract'; bytes: Uint8Array; pageIndices: number[] }
  | { id: number; type: 'cropPage'; bytes: Uint8Array; pageIndex: number; rect: [number, number, number, number] }
  | { id: number; type: 'resizePages'; bytes: Uint8Array; pageIndices: number[]; width: number; height: number }
  | { id: number; type: 'redactRects'; bytes: Uint8Array; pageIndex: number; rects: [number, number, number, number][]; blackBoxes: boolean }
  | { id: number; type: 'compress'; bytes: Uint8Array; preset: 'low' | 'medium' | 'high' }
  | { id: number; type: 'encrypt'; bytes: Uint8Array; userPassword: string; ownerPassword: string }
  | { id: number; type: 'decrypt'; bytes: Uint8Array; password: string }
  | { id: number; type: 'setMetadata'; bytes: Uint8Array; metadata: Record<string, string> }
  | { id: number; type: 'stripMetadata'; bytes: Uint8Array }
  | { id: number; type: 'flatten'; bytes: Uint8Array; bakeAnnots: boolean; bakeWidgets: boolean }
  | { id: number; type: 'getWidgets'; bytes: Uint8Array }
  | { id: number; type: 'setWidgetValues'; bytes: Uint8Array; values: Array<{ pageIndex: number; name: string; value: string; fieldType: string }> }
  | { id: number; type: 'getEmbeddedFontNames'; bytes: Uint8Array; pageIndex: number }
  | { id: number; type: 'getPageFontHints'; bytes: Uint8Array; pageIndex: number }
  | { id: number; type: 'extractPageFonts'; bytes: Uint8Array; pageIndex: number }
  | { id: number; type: 'getPageImageRects'; bytes: Uint8Array; pageIndex: number }
  | { id: number; type: 'redactImageRect'; bytes: Uint8Array; pageIndex: number; rect: [number, number, number, number] }
  | { id: number; type: 'renderDiff'; bytesA: Uint8Array; bytesB: Uint8Array; pageIndex: number; scale: number }
  | {
      id: number;
      type: 'createAnnotation';
      bytes: Uint8Array;
      pageIndex: number;
      annotType: 'Highlight' | 'Underline' | 'StrikeOut' | 'Squiggly' | 'Text' | 'Ink' | 'Square' | 'Circle' | 'Line' | 'Link';
      rect: [number, number, number, number];
      color: [number, number, number];
      fillColor?: [number, number, number];
      opacity?: number;
      borderWidth?: number;
      contents?: string;
      strokes?: [number, number][][];
      linePoints?: [[number, number], [number, number]];
      arrowEnd?: boolean;
      uri?: string;
    }
  | {
      id: number;
      type: 'eraseMarkups';
      bytes: Uint8Array;
      pageIndex: number;
      points: [number, number][];
      radius: number;
      types: string[];
    }
  | { id: number; type: 'getPageLinks'; bytes: Uint8Array; pageIndex: number }
  | { id: number; type: 'updatePageLink'; bytes: Uint8Array; pageIndex: number; linkIndex: number; rect: [number, number, number, number]; uri: string }
  | { id: number; type: 'deletePageLink'; bytes: Uint8Array; pageIndex: number; linkIndex: number };

function openPdf(mupdf: typeof MuPdfNS, bytes: Uint8Array, password?: string) {
  const doc = new mupdf.PDFDocument(bytes);
  if (doc.needsPassword()) {
    if (!password || !doc.authenticatePassword(password)) {
      throw new Error('PASSWORD_REQUIRED');
    }
  }
  return doc;
}

function pdfBufferToUint8(buf: MuPdfNS.Buffer): Uint8Array {
  const view = buf.asUint8Array();
  const copy = new Uint8Array(view.length);
  copy.set(view);
  return copy;
}

self.onmessage = async (event: MessageEvent<MuPdfRequest>) => {
  const req = event.data;
  try {
    const mupdf = await getMuPdf();

    switch (req.type) {
      case 'inspect': {
        const doc = new mupdf.PDFDocument(req.bytes);
        const needsPassword = doc.needsPassword();
        if (needsPassword) {
          if (!req.password) {
            self.postMessage({ id: req.id, ok: true, data: { needsPassword: true } });
            return;
          }
          const authed = doc.authenticatePassword(req.password);
          if (!authed) {
            self.postMessage({ id: req.id, ok: true, data: { needsPassword: true, wrongPassword: true } });
            return;
          }
        }
        const pageCount = doc.countPages();
        const metadata = {
          title: doc.getMetaData('info:Title') ?? '',
          author: doc.getMetaData('info:Author') ?? '',
          subject: doc.getMetaData('info:Subject') ?? '',
          keywords: doc.getMetaData('info:Keywords') ?? '',
          creator: doc.getMetaData('info:Creator') ?? '',
          producer: doc.getMetaData('info:Producer') ?? '',
        };
        const outBytes = req.password ? pdfBufferToUint8(doc.saveToBuffer('decrypt')) : undefined;
        self.postMessage({
          id: req.id,
          ok: true,
          data: { needsPassword: false, pageCount, metadata, decryptedBytes: outBytes },
        });
        break;
      }

      case 'metadata': {
        const doc = openPdf(mupdf, req.bytes);
        const metadata = {
          title: doc.getMetaData('info:Title') ?? '',
          author: doc.getMetaData('info:Author') ?? '',
          subject: doc.getMetaData('info:Subject') ?? '',
          keywords: doc.getMetaData('info:Keywords') ?? '',
          creator: doc.getMetaData('info:Creator') ?? '',
          producer: doc.getMetaData('info:Producer') ?? '',
        };
        self.postMessage({ id: req.id, ok: true, data: metadata });
        break;
      }

      case 'rearrange': {
        const doc = openPdf(mupdf, req.bytes);
        doc.rearrangePages(req.pageOrder);
        const out = pdfBufferToUint8(doc.saveToBuffer('garbage=compact'));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'rotatePages': {
        const doc = openPdf(mupdf, req.bytes);
        for (const idx of req.pageIndices) {
          const pageObj = doc.findPage(idx);
          const cur = pageObj.get('Rotate').asNumber() || 0;
          const next = (((cur + req.deltaDeg) % 360) + 360) % 360;
          pageObj.put('Rotate', doc.newInteger(next));
        }
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'insertBlankPage': {
        const doc = openPdf(mupdf, req.bytes);
        const w = clampPageDimensionPt(req.width, 612);
        const h = clampPageDimensionPt(req.height, 792);
        const pageObj = doc.addPage([0, 0, w, h], 0, {}, '');
        doc.insertPage(req.afterIndex + 1, pageObj);
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'merge': {
        if (req.docs.length === 0) throw new Error('No documents to merge');
        const base = openPdf(mupdf, req.docs[0]);
        const insertCursorStart = req.insertAt ?? base.countPages();
        let cursor = insertCursorStart;
        for (let i = 1; i < req.docs.length; i++) {
          const src = openPdf(mupdf, req.docs[i]);
          const count = src.countPages();
          for (let p = 0; p < count; p++) {
            base.graftPage(cursor, src, p);
            cursor++;
          }
        }
        const out = pdfBufferToUint8(base.saveToBuffer('garbage=compact'));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'extract': {
        const src = openPdf(mupdf, req.bytes);
        const dst = new mupdf.PDFDocument();
        for (const p of req.pageIndices) {
          dst.graftPage(-1, src, p);
        }
        const out = pdfBufferToUint8(dst.saveToBuffer('garbage=compact'));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'cropPage': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        page.setPageBox('CropBox', req.rect);
        page.setPageBox('MediaBox', req.rect);
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'resizePages': {
        const doc = openPdf(mupdf, req.bytes);
        const targetW = clampPageDimensionPt(req.width, 612);
        const targetH = clampPageDimensionPt(req.height, 792);
        for (const idx of req.pageIndices) {
          const page = doc.loadPage(idx);
          const bounds = page.getBounds();
          const curW = bounds[2] - bounds[0];
          const curH = bounds[3] - bounds[1];
          if (curW > 0 && curH > 0) {
            page.setPageBox('MediaBox', [0, 0, targetW, targetH]);
            page.setPageBox('CropBox', [0, 0, targetW, targetH]);
          }
        }
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'redactRects': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        for (const r of req.rects) {
          const annot = page.createAnnotation('Redact');
          annot.setRect(r);
          annot.update();
        }
        page.applyRedactions(
          req.blackBoxes,
          req.blackBoxes ? mupdf.PDFPage.REDACT_IMAGE_PIXELS : mupdf.PDFPage.REDACT_IMAGE_NONE,
          req.blackBoxes
            ? mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED
            : mupdf.PDFPage.REDACT_LINE_ART_NONE,
          mupdf.PDFPage.REDACT_TEXT_REMOVE
        );
        page.update();
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'compress': {
        const doc = openPdf(mupdf, req.bytes);
        doc.subsetFonts();
        const opts =
          req.preset === 'high'
            ? 'compress,compress-images,compress-fonts,garbage=deduplicate,clean'
            : req.preset === 'medium'
              ? 'compress,compress-images,compress-fonts,garbage=compact'
              : 'compress,garbage=compact';
        const out = pdfBufferToUint8(doc.saveToBuffer(opts));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'encrypt': {
        if (/[\u0000]/.test(req.userPassword) || /[\u0000]/.test(req.ownerPassword)) {
          throw new Error('Password cannot contain null characters.');
        }
        const doc = openPdf(mupdf, req.bytes);
        const ownerPw = req.ownerPassword || req.userPassword;
        const opts = {
          encrypt: 'aes-256',
          'user-password': req.userPassword,
          'owner-password': ownerPw,
        } as unknown as string;
        const out = pdfBufferToUint8(doc.saveToBuffer(opts));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'decrypt': {
        const doc = openPdf(mupdf, req.bytes, req.password);
        const out = pdfBufferToUint8(doc.saveToBuffer('decrypt'));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'setMetadata': {
        const doc = openPdf(mupdf, req.bytes);
        const mapping: Record<string, string> = {
          title: 'info:Title',
          author: 'info:Author',
          subject: 'info:Subject',
          keywords: 'info:Keywords',
          creator: 'info:Creator',
        };
        for (const [k, v] of Object.entries(req.metadata)) {
          if (mapping[k]) doc.setMetaData(mapping[k], v);
        }
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'stripMetadata': {
        const doc = openPdf(mupdf, req.bytes);
        const trailer = doc.getTrailer();
        const info = trailer.get('Info')?.resolve?.();
        if (info && !info.isNull() && info.isDictionary()) {
          const keys: string[] = [];
          info.forEach((_, k) => keys.push(String(k)));
          for (const k of keys) {
            info.delete(k);
          }
        }
        if (trailer.get('Info') && !trailer.get('Info').isNull()) {
          trailer.delete('Info');
        }
        const catalog = trailer.get('Root').resolve();
        for (const catalogKey of ['Metadata', 'PieceInfo', 'Info']) {
          if (catalog.get(catalogKey) && !catalog.get(catalogKey).isNull()) {
            catalog.delete(catalogKey);
          }
        }
        const out = pdfBufferToUint8(doc.saveToBuffer('garbage=deduplicate'));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'flatten': {
        const doc = openPdf(mupdf, req.bytes);
        doc.bake(req.bakeAnnots, req.bakeWidgets);
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'getWidgets': {
        const doc = openPdf(mupdf, req.bytes);
        const count = doc.countPages();
        const result: Array<{
          id: string;
          pageIndex: number;
          name: string;
          label: string;
          fieldType: string;
          rect: [number, number, number, number];
          value: string;
          options?: string[];
          readOnly: boolean;
          multiline: boolean;
        }> = [];
        for (let p = 0; p < count; p++) {
          const page = doc.loadPage(p);
          const bounds = page.getBounds();
          const widgets = page.getWidgets();
          widgets.forEach((w, idx) => {
            const r = w.getRect();
            const fieldType = w.isCheckbox()
              ? 'checkbox'
              : w.isRadioButton()
                ? 'radio'
                : w.isChoice()
                  ? 'choice'
                  : w.isText()
                    ? 'text'
                    : w.isPushButton()
                      ? 'button'
                      : 'unknown';
            result.push({
              id: `w-${p}-${idx}`,
              pageIndex: p,
              name: w.getName() || `field_${p}_${idx}`,
              label: w.getLabel() || w.getName() || `Field ${idx + 1}`,
              fieldType,
              rect: [r[0] - bounds[0], r[1] - bounds[1], r[2] - r[0], r[3] - r[1]],
              value: w.getValue() ?? '',
              options: w.isChoice() ? w.getOptions(false) : undefined,
              readOnly: w.isReadOnly(),
              multiline: w.isMultiline(),
            });
          });
        }
        self.postMessage({ id: req.id, ok: true, data: result });
        break;
      }

      case 'setWidgetValues': {
        const doc = openPdf(mupdf, req.bytes);
        const byPage = new Map<number, typeof req.values>();
        for (const item of req.values) {
          const list = byPage.get(item.pageIndex) ?? [];
          list.push(item);
          byPage.set(item.pageIndex, list);
        }
        for (const [pageIdx, items] of byPage.entries()) {
          const page = doc.loadPage(pageIdx);
          const widgets = page.getWidgets();
          for (const item of items) {
            const w = widgets.find((wg) => wg.getName() === item.name);
            if (!w) continue;
            if (item.fieldType === 'checkbox' || item.fieldType === 'radio') {
              const cur = w.getValue();
              const wantChecked = item.value !== '' && item.value !== 'Off' && item.value !== 'false';
              const isChecked = cur !== '' && cur !== 'Off';
              if (wantChecked !== isChecked) w.toggle();
            } else if (item.fieldType === 'choice') {
              w.setChoiceValue(item.value);
            } else if (item.fieldType === 'text') {
              w.setTextValue(item.value);
            }
            w.update();
          }
          page.update();
        }
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'getEmbeddedFontNames': {
        const doc = openPdf(mupdf, req.bytes);
        const pageObj = doc.findPage(req.pageIndex);
        const resources = pageObj.get('Resources');
        const fontDict = resources?.get('Font');
        const names: string[] = [];
        if (fontDict && fontDict.isDictionary()) {
          fontDict.forEach((val, key) => {
            const resolved = val.resolve();
            const baseFont = resolved.get('BaseFont')?.asName?.() || String(key);
            names.push(baseFont);
          });
        }
        self.postMessage({ id: req.id, ok: true, data: names });
        break;
      }

      case 'getPageFontHints': {
        const doc = openPdf(mupdf, req.bytes);
        const pageObj = doc.findPage(req.pageIndex);
        const descriptorFlags = new Map<string, number>();
        const fontsDict = pageObj.get('Resources', 'Font');
        if (fontsDict && !fontsDict.isNull() && fontsDict.isDictionary()) {
          fontsDict.forEach((val) => {
            const base = val.get('BaseFont')?.asName?.() || '';
            let desc = val.get('FontDescriptor');
            if (desc.isNull()) {
              const df = val.get('DescendantFonts');
              if (!df.isNull() && df.length > 0) desc = df.get(0).get('FontDescriptor');
            }
            if (!desc.isNull()) {
              const flags = desc.get('Flags')?.asNumber?.() ?? 0;
              if (base) descriptorFlags.set(base.replace(/^[A-Z]{6}\+/, ''), flags);
            }
          });
        }

        const page = doc.loadPage(req.pageIndex);
        const pageBounds = page.getBounds();
        const pageHeightPt = pageBounds[3] - pageBounds[1];
        const stext = page.toStructuredText('');

        type HintRun = {
          x: number;
          y: number;
          w: number;
          h: number;
          fontName: string;
          bold: boolean;
          italic: boolean;
          isSerif: boolean;
          isMono: boolean;
          color: string;
          fontSize: number;
          baselineY: number;
          letterSpacing: number;
          _spacingSum: number;
          _spacingCount: number;
          _prevOriginX: number;
          _prevAdvPx: number;
        };

        const hints: HintRun[] = [];
        let cur: HintRun | null = null;
        const flushCur = () => {
          if (cur) {
            cur.letterSpacing =
              cur._spacingCount > 0
                ? Math.round((cur._spacingSum / cur._spacingCount) * 100) / 100
                : 0;
            // Filter out tiny rounding noise (< 0.15pt)
            if (Math.abs(cur.letterSpacing) < 0.15) cur.letterSpacing = 0;
            hints.push(cur);
            cur = null;
          }
        };

        const colorToHex = (c: number[]) => {
          if (c.length === 1) {
            const g = Math.max(0, Math.min(255, Math.round(c[0] * 255))).toString(16).padStart(2, '0');
            return `#${g}${g}${g}`;
          }
          if (c.length >= 3) {
            const toH = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
            return `#${toH(c[0])}${toH(c[1])}${toH(c[2])}`;
          }
          return '#000000';
        };

        stext.walk({
          beginLine() {
            flushCur();
          },
          endLine() {
            flushCur();
          },
          onChar(ch, origin, font, size, quad, color) {
            const rawName = font.getName() || '';
            const cleanName = rawName.replace(/-\d+$/, '').replace(/^[A-Z]{6}\+/, '');
            const bold = font.isBold() || /bold|black|heavy|demi|semibold|cmbx/i.test(cleanName);
            const italic = font.isItalic() || /italic|oblique|slant|cmti|cmsl/i.test(cleanName);
            const isMono = font.isMono() || /mono|courier|consolas|menlo|monaco|cmtt/i.test(cleanName);
            const flags = descriptorFlags.get(cleanName) ?? 0;
            const explicitSerifBit = (flags & 2) !== 0;
            const knownSerifName = /serif|times|georgia|cambria|caladea|garamond|palatino|baskerville|century|didot|bodoni|lora|playfair|merriweather|cmr|cmbx|cmti/i.test(cleanName);
            const knownSansName = /sans|arial|helv|carlito|calibri|aptos|inter|roboto|lato|segoe|verdana|tahoma|trebuchet|sfpro|futura|avenir|poppins|montserrat|nunito|work|dm\s?sans/i.test(cleanName);
            const isSerif = !isMono && !knownSansName && (explicitSerifBit || knownSerifName);
            const hex = colorToHex(color);

            const x0 = Math.min(quad[0], quad[2], quad[4], quad[6]);
            const y0 = Math.min(quad[1], quad[3], quad[5], quad[7]);
            const x1 = Math.max(quad[0], quad[2], quad[4], quad[6]);
            const y1 = Math.max(quad[1], quad[3], quad[5], quad[7]);
            const gid = font.encodeCharacter(ch);
            const adv = gid ? font.advanceGlyph(gid, 0) * size : (x1 - x0);
            const baselineY = pageHeightPt - origin[1];

            if (
              cur &&
              cur.fontName === cleanName &&
              cur.bold === bold &&
              cur.italic === italic &&
              cur.color === hex &&
              Math.abs(cur.fontSize - size) < 0.8 &&
              Math.abs(cur.baselineY - baselineY) <= Math.max(1.2, size * 0.22) &&
              x0 >= cur.x + cur.w - size * 0.45 &&
              x0 - (cur.x + cur.w) < size * 1.5
            ) {
              const delta = origin[0] - (cur._prevOriginX + cur._prevAdvPx);
              if (ch !== ' ' && Math.abs(delta) < size * 0.45 && gid > 0) {
                cur._spacingSum += delta;
                cur._spacingCount += 1;
              }
              cur._prevOriginX = origin[0];
              cur._prevAdvPx = adv;
              const nx = Math.min(cur.x, x0);
              const ny = Math.min(cur.y, y0);
              cur.w = Math.max(cur.x + cur.w, x1) - nx;
              cur.h = Math.max(cur.y + cur.h, y1) - ny;
              cur.x = nx;
              cur.y = ny;
            } else {
              flushCur();
              cur = {
                x: x0,
                y: y0,
                w: Math.max(1, x1 - x0),
                h: Math.max(1, y1 - y0),
                fontName: cleanName,
                bold,
                italic,
                isSerif,
                isMono,
                color: hex,
                fontSize: size,
                baselineY,
                letterSpacing: 0,
                _spacingSum: 0,
                _spacingCount: 0,
                _prevOriginX: origin[0],
                _prevAdvPx: adv,
              };
            }
          },
        });
        flushCur();
        self.postMessage({
          id: req.id,
          ok: true,
          data: hints.map(({ _spacingSum, _spacingCount, _prevOriginX, _prevAdvPx, ...rest }) => rest),
        });
        break;
      }

      case 'extractPageFonts': {
        const doc = openPdf(mupdf, req.bytes);
        const pageObj = doc.findPage(req.pageIndex);
        const out: Array<{ baseFont: string; cleanName: string; bytes: Uint8Array }> = [];
        const seen = new Set<string>();
        const visitedRes = new Set<unknown>();

        const walkResources = (res: ReturnType<typeof pageObj.get>) => {
          if (!res || res.isNull() || !res.isDictionary() || visitedRes.has(res)) return;
          visitedRes.add(res);

          const fontsDict = res.get('Font');
          if (fontsDict && !fontsDict.isNull() && fontsDict.isDictionary()) {
            fontsDict.forEach((val) => {
              const base = val.get('BaseFont')?.asName?.() || '';
              const clean = base.replace(/^[A-Z]{6}\+/, '');
              if (!clean || seen.has(clean)) return;

              const tuObj = val.get('ToUnicode');
              let toUnicode = '';
              if (!tuObj.isNull() && tuObj.isStream()) {
                const rawTu = tuObj.readStream().asUint8Array();
                if (rawTu.byteLength <= 512 * 1024) {
                  toUnicode = new TextDecoder('latin1').decode(rawTu);
                }
              }

              let desc = val.get('FontDescriptor');
              let cidToGidBytes: Uint8Array | undefined;
              if (desc.isNull()) {
                const df = val.get('DescendantFonts');
                if (!df.isNull() && df.length > 0) {
                  const d0 = df.get(0);
                  desc = d0.get('FontDescriptor');
                  const ctg = d0.get('CIDToGIDMap');
                  if (!ctg.isNull() && ctg.isStream()) {
                    cidToGidBytes = new Uint8Array(ctg.readStream().asUint8Array());
                  }
                }
              }
              if (!desc.isNull()) {
                const ff2 = desc.get('FontFile2');
                if (!ff2.isNull() && ff2.isStream()) {
                  const raw = ff2.readStream().asUint8Array();
                  const copy = new Uint8Array(raw.length);
                  copy.set(raw);
                  const repaired = repairSubsetTtfWithToUnicode(copy, toUnicode, clean, cidToGidBytes);
                  seen.add(clean);
                  out.push({ baseFont: base, cleanName: clean, bytes: repaired });
                  return;
                }
                const ff3 = desc.get('FontFile3');
                if (!ff3.isNull() && ff3.isStream()) {
                  const subtype = ff3.get('Subtype')?.asName?.() || '';
                  if (subtype === 'OpenType') {
                    const raw = ff3.readStream().asUint8Array();
                    const copy = new Uint8Array(raw.length);
                    copy.set(raw);
                    seen.add(clean);
                    out.push({ baseFont: base, cleanName: clean, bytes: copy });
                  }
                }
              }
            });
          }

          // Recurse into Form XObjects so fonts defined inside XObject streams are also extracted
          const xobjDict = res.get('XObject');
          if (xobjDict && !xobjDict.isNull() && xobjDict.isDictionary()) {
            xobjDict.forEach((xobj) => {
              const subtype = xobj?.get?.('Subtype')?.asName?.();
              if (subtype === 'Form') {
                walkResources(xobj.get('Resources'));
              }
            });
          }
        };

        walkResources(pageObj.get('Resources'));
        self.postMessage(
          { id: req.id, ok: true, data: out },
          out.map((o) => o.bytes.buffer)
        );
        break;
      }

      case 'getPageImageRects': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        const bounds = page.getBounds();
        const stext = page.toStructuredText('preserve-images');
        const rects: Array<[number, number, number, number]> = [];
        stext.walk({
          onImageBlock(bbox) {
            rects.push([
              bbox[0] - bounds[0],
              bbox[1] - bounds[1],
              bbox[2] - bounds[0],
              bbox[3] - bounds[1],
            ]);
          },
        });
        self.postMessage({ id: req.id, ok: true, data: rects });
        break;
      }

      case 'redactImageRect': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        const annot = page.createAnnotation('Redact');
        annot.setRect(req.rect);
        annot.update();
        page.applyRedactions(
          false,
          mupdf.PDFPage.REDACT_IMAGE_REMOVE,
          mupdf.PDFPage.REDACT_LINE_ART_NONE,
          mupdf.PDFPage.REDACT_TEXT_NONE
        );
        page.update();
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'renderDiff': {
        const docA = openPdf(mupdf, req.bytesA);
        const docB = openPdf(mupdf, req.bytesB);
        const pageA = docA.loadPage(Math.min(req.pageIndex, docA.countPages() - 1));
        const pageB = docB.loadPage(Math.min(req.pageIndex, docB.countPages() - 1));
        const bA = pageA.getBounds();
        const bB = pageB.getBounds();
        const maxW = Math.max(1, bA[2] - bA[0], bB[2] - bB[0]);
        const maxH = Math.max(1, bA[3] - bA[1], bB[3] - bB[1]);
        const safeScale = clampRenderScale(maxW, maxH, req.scale);
        const mat = mupdf.Matrix.scale(safeScale, safeScale);
        const pixA = pageA.toPixmap(mat, mupdf.ColorSpace.DeviceRGB, false, true);
        const pixB = pageB.toPixmap(mat, mupdf.ColorSpace.DeviceRGB, false, true);
        const w = Math.max(pixA.getWidth(), pixB.getWidth());
        const h = Math.max(pixA.getHeight(), pixB.getHeight());
        const pA = pixA.getPixels();
        const pB = pixB.getPixels();
        const diff = new Uint8ClampedArray(w * h * 4);
        let diffPixels = 0;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idxOut = (y * w + x) * 4;
            const inA = x < pixA.getWidth() && y < pixA.getHeight();
            const inB = x < pixB.getWidth() && y < pixB.getHeight();
            const idxA = (y * pixA.getWidth() + x) * 3;
            const idxB = (y * pixB.getWidth() + x) * 3;
            const rA = inA ? pA[idxA] : 255;
            const gA = inA ? pA[idxA + 1] : 255;
            const bA = inA ? pA[idxA + 2] : 255;
            const rB = inB ? pB[idxB] : 255;
            const gB = inB ? pB[idxB + 1] : 255;
            const bB = inB ? pB[idxB + 2] : 255;
            const delta = Math.abs(rA - rB) + Math.abs(gA - gB) + Math.abs(bA - bB);
            if (delta > 24) {
              diffPixels++;
              diff[idxOut] = 255;
              diff[idxOut + 1] = 59;
              diff[idxOut + 2] = 48;
              diff[idxOut + 3] = 230;
            } else {
              const gray = Math.round((rB * 0.3 + gB * 0.59 + bB * 0.11) * 0.35 + 165);
              diff[idxOut] = gray;
              diff[idxOut + 1] = gray;
              diff[idxOut + 2] = gray;
              diff[idxOut + 3] = 255;
            }
          }
        }
        self.postMessage(
          { id: req.id, ok: true, data: { width: w, height: h, pixels: diff, diffPixels } },
          [diff.buffer]
        );
        break;
      }

      case 'createAnnotation': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        if (req.annotType === 'Link' && req.uri) {
          const safeUrl = sanitizeLinkUri(req.uri);
          if (!safeUrl) {
            throw new Error('Blocked unsafe link URL scheme (allowed: http, https, mailto, #page=N)');
          }
          page.createLink(req.rect, safeUrl);
          page.update();
          const out = pdfBufferToUint8(doc.saveToBuffer(''));
          self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
          break;
        }
        const annot = page.createAnnotation(req.annotType);
        annot.setColor(req.color);
        if (typeof req.opacity === 'number') {
          annot.setOpacity(req.opacity);
        }
        if (req.contents) {
          annot.setContents(req.contents);
        }
        if (
          req.annotType === 'Highlight' ||
          req.annotType === 'Underline' ||
          req.annotType === 'StrikeOut' ||
          req.annotType === 'Squiggly'
        ) {
          const [x0, y0, x1, y1] = req.rect;
          annot.setQuadPoints([[x0, y0, x1, y0, x0, y1, x1, y1]]);
        } else if (req.annotType === 'Ink' && req.strokes) {
          annot.setInkList(req.strokes);
          annot.setBorderWidth(req.borderWidth ?? 2);
        } else if (req.annotType === 'Line' && req.linePoints) {
          annot.setLine(req.linePoints[0], req.linePoints[1]);
          annot.setBorderWidth(req.borderWidth ?? 2);
          if (req.arrowEnd) {
            annot.setLineEndingStyles('None', 'ClosedArrow');
          }
        } else {
          annot.setRect(req.rect);
          if (req.borderWidth) annot.setBorderWidth(req.borderWidth);
          if (req.fillColor) annot.setInteriorColor(req.fillColor);
        }
        annot.update();

        // Replace MuPDF's default cylindrical-cap Highlight appearance with crisp slightly-rounded corners
        if (req.annotType === 'Highlight') {
          try {
            const obj = annot.getObject();
            const qp = obj.get('QuadPoints');
            const apN = obj.get('AP')?.get('N');
            if (qp && apN && qp.length >= 8) {
              const streamCmds: string[] = ['/H gs', `${req.color[0]} ${req.color[1]} ${req.color[2]} rg`];
              let minX = Infinity;
              let minY = Infinity;
              let maxX = -Infinity;
              let maxY = -Infinity;
              const f = (n: number) => n.toFixed(3);

              for (let qi = 0; qi + 7 < qp.length; qi += 8) {
                const tlx = qp.get(qi).asNumber();
                const tly = qp.get(qi + 1).asNumber();
                const trx = qp.get(qi + 2).asNumber();
                const try_ = qp.get(qi + 3).asNumber();
                const blx = qp.get(qi + 4).asNumber();
                const bly = qp.get(qi + 5).asNumber();
                const brx = qp.get(qi + 6).asNumber();
                const bry = qp.get(qi + 7).asNumber();

                minX = Math.min(minX, tlx, trx, blx, brx);
                maxX = Math.max(maxX, tlx, trx, blx, brx);
                minY = Math.min(minY, tly, try_, bly, bry);
                maxY = Math.max(maxY, tly, try_, bly, bry);

                const w = Math.hypot(trx - tlx, try_ - tly);
                const h = Math.hypot(blx - tlx, bly - tly);
                if (w < 0.5 || h < 0.5) continue;

                const ux = (trx - tlx) / w;
                const uy = (try_ - tly) / w;
                const vx = (blx - tlx) / h;
                const vy = (bly - tly) / h;
                const r = Math.min(2.8, w * 0.16, h * 0.22);
                const k = r * (1 - 0.55228475);
                const pt = (ax: number, ay: number, du: number, dv: number) =>
                  `${f(ax + ux * du + vx * dv)} ${f(ay + uy * du + vy * dv)}`;

                streamCmds.push(
                  `${pt(tlx, tly, r, 0)} m`,
                  `${pt(trx, try_, -r, 0)} l`,
                  `${pt(trx, try_, -k, 0)} ${pt(trx, try_, 0, k)} ${pt(trx, try_, 0, r)} c`,
                  `${pt(brx, bry, 0, -r)} l`,
                  `${pt(brx, bry, 0, -k)} ${pt(brx, bry, -k, 0)} ${pt(brx, bry, -r, 0)} c`,
                  `${pt(blx, bly, r, 0)} l`,
                  `${pt(blx, bly, k, 0)} ${pt(blx, bly, 0, -k)} ${pt(blx, bly, 0, -r)} c`,
                  `${pt(tlx, tly, 0, r)} l`,
                  `${pt(tlx, tly, 0, k)} ${pt(tlx, tly, k, 0)} ${pt(tlx, tly, r, 0)} c`,
                  'f'
                );
              }

              if (Number.isFinite(minX)) {
                const bbox = [minX - 0.5, minY - 0.5, maxX + 0.5, maxY + 0.5];
                apN.writeStream(streamCmds.join('\n'));
                apN.put('BBox', bbox);
                obj.put('Rect', bbox);
              }
            }
          } catch {
            // Fall back to default MuPDF Highlight appearance if stream override fails
          }
        }

        page.update();
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'eraseMarkups': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        const bounds = page.getBounds();
        const allowedTypes = new Set(req.types);
        const r = Math.max(1, req.radius);
        const pts = req.points;
        const annots = page.getAnnotations();

        const pointHitsBox = (px: number, py: number, box: [number, number, number, number]) =>
          px >= box[0] - r && px <= box[2] + r && py >= box[1] - r && py <= box[3] + r;

        const pathHitsBox = (box: [number, number, number, number]) => {
          for (let i = 0; i < pts.length; i++) {
            const [x0, y0] = pts[i];
            if (pointHitsBox(x0, y0, box)) return true;
            if (i > 0) {
              const [xp, yp] = pts[i - 1];
              const steps = Math.max(2, Math.ceil(Math.hypot(x0 - xp, y0 - yp) / Math.max(2, r * 0.5)));
              for (let s = 1; s < steps; s++) {
                const t = s / steps;
                if (pointHitsBox(xp + (x0 - xp) * t, yp + (y0 - yp) * t, box)) return true;
              }
            }
          }
          return false;
        };

        let removedCount = 0;
        for (let i = annots.length - 1; i >= 0; i--) {
          const annot = annots[i];
          if (!allowedTypes.has(annot.getType())) continue;
          const b = annot.getBounds();
          const box: [number, number, number, number] = [
            b[0] - bounds[0],
            b[1] - bounds[1],
            b[2] - bounds[0],
            b[3] - bounds[1],
          ];
          if (pathHitsBox(box)) {
            page.deleteAnnotation(annot);
            removedCount++;
          }
        }

        if (removedCount > 0) {
          page.update();
          const out = pdfBufferToUint8(doc.saveToBuffer(''));
          self.postMessage({ id: req.id, ok: true, data: { bytes: out, removedCount } }, [out.buffer]);
        } else {
          const empty = new Uint8Array(0);
          self.postMessage({ id: req.id, ok: true, data: { bytes: empty, removedCount: 0 } }, [empty.buffer]);
        }
        break;
      }

      case 'getPageLinks': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        const bounds = page.getBounds();
        const links = page.getLinks();
        const out: Array<{
          index: number;
          rect: [number, number, number, number];
          uri: string;
          isExternal: boolean;
        }> = [];
        links.forEach((lnk, idx) => {
          const uri = sanitizeLinkUri(lnk.getURI() || '');
          if (!uri) return;
          const b = lnk.getBounds();
          out.push({
            index: idx,
            rect: [b[0] - bounds[0], b[1] - bounds[1], b[2] - bounds[0], b[3] - bounds[1]],
            uri,
            isExternal: lnk.isExternal(),
          });
        });
        self.postMessage({ id: req.id, ok: true, data: out });
        break;
      }

      case 'updatePageLink': {
        const safeUri = sanitizeLinkUri(req.uri);
        if (!safeUri) {
          throw new Error('Blocked unsafe link URL scheme');
        }
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        const pageObj = doc.findPage(req.pageIndex);
        const annots = pageObj.get('Annots');
        if (req.linkIndex >= 0 && annots && !annots.isNull() && annots.isArray()) {
          let linkSeen = 0;
          for (let i = 0; i < annots.length; i++) {
            const resolved = annots.get(i)?.resolve?.();
            if (resolved?.get?.('Subtype')?.asName?.() === 'Link') {
              if (linkSeen === req.linkIndex) {
                annots.delete(i);
                break;
              }
              linkSeen++;
            }
          }
        }
        page.createLink(req.rect, safeUri);
        page.update();
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }

      case 'deletePageLink': {
        const doc = openPdf(mupdf, req.bytes);
        const page = doc.loadPage(req.pageIndex);
        const pageObj = doc.findPage(req.pageIndex);
        const annots = pageObj.get('Annots');
        if (annots && !annots.isNull() && annots.isArray()) {
          let linkSeen = 0;
          for (let i = 0; i < annots.length; i++) {
            const resolved = annots.get(i)?.resolve?.();
            if (resolved?.get?.('Subtype')?.asName?.() === 'Link') {
              if (linkSeen === req.linkIndex) {
                annots.delete(i);
                break;
              }
              linkSeen++;
            }
          }
          if (annots.length === 0) {
            pageObj.delete('Annots');
          }
        }
        page.update();
        const out = pdfBufferToUint8(doc.saveToBuffer(''));
        self.postMessage({ id: req.id, ok: true, data: out }, [out.buffer]);
        break;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ id: req.id, ok: false, error: message });
  }
};
