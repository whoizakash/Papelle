import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Icon } from '../components/Icon';
import { PillButton, SPRING_CONFIG } from '../components/AppleUI';
import { MAX_PDF_BYTES } from '../engine/fileValidation';
import { useAppStore } from '../store/useAppStore';

async function buildSampleAgreementPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const sections = [
    {
      title: '1. Scope of Local Processing',
      body: 'All document reviews, text edits, redactions, and signature placements occur locally inside your browser.',
    },
    {
      title: '2. Payment & Delivery Schedule',
      body: 'Invoices are issued upon milestone sign-off and payable within 15 business days of receipt via ACH transfer.',
    },
    {
      title: '3. Confidentiality & Retention',
      body: 'Files remain strictly on client-controlled hardware with zero server uploads or external telemetry.',
    },
    {
      title: '4. Signatures & Execution',
      body: 'Authorized representatives may fill fields, annotate clauses, and place signatures directly below.',
    },
  ];

  sections.forEach((sec, idx) => {
    const page = doc.addPage([612, 792]);
    page.drawText(`AGREEMENT · REF 2026-Q4`, {
      x: 56,
      y: 736,
      size: 9,
      font,
      color: rgb(0.42, 0.44, 0.48),
    });
    page.drawText(`Page ${idx + 1} of ${sections.length}`, {
      x: 492,
      y: 736,
      size: 9,
      font,
      color: rgb(0.42, 0.44, 0.48),
    });
    if (idx === 0) {
      page.drawText('Master Services & Data Processing Agreement', {
        x: 56,
        y: 696,
        size: 19,
        font: bold,
        color: rgb(0.11, 0.11, 0.12),
      });
    }
    page.drawText(sec.title, {
      x: 56,
      y: idx === 0 ? 644 : 696,
      size: 13,
      font: bold,
      color: rgb(0.11, 0.11, 0.12),
    });
    page.drawText(sec.body, {
      x: 56,
      y: idx === 0 ? 620 : 672,
      size: 11,
      font,
      color: rgb(0.25, 0.25, 0.28),
      maxWidth: 500,
      lineHeight: 16,
    });
  });

  return new Uint8Array(await doc.save());
}

export const DropZone: React.FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openPdfFile = useAppStore((s) => s.openPdfFile);
  const isLoading = useAppStore((s) => s.isLoading);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const pendingRestore = useAppStore((s) => s.pendingRestore);
  const restoreSavedSession = useAppStore((s) => s.restoreSavedSession);
  const dismissSavedSession = useAppStore((s) => s.dismissSavedSession);
  const clearLocalData = useAppStore((s) => s.clearLocalData);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      useAppStore.setState({ errorMessage: 'Please choose a PDF file (.pdf).' });
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      useAppStore.setState({ errorMessage: 'PDF file exceeds the 150 MB size limit.' });
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    await openPdfFile(buf, file.name);
  };

  const handleBlankDocument = async () => {
    const blank = await PDFDocument.create();
    blank.addPage([612, 792]);
    const bytes = new Uint8Array(await blank.save());
    await openPdfFile(bytes, 'untitled.pdf');
  };

  const handleSampleAgreement = async () => {
    const bytes = await buildSampleAgreementPdf();
    await openPdfFile(bytes, 'sample-agreement.pdf');
  };

  return (
    <div
      className="h-full w-full overflow-y-auto select-none transition-colors duration-100"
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
      <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-between px-4 py-6 md:px-6">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-[2px]"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <Icon name="pages" size={17} />
            </div>
            <span className="text-[16px] font-semibold tracking-[-0.01em]" style={{ color: 'var(--home-text)' }}>
              Papelle
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1"
              style={{
                backgroundColor: 'var(--home-card)',
                border: '1px solid var(--home-hairline)',
              }}
            >
              <Icon name="lock" size={13} className="text-[var(--accent)]" />
              <span
                className="font-mono-tech text-[11.5px] tracking-[0.03em]"
                style={{ color: 'var(--home-text-secondary)' }}
              >
                LOCAL ONLY
              </span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[2px] transition-colors duration-100 hover:bg-[var(--home-raised)] focus-ring cursor-pointer"
              style={{
                backgroundColor: 'var(--home-card)',
                border: '1px solid var(--home-hairline)',
                color: 'var(--home-text)',
              }}
            >
              <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={17} />
            </button>
          </div>
        </header>

        {/* Centered Dropzone Card + Capabilities */}
        <main className="flex flex-col items-center justify-center gap-6 py-10 md:py-12">
          <motion.article
            id="dropzone-card"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_CONFIG}
            className="w-full max-w-xl rounded-[4px] p-4 transition-colors duration-100 md:p-6"
            style={{
              backgroundColor: 'var(--home-card)',
              border: '1px solid var(--home-hairline)',
            }}
          >
            <div
              className="flex flex-col items-center rounded-[2px] border border-dashed px-6 py-10 text-center transition-colors duration-100 md:py-12"
              style={{
                backgroundColor: dragging ? 'var(--accent-soft)' : 'var(--bg-home)',
                borderColor: dragging ? 'var(--accent)' : 'var(--home-hairline-strong)',
              }}
            >
              <div
                className="mb-4 flex h-12 w-12 items-center justify-center rounded-[2px]"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Icon name="pages" size={22} />
              </div>

              <h1
                className="text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] md:text-[42px]"
                style={{ color: 'var(--home-text)' }}
              >
                Drop a PDF to begin
              </h1>
              <p
                className="mt-2 max-w-prose text-[15px] leading-[22px]"
                style={{ color: 'var(--home-text-secondary)' }}
              >
                Private &amp; offline. Files stay on your device.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <PillButton
                  variant="primary"
                  size="lg"
                  icon="upload"
                  disabled={isLoading}
                  onClick={() => inputRef.current?.click()}
                >
                  {isLoading ? 'Opening…' : 'Open PDF'}
                </PillButton>
                <PillButton
                  variant="secondary"
                  size="lg"
                  disabled={isLoading}
                  onClick={() => void handleBlankDocument()}
                >
                  Start blank document
                </PillButton>
              </div>

              <div className="mt-3 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void handleSampleAgreement()}
                  className="text-[12px] font-medium hover:underline focus-ring rounded-[2px] cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Try sample agreement (4 pages)
                </button>
                <span className="font-mono-tech text-[12px]" style={{ color: 'var(--home-text-secondary)' }}>
                  ⌘O
                </span>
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
                  className="mt-5 flex items-center gap-2 rounded-[2px] px-3.5 py-2 text-[13px]"
                  style={{
                    backgroundColor: 'rgba(186, 26, 26, 0.12)',
                    border: '1px solid var(--danger)',
                    color: 'var(--danger)',
                  }}
                >
                  <Icon name="warning" size={15} />
                  <span>{errorMessage}</span>
                </div>
              )}
            </div>
          </motion.article>

          {pendingRestore && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_CONFIG}
              className="flex w-full max-w-xl flex-wrap items-center justify-between gap-3 rounded-[4px] px-4 py-3 text-[13px]"
              style={{
                backgroundColor: 'var(--home-card)',
                border: '1px solid var(--home-hairline)',
              }}
            >
              <span style={{ color: 'var(--home-text-secondary)' }}>
                Restore <strong style={{ color: 'var(--home-text)' }}>{pendingRestore.fileName}</strong>?
              </span>
              <div className="flex items-center gap-2">
                <PillButton variant="primary" size="sm" onClick={() => void restoreSavedSession()}>
                  Restore
                </PillButton>
                <PillButton variant="ghost" size="sm" onClick={() => void dismissSavedSession()}>
                  Dismiss
                </PillButton>
                <PillButton
                  variant="ghost"
                  size="sm"
                  onClick={() => void clearLocalData()}
                  style={{ color: 'var(--danger)' }}
                >
                  Clear local data
                </PillButton>
              </div>
            </motion.div>
          )}

          {/* Quiet Inline Capability Summary */}
          <section
            id="capabilities"
            aria-label="Core capabilities"
            className="grid w-full max-w-xl grid-cols-1 gap-4 pt-2 sm:grid-cols-3"
          >
            <div className="flex items-start gap-2.5">
              <Icon name="highlight" size={17} className="mt-0.5 shrink-0 text-[var(--accent)]" />
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[14px] font-medium" style={{ color: 'var(--home-text)' }}>
                  Annotate &amp; edit
                </h2>
                <p className="text-[13px] leading-[19px]" style={{ color: 'var(--home-text-secondary)' }}>
                  Highlight text, add notes, and mark up pages.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Icon name="pages" size={17} className="mt-0.5 shrink-0 text-[var(--accent)]" />
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[14px] font-medium" style={{ color: 'var(--home-text)' }}>
                  Merge &amp; split
                </h2>
                <p className="text-[13px] leading-[19px]" style={{ color: 'var(--home-text-secondary)' }}>
                  Combine files, extract sheets, or reorder pages.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Icon name="signature" size={17} className="mt-0.5 shrink-0 text-[var(--accent)]" />
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[14px] font-medium" style={{ color: 'var(--home-text)' }}>
                  Fill &amp; sign
                </h2>
                <p className="text-[13px] leading-[19px]" style={{ color: 'var(--home-text-secondary)' }}>
                  Complete form fields and place crisp signatures.
                </p>
              </div>
            </div>
          </section>
        </main>

        {/* Minimal Footer */}
        <footer
          className="flex flex-col items-center justify-between gap-2 pt-4 sm:flex-row"
          style={{ borderTop: '1px solid var(--home-hairline)' }}
        >
          <p className="text-[13px]" style={{ color: 'var(--home-text-secondary)' }}>
            Papelle runs entirely in your browser. Zero uploads, zero tracking.
          </p>
          <span
            className="font-mono-tech text-[12px] tracking-[0.03em]"
            style={{ color: 'var(--home-text-secondary)' }}
          >
            {isLoading ? 'LOADING · PDF' : 'READY · OFFLINE'}
          </span>
        </footer>
      </div>
    </div>
  );
};
