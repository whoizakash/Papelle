import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { DropZone } from './DropZone';
import { Toolbar } from './Toolbar';
import { MobileBottomBar } from './MobileBottomBar';
import { PageViewport } from './PageViewport';
import { ThumbnailSidebar } from '../features/pages/ThumbnailSidebar';
import { PagesContextualBar } from '../features/pages/PagesContextualBar';
import { AnnotateContextualBar } from '../features/annotate/AnnotateContextualBar';
import { MoreToolsContextualBar } from '../features/tools/MoreToolsContextualBar';
import { TextInspector } from '../features/edit-text/TextInspector';
import { FindReplaceBar } from '../features/edit-text/FindReplaceBar';
import { flushActiveTextEdit } from '../features/edit-text/textEditCallbacks';
import { commitOverlayObjectsToPdf } from '../engine/annotEngine';
import { runLocalOcrOnPage } from '../engine/ocrClient';
import { PasswordModal } from './PasswordModal';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { ModalSheet, PillButton, SPRING_CONFIG } from '../components/AppleUI';
import { Icon } from '../components/Icon';
import { mupdfClient } from '../engine/mupdfClient';
import { sanitizeDownloadFilename, triggerSafeBlobDownload } from '../engine/fileValidation';

export const App: React.FC = () => {
  const pdfDoc = useAppStore((s) => s.pdfDoc);
  const fileName = useAppStore((s) => s.fileName);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const activeTool = useAppStore((s) => s.activeTool);
  const isDirty = useAppStore((s) => s.isDirty);
  const toast = useAppStore((s) => s.toast);
  const setZoom = useAppStore((s) => s.setZoom);
  const scale = useAppStore((s) => s.scale);
  const checkSavedSession = useAppStore((s) => s.checkSavedSession);
  const clearLocalData = useAppStore((s) => s.clearLocalData);
  const localAutosaveEnabled = useAppStore((s) => s.localAutosaveEnabled);
  const setLocalAutosaveEnabled = useAppStore((s) => s.setLocalAutosaveEnabled);
  const markSaved = useAppStore((s) => s.markSaved);
  const showToast = useAppStore((s) => s.showToast);

  const viewportRef = useRef<HTMLDivElement>(null);
  const pageElMap = useRef<Map<number, HTMLDivElement>>(new Map());
  const [exportOpen, setExportOpen] = useState(false);
  const [exportName, setExportName] = useState('');
  const [exportFlatten, setExportFlatten] = useState(false);
  const [exportCompress, setExportCompress] = useState(false);

  useEffect(() => {
    void checkSavedSession();
  }, [checkSavedSession]);

  useEffect(() => {
    document.title = fileName ? `Papelle — ${fileName}` : 'Papelle — Drop a PDF to begin';
  }, [fileName]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const registerPageEl = useCallback((index: number, el: HTMLDivElement | null) => {
    if (el) pageElMap.current.set(index, el);
    else pageElMap.current.delete(index);
  }, []);

  const jumpToPage = useCallback((pageIndex: number) => {
    const el = pageElMap.current.get(pageIndex);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const fitWidth = useCallback(() => {
    const vp = viewportRef.current;
    const first = pagesMeta[0];
    if (!vp || !first) return;
    const avail = Math.max(240, vp.clientWidth - 64);
    setZoom(Math.min(2.2, Math.max(0.35, avail / first.widthPt)), 'fit-width');
  }, [pagesMeta, setZoom]);

  const fitPage = useCallback(() => {
    const vp = viewportRef.current;
    const first = pagesMeta[0];
    if (!vp || !first) return;
    const availW = Math.max(240, vp.clientWidth - 64);
    const availH = Math.max(240, vp.clientHeight - 64);
    const next = Math.min(availW / first.widthPt, availH / first.heightPt);
    setZoom(Math.min(2.2, Math.max(0.35, next)), 'fit-page');
  }, [pagesMeta, setZoom]);

  const autoFitDocRef = useRef<string | null>(null);

  // Auto fit-width ONLY when opening a document (not on every text/annotation commit)
  useEffect(() => {
    if (!pdfDoc || pagesMeta.length === 0) {
      autoFitDocRef.current = null;
      return;
    }
    const key = fileName || '__doc__';
    if (autoFitDocRef.current === key) return;
    autoFitDocRef.current = key;
    const id = requestAnimationFrame(() => fitWidth());
    return () => cancelAnimationFrame(id);
  }, [pdfDoc, fileName, pagesMeta.length, fitWidth]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === '?' && !inInput) {
        e.preventDefault();
        useAppStore.getState().setShortcutsOpen(true);
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) void useAppStore.getState().redo();
        else void useAppStore.getState().undo();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (useAppStore.getState().pdfBytes) {
          setExportName(useAppStore.getState().fileName || 'document.pdf');
          setExportOpen(true);
        }
      } else if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        useAppStore.getState().setSearchOpen(true);
      } else if (!inInput && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom(scale + 0.15, 'custom');
      } else if (!inInput && e.key === '-') {
        e.preventDefault();
        setZoom(scale - 0.15, 'custom');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scale, setZoom]);

  const handleDownloadExport = async () => {
    await flushActiveTextEdit();
    const { pdfBytes: latestBytes, overlays, customFonts } = useAppStore.getState();
    if (!latestBytes) return;
    let outBytes = latestBytes;
    if (overlays.length > 0) {
      outBytes = await commitOverlayObjectsToPdf(outBytes, overlays, customFonts);
    }
    if (exportFlatten) {
      outBytes = await mupdfClient.flatten(outBytes, true, true);
    }
    if (exportCompress) {
      outBytes = await mupdfClient.compress(outBytes, 'medium');
    }
    const safeDownloadName = sanitizeDownloadFilename(exportName || fileName || 'papelle-export.pdf', 'papelle-export.pdf');
    const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    triggerSafeBlobDownload(blob, safeDownloadName, 'papelle-export.pdf');
    markSaved();
    setExportOpen(false);
    showToast(`Exported ${safeDownloadName}`);
  };

  const handleRequestOcr = useCallback(async (pageIndex: number) => {
    const state = useAppStore.getState();
    const meta = state.pagesMeta[pageIndex];
    if (!state.pdfDoc || !state.pdfBytes || !meta) return;
    state.showToast(`Running local OCR on page ${pageIndex + 1}…`);
    try {
      const { blocks, searchablePdfBytes } = await runLocalOcrOnPage(
        state.pdfDoc,
        state.pdfBytes,
        pageIndex,
        meta.widthPt,
        meta.heightPt
      );
      await state.applyDocumentEdit(`OCR page ${pageIndex + 1}`, searchablePdfBytes);
      state.setOcrBlocksForPage(pageIndex, blocks);
      state.showToast(`OCR complete (${blocks.length} block(s))`);
    } catch (err) {
      state.showToast(err instanceof Error ? err.message : 'OCR failed');
    }
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {!pdfDoc ? (
        <DropZone />
      ) : (
        <>
          <Toolbar
            onOpenExport={() => {
              setExportName(fileName || 'document.pdf');
              setExportOpen(true);
            }}
            onFitWidth={fitWidth}
            onFitPage={fitPage}
          />
          {activeTool === 'edit-text' && <TextInspector />}
          {activeTool === 'pages' && <PagesContextualBar />}
          {activeTool === 'annotate' && <AnnotateContextualBar />}
          {activeTool === 'more' && <MoreToolsContextualBar onJumpToPage={jumpToPage} />}
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <AnimatePresence initial={false}>
              {sidebarOpen && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => useAppStore.getState().setSidebarOpen(false)}
                    className="fixed inset-0 top-[56px] z-20 bg-black/40 lg:hidden"
                  />
                  <motion.div
                    initial={{ x: -220, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -220, opacity: 0 }}
                    transition={SPRING_CONFIG}
                    className="fixed inset-y-[56px] left-0 z-30 h-[calc(100%-56px)] lg:static lg:h-full overflow-hidden shrink-0"
                  >
                    <ThumbnailSidebar onJumpToPage={jumpToPage} />
                  </motion.div>
                </>
              )}
            </AnimatePresence>

            <PageViewport
              viewportRef={viewportRef}
              registerPageEl={registerPageEl}
              onRequestOcr={(idx) => void handleRequestOcr(idx)}
              onFitWidth={fitWidth}
            />
          </div>
          <MobileBottomBar />
          <FindReplaceBar onJumpToPage={jumpToPage} />
        </>
      )}

      <PasswordModal />
      <KeyboardShortcutsModal />

      <ModalSheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export PDF"
        maxWidth="420px"
      >
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span style={{ color: 'var(--text-secondary)' }}>File name</span>
            <input
              type="text"
              value={exportName}
              onChange={(e) => setExportName(e.target.value)}
              className="rounded-[2px] px-3 py-2 text-[14px] focus-ring"
              style={{
                backgroundColor: 'var(--bg-control)',
                border: '1px solid var(--hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          <label className="flex items-center justify-between text-[13px] cursor-pointer">
            <span>Flatten annotations &amp; form fields</span>
            <input
              type="checkbox"
              checked={exportFlatten}
              onChange={(e) => setExportFlatten(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <label className="flex items-center justify-between text-[13px] cursor-pointer">
            <span>Compress &amp; subset fonts</span>
            <input
              type="checkbox"
              checked={exportCompress}
              onChange={(e) => setExportCompress(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <label className="flex items-center justify-between text-[13px] cursor-pointer">
            <span>Keep local recovery draft in browser</span>
            <input
              type="checkbox"
              checked={localAutosaveEnabled}
              onChange={(e) => void setLocalAutosaveEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <div className="flex items-center justify-between pt-2 hairline-t">
            <button
              type="button"
              onClick={() => void clearLocalData()}
              className="text-[12.5px] cursor-pointer hover:underline"
              style={{ color: 'var(--danger)' }}
            >
              Clear all local data
            </button>
            <div className="flex items-center gap-2">
              <PillButton variant="secondary" icon="print" onClick={() => window.print()}>
                Print
              </PillButton>
              <PillButton variant="primary" icon="download" onClick={() => void handleDownloadExport()}>
                Download
              </PillButton>
            </div>
          </div>
        </div>
      </ModalSheet>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={SPRING_CONFIG}
            role="status"
            className="glass-popover fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-[4px] px-4 py-2 text-[13px] font-medium"
          >
            <Icon name="check" size={15} className="text-[var(--success)]" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default App;
