import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import { Icon } from '../components/Icon';
import { PillButton, SPRING_CONFIG } from '../components/AppleUI';
import { useAppStore } from '../store/useAppStore';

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
    const buf = new Uint8Array(await file.arrayBuffer());
    await openPdfFile(buf, file.name);
  };

  return (
    <div
      className="relative flex min-h-full w-full flex-col items-center justify-center px-6 py-12 select-none"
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
      <div className="fixed top-4 right-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
          className="glass-surface flex h-9 w-9 items-center justify-center rounded-full focus-ring cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={17} />
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{
          opacity: 1,
          scale: dragging ? 1.015 : 1,
          y: 0,
        }}
        transition={SPRING_CONFIG}
        className="glass-surface flex w-full max-w-[440px] flex-col items-center rounded-[24px] px-8 py-12 text-center transition-colors"
        style={{
          borderColor: dragging ? 'var(--accent)' : 'var(--hairline)',
          borderWidth: dragging ? '1.5px' : '0.5px',
          boxShadow: dragging ? '0 0 0 6px var(--accent-soft), var(--shadow-glass)' : undefined,
        }}
      >
        <div
          className="mb-5 flex h-14 w-14 items-center justify-center rounded-[16px]"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <Icon name="pages" size={26} />
        </div>

        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Drop a PDF to begin
        </h1>
        <p className="mt-2 text-[14px]" style={{ color: 'var(--text-secondary)' }}>
          Private &amp; offline. Files stay on your device.
        </p>

        <div className="mt-7 flex flex-col items-center gap-3">
          <PillButton
            variant="primary"
            size="lg"
            icon="upload"
            disabled={isLoading}
            onClick={() => inputRef.current?.click()}
          >
            {isLoading ? 'Opening…' : 'Open File'}
          </PillButton>
          <button
            type="button"
            disabled={isLoading}
            onClick={async () => {
              const blank = await PDFDocument.create();
              blank.addPage([612, 792]);
              const bytes = new Uint8Array(await blank.save());
              await openPdfFile(bytes, 'untitled.pdf');
            }}
            className="text-[12.5px] font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            or start with a blank document
          </button>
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
            className="mt-5 flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px]"
            style={{ backgroundColor: 'rgba(255,59,48,0.12)', color: 'var(--danger)' }}
          >
            <Icon name="warning" size={15} />
            <span>{errorMessage}</span>
          </div>
        )}
      </motion.div>

      {pendingRestore && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING_CONFIG}
          className="glass-surface mt-5 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-[13px]"
        >
          <span style={{ color: 'var(--text-secondary)' }}>
            Restore <strong style={{ color: 'var(--text-primary)' }}>{pendingRestore.fileName}</strong>?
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
    </div>
  );
};
