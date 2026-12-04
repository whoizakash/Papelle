import { create } from 'zustand';
import { sileo } from 'sileo';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  AnnotateSubTool,
  CustomFontEntry,
  DocumentCommand,
  FormFieldInfo,
  MainTool,
  OutlineNode,
  OverlayObject,
  PageMeta,
  SearchHit,
  TextBlock,
  TextEditDraft,
  ThemeMode,
  ZoomMode,
} from '../types/papelle';
import { loadPdfJsDocument, getPagesMeta, getDocumentOutline } from '../engine/pdfjsClient';
import { mupdfClient } from '../engine/mupdfClient';
import {
  clearAllLocalData,
  clearSession,
  isLocalAutosaveEnabled,
  loadSession,
  saveSession,
  setLocalAutosaveOptIn,
  type SavedSession,
} from '../engine/idbSession';
import { sanitizeDownloadFilename, validatePdfInput } from '../engine/fileValidation';
import { flushActiveTextEdit } from '../features/edit-text/textEditCallbacks';

interface AppState {
  // Theme & Layout
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  shortcutsOpen: boolean;
  searchOpen: boolean;
  morePanel: string | null;

  // Document
  fileName: string;
  pdfBytes: Uint8Array | null;
  pdfDoc: PDFDocumentProxy | null;
  pagesMeta: PageMeta[];
  outline: OutlineNode[];
  formFields: FormFieldInfo[];
  currentPage: number;
  selectedPages: number[];
  isLoading: boolean;
  errorMessage: string | null;
  passwordPrompt: { bytes: Uint8Array; fileName: string; wrongPassword?: boolean } | null;
  pendingRestore: SavedSession | null;
  isDirty: boolean;

  // View & Zoom
  scale: number;
  zoomMode: ZoomMode;

  // Tools
  activeTool: MainTool;
  annotateSubTool: AnnotateSubTool;
  annotateColor: string;
  annotateOpacity: number;
  annotateStrokeWidth: number;
  annotateEraserSize: number;
  stampLabel: string;

  // Overlays & Text Editing
  overlays: OverlayObject[];
  selectedOverlayIds: string[];
  activeTextDraft: TextEditDraft | null;
  activeTextBlock: TextBlock | null;
  pendingNewTextBox: { pageIndex: number; x: number; y: number } | null;
  pendingLinkRect: { pageIndex: number; rect: [number, number, number, number] } | null;
  textEditBusy: boolean;
  ocrBlocksByPage: Record<number, TextBlock[]>;
  customFonts: CustomFontEntry[];

  // Search
  searchQuery: string;
  searchHits: SearchHit[];
  activeSearchHit: number;

  // Command History
  undoStack: DocumentCommand[];
  redoStack: DocumentCommand[];

  // Toast status
  localAutosaveEnabled: boolean;
  wasPasswordProtected: boolean;

  // Actions
  setLocalAutosaveEnabled: (enabled: boolean) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  setSidebarOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setMorePanel: (panel: string | null) => void;

  setActiveTool: (tool: MainTool) => void;
  setAnnotateSubTool: (sub: AnnotateSubTool) => void;
  setAnnotateColor: (color: string) => void;
  setAnnotateOpacity: (opacity: number) => void;
  setAnnotateStrokeWidth: (w: number) => void;
  setAnnotateEraserSize: (size: number) => void;
  setStampLabel: (label: string) => void;

  setZoom: (scale: number, mode?: ZoomMode) => void;
  setCurrentPage: (pageIndex: number) => void;
  setSelectedPages: (pages: number[]) => void;
  togglePageSelection: (pageIndex: number, multi: boolean, shift: boolean) => void;

  openPdfFile: (bytes: Uint8Array, fileName: string, password?: string) => Promise<void>;
  submitPassword: (password: string) => Promise<void>;
  cancelPasswordPrompt: () => void;
  closeDocument: () => void;

  applyDocumentEdit: (label: string, nextBytes: Uint8Array, nextOverlays?: OverlayObject[]) => Promise<void>;
  silentApplyTextEdit: (cmdId: string, label: string, nextBytes: Uint8Array, baseBytes: Uint8Array) => Promise<void>;
  revertSilentTextEdit: (cmdId: string, baseBytes: Uint8Array) => Promise<void>;
  commitOverlaysChange: (label: string, nextOverlays: OverlayObject[]) => void;
  setSelectedOverlayIds: (ids: string[]) => void;
  setActiveTextDraft: (draft: TextEditDraft | null, block?: TextBlock | null) => void;
  startNewTextBoxAt: (pageIndex: number, x: number, y: number) => void;
  clearPendingNewTextBox: () => void;
  openLinkCreator: (pageIndex: number, rect: [number, number, number, number]) => void;
  clearPendingLinkRect: () => void;
  setTextEditBusy: (busy: boolean) => void;
  setOcrBlocksForPage: (pageIndex: number, blocks: TextBlock[]) => void;
  addCustomFont: (entry: CustomFontEntry) => void;

  setSearchQuery: (q: string) => void;
  setSearchResults: (hits: SearchHit[]) => void;
  setActiveSearchHit: (idx: number) => void;

  undo: () => Promise<void>;
  redo: () => Promise<void>;

  checkSavedSession: () => Promise<void>;
  restoreSavedSession: () => Promise<void>;
  dismissSavedSession: () => Promise<void>;
  clearLocalData: () => Promise<void>;
  markSaved: () => void;
  showToast: (msg: string, variant?: 'success' | 'error' | 'info' | 'warning') => void;
}

function disposePdfDoc(doc: PDFDocumentProxy | null) {
  if (!doc) return;
  const d = doc as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
  if (typeof d.destroy === 'function') void d.destroy();
  else if (typeof d.cleanup === 'function') void d.cleanup();
}

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  return mode === 'system' ? getSystemTheme() : mode;
}

function applyThemeToDom(theme: 'light' | 'dark') {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

const initialThemeMode = (() => {
  try {
    const saved = localStorage.getItem('papelle-theme') as ThemeMode | null;
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'system';
})();

const initialResolved = resolveTheme(initialThemeMode);
applyThemeToDom(initialResolved);

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleAutosave(
  fileName: string,
  bytes: Uint8Array | null,
  overlays: OverlayObject[],
  wasPasswordProtected = false
) {
  if (!bytes || !isLocalAutosaveEnabled() || wasPasswordProtected) return;
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    if (isLocalAutosaveEnabled()) {
      void saveSession({ fileName, bytes, overlays });
    }
  }, 800);
}

export const useAppStore = create<AppState>((set, get) => ({
  themeMode: initialThemeMode,
  resolvedTheme: initialResolved,
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1100 : true,
  inspectorOpen: false,
  shortcutsOpen: false,
  searchOpen: false,
  morePanel: null,

  fileName: '',
  pdfBytes: null,
  pdfDoc: null,
  pagesMeta: [],
  outline: [],
  formFields: [],
  currentPage: 0,
  selectedPages: [0],
  isLoading: false,
  errorMessage: null,
  passwordPrompt: null,
  pendingRestore: null,
  isDirty: false,

  scale: 1.15,
  zoomMode: 'fit-width',

  activeTool: 'edit-text',
  annotateSubTool: 'highlight',
  annotateColor: '#FFCC00',
  annotateOpacity: 0.45,
  annotateStrokeWidth: 2.5,
  annotateEraserSize: 24,
  stampLabel: 'APPROVED',

  overlays: [],
  selectedOverlayIds: [],
  activeTextDraft: null,
  activeTextBlock: null,
  pendingNewTextBox: null,
  pendingLinkRect: null,
  textEditBusy: false,
  ocrBlocksByPage: {},
  customFonts: [],

  searchQuery: '',
  searchHits: [],
  activeSearchHit: 0,

  undoStack: [],
  redoStack: [],
  localAutosaveEnabled: isLocalAutosaveEnabled(),
  wasPasswordProtected: false,

  setLocalAutosaveEnabled: async (enabled) => {
    setLocalAutosaveOptIn(enabled);
    set({ localAutosaveEnabled: enabled });
    if (enabled) {
      const { fileName, pdfBytes, overlays, wasPasswordProtected } = get();
      if (pdfBytes && fileName && !wasPasswordProtected) {
        await saveSession({ fileName, bytes: pdfBytes, overlays });
      }
    } else {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      await clearSession();
    }
  },

  setThemeMode: (mode) => {
    const resolved = resolveTheme(mode);
    applyThemeToDom(resolved);
    try {
      localStorage.setItem('papelle-theme', mode);
    } catch {
      // ignore
    }
    set({ themeMode: mode, resolvedTheme: resolved });
  },

  toggleTheme: () => {
    const next = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    get().setThemeMode(next);
  },

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setSearchOpen: (open) => set({ searchOpen: open }),
  setMorePanel: (panel) => set({ morePanel: panel }),

  setActiveTool: (tool) => {
    const prev = get().activeTool;
    if (prev === 'edit-text' && tool !== 'edit-text') {
      void flushActiveTextEdit();
    }
    set({
      activeTool: tool,
      activeTextDraft: null,
      activeTextBlock: null,
      inspectorOpen: tool === 'edit-text' || tool === 'annotate' ? get().inspectorOpen : false,
    });
  },

  setAnnotateSubTool: (sub) =>
    set({
      annotateSubTool: sub,
      annotateColor:
        sub === 'highlight'
          ? '#FFCC00'
          : sub === 'redact'
            ? '#000000'
            : sub === 'whiteout'
              ? '#FFFFFF'
              : sub === 'pen' || sub === 'rect' || sub === 'ellipse' || sub === 'arrow' || sub === 'line'
                ? '#007AFF'
                : get().annotateColor,
      annotateOpacity: sub === 'highlight' ? 0.42 : 1,
    }),

  setAnnotateColor: (color) => set({ annotateColor: color }),
  setAnnotateOpacity: (opacity) => set({ annotateOpacity: opacity }),
  setAnnotateStrokeWidth: (w) => set({ annotateStrokeWidth: w }),
  setAnnotateEraserSize: (size) => set({ annotateEraserSize: Math.max(8, Math.min(80, size)) }),
  setStampLabel: (label) => set({ stampLabel: label }),

  setZoom: (scale, mode = 'custom') =>
    set({ scale: Math.max(0.25, Math.min(4, scale)), zoomMode: mode }),

  setCurrentPage: (pageIndex) => set({ currentPage: pageIndex }),

  setSelectedPages: (pages) => set({ selectedPages: pages }),

  togglePageSelection: (pageIndex, multi, shift) => {
    const { selectedPages, currentPage } = get();
    if (shift && selectedPages.length > 0) {
      const anchor = selectedPages[selectedPages.length - 1];
      const start = Math.min(anchor, pageIndex);
      const end = Math.max(anchor, pageIndex);
      const range: number[] = [];
      for (let i = start; i <= end; i++) range.push(i);
      set({ selectedPages: range, currentPage: pageIndex });
    } else if (multi) {
      const exists = selectedPages.includes(pageIndex);
      const next = exists
        ? selectedPages.filter((p) => p !== pageIndex)
        : [...selectedPages, pageIndex].sort((a, b) => a - b);
      set({ selectedPages: next.length ? next : [currentPage], currentPage: pageIndex });
    } else {
      set({ selectedPages: [pageIndex], currentPage: pageIndex });
    }
  },

  openPdfFile: async (bytes, fileName, password) => {
    const safeName = sanitizeDownloadFilename(fileName, 'document.pdf');
    set({ isLoading: true, errorMessage: null });
    try {
      validatePdfInput(bytes, safeName);
      const inspect = await mupdfClient.inspect(bytes, password);
      if (inspect.needsPassword) {
        set({
          isLoading: false,
          passwordPrompt: { bytes, fileName: safeName, wrongPassword: inspect.wrongPassword },
        });
        return;
      }
      const workingBytes = inspect.decryptedBytes ?? bytes;
      const doc = await loadPdfJsDocument(workingBytes);
      const [pagesMeta, outline, formFields] = await Promise.all([
        getPagesMeta(doc),
        getDocumentOutline(doc),
        mupdfClient.getWidgets(workingBytes).catch(() => []),
      ]);

      const prevDoc = get().pdfDoc;
      disposePdfDoc(prevDoc);

      const isPasswordProtectedDoc = Boolean(password || inspect.decryptedBytes);

      set({
        fileName: safeName,
        pdfBytes: workingBytes,
        pdfDoc: doc,
        pagesMeta,
        outline,
        formFields,
        currentPage: 0,
        selectedPages: [0],
        overlays: [],
        selectedOverlayIds: [],
        activeTextDraft: null,
        ocrBlocksByPage: {},
        undoStack: [],
        redoStack: [],
        passwordPrompt: null,
        pendingRestore: null,
        isLoading: false,
        isDirty: false,
        errorMessage: null,
        wasPasswordProtected: isPasswordProtectedDoc,
      });
      if (isPasswordProtectedDoc) {
        await clearSession();
      } else {
        scheduleAutosave(safeName, workingBytes, [], false);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open this PDF.';
      set({
        isLoading: false,
        errorMessage: `Could not open "${safeName}". ${message}`,
      });
    }
  },

  submitPassword: async (password) => {
    const prompt = get().passwordPrompt;
    if (!prompt) return;
    await get().openPdfFile(prompt.bytes, prompt.fileName, password);
  },

  cancelPasswordPrompt: () => set({ passwordPrompt: null }),

    closeDocument: () => {
    disposePdfDoc(get().pdfDoc);
    set({
      fileName: '',
      pdfBytes: null,
      pdfDoc: null,
      pagesMeta: [],
      outline: [],
      formFields: [],
      overlays: [],
      selectedOverlayIds: [],
      activeTextDraft: null,
      ocrBlocksByPage: {},
      undoStack: [],
      redoStack: [],
      isDirty: false,
      errorMessage: null,
      wasPasswordProtected: false,
    });
  },

  applyDocumentEdit: async (label, nextBytes, nextOverlays) => {
    const { pdfBytes, overlays, fileName, pdfDoc } = get();
    if (!pdfBytes) return;

    const cmd: DocumentCommand = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      beforeBytes: pdfBytes,
      afterBytes: nextBytes,
      beforeOverlays: overlays,
      afterOverlays: nextOverlays ?? overlays,
    };

    const doc = await loadPdfJsDocument(nextBytes);
    const [pagesMeta, outline, formFields] = await Promise.all([
      getPagesMeta(doc),
      getDocumentOutline(doc),
      mupdfClient.getWidgets(nextBytes).catch(() => []),
    ]);

    const finalOverlays = nextOverlays ?? overlays;
    set((s) => ({
      pdfBytes: nextBytes,
      pdfDoc: doc,
      pagesMeta,
      outline,
      formFields,
      overlays: finalOverlays,
      currentPage: Math.min(s.currentPage, Math.max(0, pagesMeta.length - 1)),
      selectedPages: s.selectedPages
        .filter((p) => p < pagesMeta.length)
        .length
        ? s.selectedPages.filter((p) => p < pagesMeta.length)
        : [0],
      undoStack: [...s.undoStack, cmd],
      redoStack: [],
      isDirty: true,
      activeTextDraft: null,
      activeTextBlock: null,
    }));

    setTimeout(() => disposePdfDoc(pdfDoc), 0);

    scheduleAutosave(fileName, nextBytes, finalOverlays, get().wasPasswordProtected);
  },

  silentApplyTextEdit: async (cmdId, label, nextBytes, baseBytes) => {
    const { fileName, pdfDoc, overlays } = get();
    const doc = await loadPdfJsDocument(nextBytes);

    set((s) => {
      const existingIdx = s.undoStack.findIndex((c) => c.id === cmdId);
      const nextStack =
        existingIdx >= 0
          ? s.undoStack.map((c, idx) =>
              idx === existingIdx ? { ...c, afterBytes: nextBytes } : c
            )
          : [
              ...s.undoStack,
              {
                id: cmdId,
                label,
                beforeBytes: baseBytes,
                afterBytes: nextBytes,
                beforeOverlays: s.overlays,
                afterOverlays: s.overlays,
              },
            ];

      return {
        pdfBytes: nextBytes,
        pdfDoc: doc,
        undoStack: nextStack,
        redoStack: [],
        isDirty: true,
      };
    });

    setTimeout(() => disposePdfDoc(pdfDoc), 0);
    scheduleAutosave(fileName, nextBytes, overlays, get().wasPasswordProtected);
  },

  revertSilentTextEdit: async (cmdId, baseBytes) => {
    const { fileName, pdfDoc, overlays, undoStack } = get();
    if (!undoStack.some((c) => c.id === cmdId)) return;
    const doc = await loadPdfJsDocument(baseBytes);
    set((s) => {
      const nextUndo = s.undoStack.filter((c) => c.id !== cmdId);
      return {
        pdfBytes: baseBytes,
        pdfDoc: doc,
        undoStack: nextUndo,
        isDirty: nextUndo.length > 0,
      };
    });
    setTimeout(() => disposePdfDoc(pdfDoc), 0);
    scheduleAutosave(fileName, baseBytes, overlays, get().wasPasswordProtected);
  },

  commitOverlaysChange: (label, nextOverlays) => {
    const { pdfBytes, overlays, fileName } = get();
    if (!pdfBytes) return;
    const cmd: DocumentCommand = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      beforeBytes: pdfBytes,
      afterBytes: pdfBytes,
      beforeOverlays: overlays,
      afterOverlays: nextOverlays,
    };
    set((s) => ({
      overlays: nextOverlays,
      undoStack: [...s.undoStack, cmd],
      redoStack: [],
      isDirty: true,
    }));
    scheduleAutosave(fileName, pdfBytes, nextOverlays, get().wasPasswordProtected);
  },

  setSelectedOverlayIds: (ids) => set({ selectedOverlayIds: ids }),
  setActiveTextDraft: (draft, block) =>
    set((s) => ({
      activeTextDraft: draft,
      activeTextBlock: draft === null ? null : block !== undefined ? block : s.activeTextBlock,
    })),
  startNewTextBoxAt: (pageIndex, x, y) =>
    set({
      activeTool: 'edit-text',
      activeTextDraft: null,
      activeTextBlock: null,
      pendingNewTextBox: { pageIndex, x, y },
    }),
  clearPendingNewTextBox: () => set({ pendingNewTextBox: null }),
  openLinkCreator: (pageIndex, rect) => set({ pendingLinkRect: { pageIndex, rect } }),
  clearPendingLinkRect: () => set({ pendingLinkRect: null }),
  setTextEditBusy: (busy) => set({ textEditBusy: busy }),

  setOcrBlocksForPage: (pageIndex, blocks) =>
    set((s) => ({
      ocrBlocksByPage: { ...s.ocrBlocksByPage, [pageIndex]: blocks },
    })),

  addCustomFont: (entry) =>
    set((s) => ({
      customFonts: [...s.customFonts.filter((f) => f.name !== entry.name), entry],
    })),

  setSearchQuery: (q) => set({ searchQuery: q }),
  setSearchResults: (hits) => set({ searchHits: hits, activeSearchHit: 0 }),
  setActiveSearchHit: (idx) => set({ activeSearchHit: idx }),

  undo: async () => {
    const { undoStack, redoStack, pdfDoc, fileName } = get();
    if (undoStack.length === 0) return;
    const cmd = undoStack[undoStack.length - 1];
    const nextUndo = undoStack.slice(0, -1);
    const nextRedo = [...redoStack, cmd];

    const bytesChanged = cmd.beforeBytes !== cmd.afterBytes;
    const nextOverlays = cmd.beforeOverlays ?? get().overlays;

    if (bytesChanged) {
      const doc = await loadPdfJsDocument(cmd.beforeBytes);
      const [pagesMeta, outline, formFields] = await Promise.all([
        getPagesMeta(doc),
        getDocumentOutline(doc),
        mupdfClient.getWidgets(cmd.beforeBytes).catch(() => []),
      ]);
      disposePdfDoc(pdfDoc);
      set({
        pdfBytes: cmd.beforeBytes,
        pdfDoc: doc,
        pagesMeta,
        outline,
        formFields,
        overlays: nextOverlays,
        undoStack: nextUndo,
        redoStack: nextRedo,
        isDirty: nextUndo.length > 0,
        activeTextDraft: null,
      });
    } else {
      set({
        overlays: nextOverlays,
        undoStack: nextUndo,
        redoStack: nextRedo,
        isDirty: nextUndo.length > 0,
        activeTextDraft: null,
      });
    }
    scheduleAutosave(fileName, cmd.beforeBytes, nextOverlays, get().wasPasswordProtected);
    get().showToast(`Undid ${cmd.label}`);
  },

  redo: async () => {
    const { undoStack, redoStack, pdfDoc, fileName } = get();
    if (redoStack.length === 0) return;
    const cmd = redoStack[redoStack.length - 1];
    const nextRedo = redoStack.slice(0, -1);
    const nextUndo = [...undoStack, cmd];

    const bytesChanged = cmd.beforeBytes !== cmd.afterBytes;
    const nextOverlays = cmd.afterOverlays ?? get().overlays;

    if (bytesChanged) {
      const doc = await loadPdfJsDocument(cmd.afterBytes);
      const [pagesMeta, outline, formFields] = await Promise.all([
        getPagesMeta(doc),
        getDocumentOutline(doc),
        mupdfClient.getWidgets(cmd.afterBytes).catch(() => []),
      ]);
      disposePdfDoc(pdfDoc);
      set({
        pdfBytes: cmd.afterBytes,
        pdfDoc: doc,
        pagesMeta,
        outline,
        formFields,
        overlays: nextOverlays,
        undoStack: nextUndo,
        redoStack: nextRedo,
        isDirty: true,
        activeTextDraft: null,
      });
    } else {
      set({
        overlays: nextOverlays,
        undoStack: nextUndo,
        redoStack: nextRedo,
        isDirty: true,
        activeTextDraft: null,
      });
    }
    scheduleAutosave(fileName, cmd.afterBytes, nextOverlays, get().wasPasswordProtected);
    get().showToast(`Redid ${cmd.label}`);
  },

  checkSavedSession: async () => {
    if (!isLocalAutosaveEnabled()) {
      await clearSession();
      return;
    }
    const saved = await loadSession();
    if (saved && saved.bytes?.byteLength > 0) {
      set({ pendingRestore: saved });
    }
  },

  restoreSavedSession: async () => {
    const saved = get().pendingRestore;
    if (!saved) return;
    await get().openPdfFile(saved.bytes, saved.fileName);
    if (saved.overlays?.length) {
      set({ overlays: saved.overlays });
    }
    set({ pendingRestore: null });
  },

  dismissSavedSession: async () => {
    await clearSession();
    set({ pendingRestore: null });
  },

  clearLocalData: async () => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    await clearAllLocalData();
    set({ pendingRestore: null, localAutosaveEnabled: false });
    get().showToast('All local data cleared');
  },

  markSaved: () => set({ isDirty: false }),

  showToast: (msg, variant) => {
    const inferredVariant =
      variant ??
      (/exceed|invalid|unsupported|not a supported|not valid|not found|unable to|failed|could not|error|blocked|must keep|enter a valid|please choose|skipped|incorrect/i.test(
        msg
      )
        ? 'error'
        : /^running local ocr/i.test(msg)
          ? 'info'
          : 'success');

    const payload =
      msg.length > 38
        ? {
            title:
              inferredVariant === 'error'
                ? 'Action blocked'
                : inferredVariant === 'info'
                  ? 'Working locally'
                  : 'Done',
            description: msg,
          }
        : { title: msg };

    if (inferredVariant === 'error') {
      sileo.error(payload);
    } else if (inferredVariant === 'info') {
      sileo.info(payload);
    } else if (inferredVariant === 'warning') {
      sileo.warning(payload);
    } else {
      sileo.success(payload);
    }
  },
}));

if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const state = useAppStore.getState();
    if (state.themeMode === 'system') {
      const resolved = getSystemTheme();
      applyThemeToDom(resolved);
      useAppStore.setState({ resolvedTheme: resolved });
    }
  });
}
