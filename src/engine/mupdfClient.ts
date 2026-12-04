import type { FormFieldInfo } from '../types/papelle';

type PendingCall = {
  resolve: (value: never) => void;
  reject: (reason?: unknown) => void;
};

class MuPdfClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('../workers/mupdf.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; data?: unknown; error?: string }>) => {
        const { id, ok, data, error } = e.data;
        const call = this.pending.get(id);
        if (!call) return;
        this.pending.delete(id);
        if (ok) {
          call.resolve(data as never);
        } else {
          call.reject(new Error(error || 'MuPDF worker error'));
        }
      };
      this.worker.onerror = (err) => {
        for (const call of this.pending.values()) {
          call.reject(err instanceof ErrorEvent ? new Error(err.message || 'MuPDF worker crashed') : err);
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
      this.worker.onmessageerror = () => {
        for (const call of this.pending.values()) {
          call.reject(new Error('Failed to decode response from MuPDF worker'));
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  private call<T>(payload: Record<string, unknown>): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: never) => void,
        reject,
      });
      this.getWorker().postMessage({ id, ...payload });
    });
  }

  inspect(bytes: Uint8Array, password?: string) {
    return this.call<{
      needsPassword: boolean;
      wrongPassword?: boolean;
      pageCount?: number;
      metadata?: Record<string, string>;
      decryptedBytes?: Uint8Array;
    }>({ type: 'inspect', bytes: new Uint8Array(bytes), password });
  }

  getMetadata(bytes: Uint8Array) {
    return this.call<Record<string, string>>({ type: 'metadata', bytes: new Uint8Array(bytes) });
  }

  rearrangePages(bytes: Uint8Array, pageOrder: number[]) {
    return this.call<Uint8Array>({ type: 'rearrange', bytes: new Uint8Array(bytes), pageOrder });
  }

  rotatePages(bytes: Uint8Array, pageIndices: number[], deltaDeg: number) {
    return this.call<Uint8Array>({ type: 'rotatePages', bytes: new Uint8Array(bytes), pageIndices, deltaDeg });
  }

  insertBlankPage(bytes: Uint8Array, afterIndex: number, width: number, height: number) {
    return this.call<Uint8Array>({
      type: 'insertBlankPage',
      bytes: new Uint8Array(bytes),
      afterIndex,
      width,
      height,
    });
  }

  mergeDocuments(docs: Uint8Array[], insertAt?: number) {
    return this.call<Uint8Array>({
      type: 'merge',
      docs: docs.map((d) => new Uint8Array(d)),
      insertAt,
    });
  }

  extractPages(bytes: Uint8Array, pageIndices: number[]) {
    return this.call<Uint8Array>({ type: 'extract', bytes: new Uint8Array(bytes), pageIndices });
  }

  cropPage(bytes: Uint8Array, pageIndex: number, rect: [number, number, number, number]) {
    return this.call<Uint8Array>({ type: 'cropPage', bytes: new Uint8Array(bytes), pageIndex, rect });
  }

  resizePages(bytes: Uint8Array, pageIndices: number[], width: number, height: number) {
    return this.call<Uint8Array>({ type: 'resizePages', bytes: new Uint8Array(bytes), pageIndices, width, height });
  }

  redactRects(bytes: Uint8Array, pageIndex: number, rects: [number, number, number, number][], blackBoxes = false) {
    return this.call<Uint8Array>({
      type: 'redactRects',
      bytes: new Uint8Array(bytes),
      pageIndex,
      rects,
      blackBoxes,
    });
  }

  compress(bytes: Uint8Array, preset: 'low' | 'medium' | 'high') {
    return this.call<Uint8Array>({ type: 'compress', bytes: new Uint8Array(bytes), preset });
  }

  encrypt(bytes: Uint8Array, userPassword: string, ownerPassword: string) {
    return this.call<Uint8Array>({
      type: 'encrypt',
      bytes: new Uint8Array(bytes),
      userPassword,
      ownerPassword,
    });
  }

  decrypt(bytes: Uint8Array, password: string) {
    return this.call<Uint8Array>({ type: 'decrypt', bytes: new Uint8Array(bytes), password });
  }

  setMetadata(bytes: Uint8Array, metadata: Record<string, string>) {
    return this.call<Uint8Array>({ type: 'setMetadata', bytes: new Uint8Array(bytes), metadata });
  }

  stripMetadata(bytes: Uint8Array) {
    return this.call<Uint8Array>({ type: 'stripMetadata', bytes: new Uint8Array(bytes) });
  }

  flatten(bytes: Uint8Array, bakeAnnots = true, bakeWidgets = true) {
    return this.call<Uint8Array>({ type: 'flatten', bytes: new Uint8Array(bytes), bakeAnnots, bakeWidgets });
  }

  getWidgets(bytes: Uint8Array) {
    return this.call<FormFieldInfo[]>({ type: 'getWidgets', bytes: new Uint8Array(bytes) });
  }

  setWidgetValues(
    bytes: Uint8Array,
    values: Array<{ pageIndex: number; name: string; value: string; fieldType: string }>
  ) {
    return this.call<Uint8Array>({ type: 'setWidgetValues', bytes: new Uint8Array(bytes), values });
  }

  getEmbeddedFontNames(bytes: Uint8Array, pageIndex: number) {
    return this.call<string[]>({ type: 'getEmbeddedFontNames', bytes: new Uint8Array(bytes), pageIndex });
  }

  getPageFontHints(bytes: Uint8Array, pageIndex: number) {
    return this.call<
      Array<{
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
      }>
    >({ type: 'getPageFontHints', bytes: new Uint8Array(bytes), pageIndex });
  }

  extractPageFonts(bytes: Uint8Array, pageIndex: number) {
    return this.call<Array<{ baseFont: string; cleanName: string; bytes: Uint8Array }>>({
      type: 'extractPageFonts',
      bytes: new Uint8Array(bytes),
      pageIndex,
    });
  }

  getPageImageRects(bytes: Uint8Array, pageIndex: number) {
    return this.call<Array<[number, number, number, number]>>({
      type: 'getPageImageRects',
      bytes: new Uint8Array(bytes),
      pageIndex,
    });
  }

  getPageLinks(bytes: Uint8Array, pageIndex: number) {
    return this.call<
      Array<{
        index: number;
        rect: [number, number, number, number];
        uri: string;
        isExternal: boolean;
      }>
    >({
      type: 'getPageLinks',
      bytes: new Uint8Array(bytes),
      pageIndex,
    });
  }

  updatePageLink(
    bytes: Uint8Array,
    pageIndex: number,
    linkIndex: number,
    rect: [number, number, number, number],
    uri: string
  ) {
    return this.call<Uint8Array>({
      type: 'updatePageLink',
      bytes: new Uint8Array(bytes),
      pageIndex,
      linkIndex,
      rect,
      uri,
    });
  }

  deletePageLink(bytes: Uint8Array, pageIndex: number, linkIndex: number) {
    return this.call<Uint8Array>({
      type: 'deletePageLink',
      bytes: new Uint8Array(bytes),
      pageIndex,
      linkIndex,
    });
  }

  redactImageRect(bytes: Uint8Array, pageIndex: number, rect: [number, number, number, number]) {
    return this.call<Uint8Array>({
      type: 'redactImageRect',
      bytes: new Uint8Array(bytes),
      pageIndex,
      rect,
    });
  }

  renderDiff(bytesA: Uint8Array, bytesB: Uint8Array, pageIndex: number, scale = 1.2) {
    return this.call<{ width: number; height: number; pixels: Uint8ClampedArray; diffPixels: number }>({
      type: 'renderDiff',
      bytesA: new Uint8Array(bytesA),
      bytesB: new Uint8Array(bytesB),
      pageIndex,
      scale,
    });
  }

  eraseMarkups(
    bytes: Uint8Array,
    pageIndex: number,
    points: [number, number][],
    radius: number,
    types: string[] = ['Highlight', 'Underline', 'StrikeOut', 'Squiggly']
  ) {
    return this.call<{ bytes: Uint8Array; removedCount: number }>({
      type: 'eraseMarkups',
      bytes: new Uint8Array(bytes),
      pageIndex,
      points,
      radius,
      types,
    });
  }

  createAnnotation(payload: {
    bytes: Uint8Array;
    pageIndex: number;
    annotType:
      | 'Highlight'
      | 'Underline'
      | 'StrikeOut'
      | 'Squiggly'
      | 'Text'
      | 'Ink'
      | 'Square'
      | 'Circle'
      | 'Line'
      | 'Link';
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
  }) {
    return this.call<Uint8Array>({
      type: 'createAnnotation',
      ...payload,
      bytes: new Uint8Array(payload.bytes),
    });
  }
}

export const mupdfClient = new MuPdfClient();
