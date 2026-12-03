import React, { useRef, useState } from 'react';
import { IconButton, PillButton, SegmentedControl } from '../components/AppleUI';
import { MAX_PDF_BYTES } from '../engine/fileValidation';
import { flushActiveTextEdit } from '../features/edit-text/textEditCallbacks';
import { useAppStore } from '../store/useAppStore';
import type { MainTool } from '../types/papelle';
import { UndoHistoryModal } from './UndoHistoryModal';

interface ToolbarProps {
  onOpenExport: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
}

const TOOL_OPTIONS: Array<{ value: MainTool; label: string; icon: 'text-cursor' | 'pencil' | 'pages' | 'ellipsis' }> = [
  { value: 'edit-text', label: 'Edit Text', icon: 'text-cursor' },
  { value: 'annotate', label: 'Annotate', icon: 'pencil' },
  { value: 'pages', label: 'Pages', icon: 'pages' },
  { value: 'more', label: 'More', icon: 'ellipsis' },
];

export const Toolbar: React.FC<ToolbarProps> = ({ onOpenExport, onFitWidth, onFitPage }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const fileName = useAppStore((s) => s.fileName);
  const isDirty = useAppStore((s) => s.isDirty);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const setSidebarOpen = useAppStore((s) => s.setSidebarOpen);
  const activeTool = useAppStore((s) => s.activeTool);
  const setActiveTool = useAppStore((s) => s.setActiveTool);
  const scale = useAppStore((s) => s.scale);
  const setZoom = useAppStore((s) => s.setZoom);
  const undoStack = useAppStore((s) => s.undoStack);
  const redoStack = useAppStore((s) => s.redoStack);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const setShortcutsOpen = useAppStore((s) => s.setShortcutsOpen);
  const searchOpen = useAppStore((s) => s.searchOpen);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const openPdfFile = useAppStore((s) => s.openPdfFile);
  const closeDocument = useAppStore((s) => s.closeDocument);
  const showToast = useAppStore((s) => s.showToast);

  const handleOpenFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const f = files[0];
    if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') {
      showToast('Please choose a valid PDF file (.pdf)');
      return;
    }
    if (f.size > MAX_PDF_BYTES) {
      showToast('PDF file exceeds the 150 MB size limit');
      return;
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    await openPdfFile(bytes, f.name);
    const err = useAppStore.getState().errorMessage;
    if (err) showToast(err);
  };

  return (
    <header
      className="glass-surface hairline-b no-print relative z-30 flex md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] h-[56px] shrink-0 items-center justify-between gap-2 px-3 sm:px-4"
      role="toolbar"
      aria-label="Document Toolbar"
    >
      {/* Left: Home, Sidebar & File */}
      <div className="flex min-w-0 items-center gap-2">
        <IconButton
          icon="home"
          label="Return to Home"
          size={17}
          onClick={async () => {
            await flushActiveTextEdit();
            closeDocument();
          }}
          style={{
            border: '1px solid var(--hairline)',
            backgroundColor: 'var(--bg-surface-low)',
          }}
        />
        <span
          aria-hidden="true"
          className="h-4 w-[1px] shrink-0"
          style={{ backgroundColor: 'var(--hairline)' }}
        />
        <IconButton
          icon="sidebar"
          label="Toggle page thumbnails"
          active={sidebarOpen}
          onClick={() => setSidebarOpen(!sidebarOpen)}
          style={{
            border: sidebarOpen ? '1px solid var(--accent)' : '1px solid var(--hairline)',
            backgroundColor: sidebarOpen ? 'var(--accent-soft)' : 'var(--bg-surface-low)',
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Open another PDF (Cmd/Ctrl+O)"
          className="flex min-w-[64px] max-w-[140px] lg:max-w-[200px] items-center gap-1.5 rounded-[2px] px-2 py-1 text-left transition-colors hover:bg-[var(--bg-control)] focus-ring cursor-pointer"
        >
          <span className="truncate text-[14px] font-semibold tracking-[-0.01em]" style={{ color: 'var(--text-primary)' }}>
            {fileName}
          </span>
          {isDirty && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
              title="Unsaved changes"
            />
          )}
        </button>
        {pagesMeta.length > 0 && (
          <span
            className="hidden xl:inline-flex items-center rounded-full px-2 py-0.5 font-mono-tech text-[11px]"
            style={{
              backgroundColor: 'var(--bg-surface-low)',
              border: '1px solid var(--hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            {pagesMeta.length} {pagesMeta.length === 1 ? 'page' : 'pages'} · Local
          </span>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            void handleOpenFile(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Center: Segmented Control (Desktop & Tablet) */}
      <div className="hidden md:flex shrink-0 items-center justify-center md:justify-self-center">
        <SegmentedControl
          compact
          options={TOOL_OPTIONS}
          value={activeTool}
          onChange={setActiveTool}
          ariaLabel="Primary editing mode"
        />
      </div>

      {/* Right: Undo/Redo, Zoom, Search, Theme, Export */}
      <div className="flex min-w-0 items-center justify-end gap-1.5">
        <div className="flex items-center gap-0.5">
          <IconButton
            icon="undo"
            label="Undo (Cmd/Ctrl+Z)"
            disabled={undoStack.length === 0}
            onClick={() => void undo()}
            size={17}
          />
          <IconButton
            icon="redo"
            label="Redo (Cmd/Ctrl+Shift+Z)"
            disabled={redoStack.length === 0}
            onClick={() => void redo()}
            size={17}
          />
          {undoStack.length > 0 && (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Edit history"
              title="Edit history & revert individual steps"
              className="font-mono-tech flex items-center gap-0.5 rounded-[2px] px-2 py-1 text-[11px] font-medium cursor-pointer focus-ring hover:bg-[var(--bg-control-hover)]"
              style={{
                backgroundColor: 'var(--bg-control)',
                border: '1px solid var(--hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>History</span>
              <span>({undoStack.length})</span>
            </button>
          )}
        </div>

        <div
          className="hidden lg:flex items-center rounded-[2px]"
          style={{ backgroundColor: 'var(--bg-surface-low)', border: '1px solid var(--hairline)' }}
        >
          <IconButton
            icon="zoom-out"
            label="Zoom out"
            onClick={() => setZoom(scale - 0.15, 'custom')}
            size={15}
            className="!min-w-[28px] !min-h-[30px]"
          />
          <button
            type="button"
            onClick={onFitWidth}
            onDoubleClick={onFitPage}
            title="Click to Fit Width, double-click to Fit Page"
            className="font-mono-tech min-w-[48px] px-1.5 text-center text-[11.5px] font-medium focus-ring cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            {Math.round(scale * 100)}%
          </button>
          <IconButton
            icon="zoom-in"
            label="Zoom in"
            onClick={() => setZoom(scale + 0.15, 'custom')}
            size={15}
            className="!min-w-[28px] !min-h-[30px]"
          />
        </div>

        <IconButton
          icon="search"
          label="Search & Replace (Cmd/Ctrl+F)"
          active={searchOpen}
          onClick={() => setSearchOpen(!searchOpen)}
          size={17}
        />

        <IconButton
          icon={resolvedTheme === 'dark' ? 'sun' : 'moon'}
          label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
          onClick={toggleTheme}
          size={17}
        />

        <div className="hidden sm:block">
          <IconButton
            icon="keyboard"
            label="Keyboard shortcuts (?)"
            onClick={() => setShortcutsOpen(true)}
            size={17}
          />
        </div>

        <PillButton variant="primary" size="sm" icon="download" onClick={onOpenExport} className="ml-0.5">
          <span className="hidden sm:inline">Export</span>
        </PillButton>
      </div>
      <UndoHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </header>
  );
};
