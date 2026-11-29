import React, { useRef, useState } from 'react';
import { IconButton, PillButton, SegmentedControl } from '../components/AppleUI';
import { useAppStore } from '../store/useAppStore';
import type { MainTool } from '../types/folio';
import { UndoHistoryModal } from './UndoHistoryModal';

interface ToolbarProps {
  onOpenExport: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
}

const TOOL_OPTIONS: Array<{ value: MainTool; label: string; icon: 'cursor' | 'text-cursor' | 'pencil' | 'pages' | 'ellipsis' }> = [
  { value: 'select', label: 'Select', icon: 'cursor' },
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
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const setShortcutsOpen = useAppStore((s) => s.setShortcutsOpen);
  const searchOpen = useAppStore((s) => s.searchOpen);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const openPdfFile = useAppStore((s) => s.openPdfFile);

  const handleOpenFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const f = files[0];
    const bytes = new Uint8Array(await f.arrayBuffer());
    await openPdfFile(bytes, f.name);
  };

  return (
    <header
      className="glass-surface hairline-b no-print relative z-30 flex md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] h-[54px] shrink-0 items-center justify-between gap-2 px-3 sm:px-4"
      role="toolbar"
      aria-label="Document Toolbar"
    >
      {/* Left: Sidebar & File */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <IconButton
          icon="sidebar"
          label="Toggle page thumbnails"
          active={sidebarOpen}
          onClick={() => setSidebarOpen(!sidebarOpen)}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Open another PDF (Cmd/Ctrl+O)"
          className="flex min-w-[64px] max-w-[130px] lg:max-w-[210px] items-center gap-1.5 rounded-full px-2 py-1 text-left transition-colors hover:bg-[var(--bg-control)] focus-ring cursor-pointer"
        >
          <span className="truncate text-[13.5px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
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
      <div className="flex min-w-0 items-center justify-end gap-1">
        <div className="flex items-center gap-0.5 mr-0.5 sm:mr-1">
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
              className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums cursor-pointer focus-ring"
              style={{
                backgroundColor: 'var(--bg-control)',
                border: '0.5px solid var(--hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>History</span>
              <span>({undoStack.length})</span>
            </button>
          )}
        </div>

        <div
          className="hidden lg:flex items-center rounded-full px-1 py-0.5"
          style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
        >
          <IconButton
            icon="zoom-out"
            label="Zoom out"
            onClick={() => setZoom(scale - 0.15, 'custom')}
            size={15}
          />
          <button
            type="button"
            onClick={onFitWidth}
            onDoubleClick={onFitPage}
            title="Click to Fit Width, double-click to Fit Page"
            className="min-w-[50px] px-1 text-center text-[12px] font-medium tabular-nums focus-ring cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            {Math.round(scale * 100)}%
          </button>
          <IconButton
            icon="zoom-in"
            label="Zoom in"
            onClick={() => setZoom(scale + 0.15, 'custom')}
            size={15}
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

        <PillButton variant="primary" size="sm" icon="download" onClick={onOpenExport} className="ml-1">
          <span className="hidden sm:inline">Export</span>
        </PillButton>
      </div>
      <UndoHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </header>
  );
};
