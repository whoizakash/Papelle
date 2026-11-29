import React, { useState } from 'react';
import { PillButton } from '../../components/AppleUI';
import { runLocalOcrOnPage } from '../../engine/ocrClient';
import { mupdfClient } from '../../engine/mupdfClient';
import { useAppStore } from '../../store/useAppStore';
import { DocumentToolsModals } from './DocumentToolsModals';

interface MoreToolsContextualBarProps {
  onJumpToPage: (pageIndex: number) => void;
  externalModal?: string | null;
  onClearExternalModal?: () => void;
}

export const MoreToolsContextualBar: React.FC<MoreToolsContextualBarProps> = ({
  onJumpToPage,
  externalModal,
  onClearExternalModal,
}) => {
  const [modal, setModal] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);

  const pdfDoc = useAppStore((s) => s.pdfDoc);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const currentPage = useAppStore((s) => s.currentPage);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const setOcrBlocksForPage = useAppStore((s) => s.setOcrBlocksForPage);
  const setActiveTool = useAppStore((s) => s.setActiveTool);
  const clearLocalData = useAppStore((s) => s.clearLocalData);
  const showToast = useAppStore((s) => s.showToast);

  const activeModal = externalModal ?? modal;

  const handleOcr = async () => {
    if (!pdfDoc || !pdfBytes || ocrBusy) return;
    const meta = pagesMeta[currentPage];
    if (!meta) return;
    setOcrBusy(true);
    showToast(`Running local OCR on page ${currentPage + 1}…`);
    try {
      const { blocks, searchablePdfBytes } = await runLocalOcrOnPage(
        pdfDoc,
        pdfBytes,
        currentPage,
        meta.widthPt,
        meta.heightPt
      );
      await applyDocumentEdit(`OCR page ${currentPage + 1}`, searchablePdfBytes);
      setOcrBlocksForPage(currentPage, blocks);
      setActiveTool('edit-text');
      showToast(`OCR complete (${blocks.length} text block(s)) — click text to edit`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'OCR failed');
    } finally {
      setOcrBusy(false);
    }
  };

  const handleFlatten = async () => {
    if (!pdfBytes) return;
    const next = await mupdfClient.flatten(pdfBytes, true, true);
    await applyDocumentEdit('Flatten annotations & forms', next);
    showToast('Flattened annotations and form fields');
  };

  return (
    <>
      <div
        className="glass-surface hairline-b no-print flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px]"
        role="region"
        aria-label="Document tools"
      >
        <PillButton size="sm" icon="ocr" disabled={ocrBusy} onClick={() => void handleOcr()}>
          {ocrBusy ? 'Running OCR…' : 'OCR Page'}
        </PillButton>
        <PillButton size="sm" icon="forms" onClick={() => setModal('forms')}>
          Forms
        </PillButton>
        <PillButton size="sm" icon="watermark" onClick={() => setModal('watermark')}>
          Watermark
        </PillButton>
        <PillButton size="sm" icon="compress" onClick={() => setModal('compress')}>
          Compress
        </PillButton>
        <PillButton size="sm" icon="lock" onClick={() => setModal('encrypt')}>
          Protect
        </PillButton>
        <PillButton size="sm" icon="info" onClick={() => setModal('metadata')}>
          Metadata
        </PillButton>
        <PillButton size="sm" icon="layers" onClick={() => void handleFlatten()}>
          Flatten
        </PillButton>
        <PillButton size="sm" icon="bookmark" onClick={() => setModal('outline')}>
          Outline
        </PillButton>
        <PillButton size="sm" icon="image" onClick={() => setModal('images')}>
          PDF ↔ Images
        </PillButton>
        <PillButton size="sm" icon="diff" onClick={() => setModal('diff')}>
          Compare
        </PillButton>
        <PillButton
          size="sm"
          icon="trash"
          onClick={() => void clearLocalData()}
          style={{ color: 'var(--danger)' }}
        >
          Clear Local Data
        </PillButton>
      </div>

      <DocumentToolsModals
        activeModal={activeModal}
        onClose={() => {
          setModal(null);
          onClearExternalModal?.();
        }}
        onJumpToPage={onJumpToPage}
      />
    </>
  );
};
