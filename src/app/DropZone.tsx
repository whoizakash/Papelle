import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import { Icon, type IconName } from '../components/Icon';
import { PillButton } from '../components/AppleUI';
import { MAX_PDF_BYTES } from '../engine/fileValidation';
import { useAppStore } from '../store/useAppStore';

type QuickMode = 'annotate' | 'organize' | 'sign';

const QUICK_MODES: Array<{
  id: QuickMode;
  label: string;
  icon: IconName;
  subtitle: string;
}> = [
  {
    id: 'annotate',
    label: 'Edit & Annotate',
    icon: 'pencil',
    subtitle: 'Edit existing PDF text in place, highlight passages, and mark up pages locally',
  },
  {
    id: 'organize',
    label: 'Merge & Reorder',
    icon: 'pages',
    subtitle: 'Combine files, extract sheets, rotate, and reorder pages on your device',
  },
  {
    id: 'sign',
    label: 'Fill & Sign',
    icon: 'signature',
    subtitle: 'Complete interactive form fields and place signatures without uploading',
  },
];

const FOLIO_LINES = [
  { label: '1', text: 'Master Services Agreement' },
  { label: '2', text: 'Payable within 15 business days of receipt' },
  { label: '3', text: 'Client signature & date verified locally' },
];

export const DropZone: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [quickMode, setQuickMode] = useState<QuickMode>('annotate');

  const openPdfFile = useAppStore((s) => s.openPdfFile);
  const isLoading = useAppStore((s) => s.isLoading);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const pendingRestore = useAppStore((s) => s.pendingRestore);
  const restoreSavedSession = useAppStore((s) => s.restoreSavedSession);
  const dismissSavedSession = useAppStore((s) => s.dismissSavedSession);
  const clearLocalData = useAppStore((s) => s.clearLocalData);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);

  const applySelectedQuickMode = () => {
    const state = useAppStore.getState();
    if (quickMode === 'organize') {
      state.setActiveTool('pages');
    } else if (quickMode === 'sign') {
      state.setActiveTool('annotate');
      state.setAnnotateSubTool('signature');
    } else {
      state.setActiveTool('edit-text');
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      useAppStore.setState({ errorMessage: 'Please choose a PDF file (.pdf)' });
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      useAppStore.setState({ errorMessage: 'PDF file exceeds the 150 MB size limit' });
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    await openPdfFile(buf, file.name);
    applySelectedQuickMode();
  };

  const handleBlankDocument = async () => {
    const blank = await PDFDocument.create();
    blank.addPage([612, 792]);
    const bytes = new Uint8Array(await blank.save());
    await openPdfFile(bytes, 'untitled.pdf');
    applySelectedQuickMode();
  };

  const activeModeMeta = QUICK_MODES.find((m) => m.id === quickMode) ?? QUICK_MODES[0];

  return (
    <div
      className="h-full w-full overflow-y-auto select-none transition-colors duration-150"
      style={{ backgroundColor: 'var(--bg-home)', color: 'var(--home-text)' }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      <div className="mx-auto flex min-h-full max-w-[1160px] flex-col justify-between px-6 py-6 md:px-8">
        {/* Quiet Top Navigation */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--home-text)' }}
            >
              <rect x="4" y="3" width="12" height="15" rx="2" stroke="currentColor" strokeWidth="1.5" />
              <path d="M8 18V20C8 20.55 8.45 21 9 21H19C19.55 21 20 20.55 20 20V8L16 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-[16px] font-medium tracking-[-0.01em]" style={{ color: 'var(--home-text)' }}>
              Papelle
            </span>
          </div>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
            {QUICK_MODES.map((m) => {
              const selected = quickMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setQuickMode(m.id)}
                  className="text-[14px] font-normal transition-colors duration-150 cursor-pointer focus-ring rounded-[6px] px-2 py-1"
                  style={{ color: selected ? 'var(--home-text)' : 'var(--home-text-secondary)' }}
                >
                  {m.id === 'annotate' ? 'Workspace' : m.id === 'organize' ? 'Organize' : 'Sign'}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-4">
            <span
              className="hidden sm:inline-flex items-center gap-2 text-[13px]"
              style={{ color: 'var(--home-text-muted)' }}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--success)' }}
              />
              <span>Local only</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] transition-colors duration-150 hover:bg-[var(--home-raised)] focus-ring cursor-pointer"
              style={{
                backgroundColor: 'var(--home-card)',
                border: '1px solid var(--home-hairline)',
                color: 'var(--home-text-secondary)',
              }}
            >
              <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
          </div>
        </header>

        {/* Main Asymmetric Hero Stage */}
        <main className="py-12 md:py-16">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12"
          >
            {/* Left Column: Product Copy, Mode Tabs, Actions */}
            <div className="flex flex-col items-start gap-6">
              {/* Quiet Task Mode Switcher */}
              <div
                className="inline-flex flex-wrap items-center gap-1 rounded-[8px] p-1"
                role="group"
                aria-label="Workspace mode"
                style={{
                  backgroundColor: 'var(--home-raised)',
                  border: '1px solid var(--home-hairline)',
                }}
              >
                {QUICK_MODES.map((m) => {
                  const selected = quickMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setQuickMode(m.id)}
                      className="inline-flex items-center gap-2 rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition-colors duration-150 focus-ring cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--home-card)' : 'transparent',
                        color: selected ? 'var(--home-text)' : 'var(--home-text-secondary)',
                        border: selected ? '1px solid var(--home-hairline-strong)' : '1px solid transparent',
                      }}
                    >
                      <Icon name={m.icon} size={15} />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-3">
                <h1
                  className="text-[36px] font-medium leading-[1.06] tracking-[-0.025em] md:text-[52px]"
                  style={{ color: 'var(--home-text)' }}
                >
                  Drop a PDF to begin
                </h1>
                <p
                  className="max-w-[34rem] text-[16px] font-normal leading-[24px]"
                  style={{ color: 'var(--home-text-secondary)' }}
                >
                  {activeModeMeta.subtitle}
                </p>
              </div>

              {/* Action Row: Single Primary + Single Secondary + Keycap */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[8px] px-5 py-2.5 text-[14px] font-medium transition-opacity duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-40 focus-ring cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--on-accent)',
                  }}
                >
                  <Icon name="upload" size={16} />
                  <span>{isLoading ? 'Opening…' : 'Open PDF'}</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void handleBlankDocument()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[8px] px-4 py-2.5 text-[14px] font-medium transition-colors duration-150 hover:bg-[var(--home-raised)] active:scale-[0.98] disabled:opacity-40 focus-ring cursor-pointer"
                  style={{
                    backgroundColor: 'var(--home-card)',
                    color: 'var(--home-text)',
                    border: '1px solid var(--home-hairline-strong)',
                  }}
                >
                  <span>Start blank document</span>
                </button>

                <kbd
                  className="font-mono-tech hidden sm:inline-flex h-7 items-center rounded-[4px] px-2 text-[12px]"
                  style={{
                    backgroundColor: 'var(--home-raised)',
                    border: '1px solid var(--home-hairline)',
                    color: 'var(--home-text-muted)',
                  }}
                  title="Shortcut: Cmd/Ctrl+O"
                >
                  ⌘O
                </kbd>
              </div>

              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-[8px] px-3.5 py-2 text-[13px]"
                  style={{
                    backgroundColor: 'rgba(186, 26, 26, 0.1)',
                    border: '1px solid var(--danger)',
                    color: 'var(--danger)',
                  }}
                >
                  <Icon name="warning" size={15} />
                  <span>{errorMessage}</span>
                </div>
              )}

              {pendingRestore && (
                <div
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-[12px] px-4 py-3 text-[13px]"
                  style={{
                    backgroundColor: 'var(--home-card)',
                    border: '1px solid var(--home-hairline)',
                  }}
                >
                  <span style={{ color: 'var(--home-text-secondary)' }}>
                    Restore <strong style={{ color: 'var(--home-text)', fontWeight: 500 }}>{pendingRestore.fileName}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <PillButton variant="primary" size="sm" onClick={() => void restoreSavedSession()} className="rounded-[6px]">
                      Restore
                    </PillButton>
                    <PillButton variant="ghost" size="sm" onClick={() => void dismissSavedSession()} className="rounded-[6px]">
                      Dismiss
                    </PillButton>
                    <PillButton
                      variant="ghost"
                      size="sm"
                      onClick={() => void clearLocalData()}
                      className="rounded-[6px]"
                      style={{ color: 'var(--danger)' }}
                    >
                      Clear local data
                    </PillButton>
                  </div>
                </div>
              )}

              {/* Quiet Inline Capabilities — single column-aligned spec strip */}
              <section
                id="capabilities"
                aria-label="Core capabilities"
                className="grid w-full grid-cols-1 gap-4 pt-4 sm:grid-cols-3"
                style={{ borderTop: '1px solid var(--home-hairline)' }}
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Icon name="highlight" size={16} className="text-[var(--home-text-secondary)]" />
                    <h2 className="text-[14px] font-medium" style={{ color: 'var(--home-text)' }}>
                      Annotate &amp; edit
                    </h2>
                  </div>
                  <p className="text-[13px] leading-[19px]" style={{ color: 'var(--home-text-muted)' }}>
                    Edit text in place and mark up pages
                  </p>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Icon name="pages" size={16} className="text-[var(--home-text-secondary)]" />
                    <h2 className="text-[14px] font-medium" style={{ color: 'var(--home-text)' }}>
                      Merge &amp; split
                    </h2>
                  </div>
                  <p className="text-[13px] leading-[19px]" style={{ color: 'var(--home-text-muted)' }}>
                    Combine files or reorder sheets
                  </p>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Icon name="signature" size={16} className="text-[var(--home-text-secondary)]" />
                    <h2 className="text-[14px] font-medium" style={{ color: 'var(--home-text)' }}>
                      Fill &amp; sign
                    </h2>
                  </div>
                  <p className="text-[13px] leading-[19px]" style={{ color: 'var(--home-text-muted)' }}>
                    Complete fields and place signatures
                  </p>
                </div>
              </section>
            </div>

            {/* Right Column: Tactile Paper Folio Dropzone Specimen */}
            <article
              id="dropzone-card"
              onClick={() => !isLoading && inputRef.current?.click()}
              className="relative cursor-pointer rounded-[14px] p-2 transition-colors duration-150"
              style={{
                backgroundColor: 'var(--home-card)',
                border: dragging ? '1px solid var(--accent)' : '1px solid var(--home-hairline)',
              }}
            >
              {/* Signature Registration Marks */}
              <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3 h-2.5 w-2.5 border-t border-l" style={{ borderColor: 'var(--home-text-muted)' }} />
              <span aria-hidden="true" className="pointer-events-none absolute top-3 right-3 h-2.5 w-2.5 border-t border-r" style={{ borderColor: 'var(--home-text-muted)' }} />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 h-2.5 w-2.5 border-b border-l" style={{ borderColor: 'var(--home-text-muted)' }} />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-3 right-3 h-2.5 w-2.5 border-b border-r" style={{ borderColor: 'var(--home-text-muted)' }} />

              <div
                className="flex flex-col gap-5 rounded-[6px] border border-dashed p-6 transition-colors duration-150 md:p-8"
                style={{
                  backgroundColor: dragging ? 'var(--accent-soft)' : 'var(--bg-home)',
                  borderColor: dragging ? 'var(--accent)' : 'var(--home-hairline-strong)',
                }}
              >
                {/* Specimen Toolbar Header */}
                <div
                  className="flex items-center justify-between pb-3"
                  style={{ borderBottom: '1px solid var(--home-hairline)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tech text-[12px]" style={{ color: 'var(--home-text-secondary)' }}>
                      agreement_q4.pdf
                    </span>
                  </div>
                  <span className="font-mono-tech text-[12px]" style={{ color: 'var(--home-text-muted)' }}>
                    4 pages · 100%
                  </span>
                </div>

                {/* Tactile Paper Page Specimen */}
                <div
                  className="flex flex-col gap-4 rounded-[6px] p-5"
                  style={{
                    backgroundColor: 'var(--home-card)',
                    border: '1px solid var(--home-hairline)',
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] font-medium" style={{ color: 'var(--home-text)' }}>
                      Master Services Agreement
                    </span>
                    <span className="font-mono-tech text-[12px]" style={{ color: 'var(--home-text-muted)' }}>
                      p. 1
                    </span>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {FOLIO_LINES.map((row, idx) => (
                      <div key={row.label} className="flex items-center gap-3">
                        <span className="font-mono-tech w-5 shrink-0 text-[11px]" style={{ color: 'var(--home-text-muted)' }}>
                          {row.label}
                        </span>
                        <div
                          className="flex-1 truncate rounded-[4px] px-2.5 py-1.5 text-[13px]"
                          style={
                            idx === 1
                              ? {
                                  backgroundColor: 'var(--accent-soft)',
                                  border: '1px dashed var(--accent)',
                                  color: 'var(--home-text)',
                                }
                              : {
                                  backgroundColor: 'var(--home-raised)',
                                  color: 'var(--home-text-secondary)',
                                }
                          }
                        >
                          {row.text}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className="mt-1 flex items-center justify-between pt-3"
                    style={{ borderTop: '1px solid var(--home-hairline)' }}
                  >
                    <span className="text-[12px]" style={{ color: 'var(--home-text-muted)' }}>
                      Signature block
                    </span>
                    <span className="font-mono-tech text-[12px]" style={{ color: 'var(--home-text-secondary)' }}>
                      2026-12-03
                    </span>
                  </div>
                </div>

                {/* Drop Prompt Footer */}
                <div className="flex items-center justify-between text-[13px]" style={{ color: 'var(--home-text-secondary)' }}>
                  <span>{dragging ? 'Release to open in workspace' : 'Drop any .pdf anywhere on this sheet'}</span>
                  <Icon
                    name="upload"
                    size={16}
                    className={dragging ? 'text-[var(--accent)]' : 'text-[var(--home-text-muted)]'}
                  />
                </div>
              </div>
            </article>
          </motion.div>
        </main>

        {/* Minimal Footer */}
        <footer
          className="flex flex-col items-center justify-between gap-2 pt-4 sm:flex-row"
          style={{ borderTop: '1px solid var(--home-hairline)' }}
        >
          <p className="text-[13px]" style={{ color: 'var(--home-text-secondary)' }}>
            Papelle runs entirely in your browser — zero uploads, zero tracking
          </p>
          <span className="font-mono-tech text-[12px]" style={{ color: 'var(--home-text-muted)' }}>
            {isLoading ? 'Loading PDF' : 'Ready · Offline'}
          </span>
        </footer>
      </div>
    </div>
  );
};
