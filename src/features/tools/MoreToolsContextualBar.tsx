import React, { useState } from 'react';
import { PillButton } from '../../components/AppleUI';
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

  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const clearLocalData = useAppStore((s) => s.clearLocalData);
  const showToast = useAppStore((s) => s.showToast);

  const activeModal = externalModal ?? modal;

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
