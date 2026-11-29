import React, { useState } from 'react';
import { PillButton } from '../../components/AppleUI';
import { mupdfClient } from '../../engine/mupdfClient';
import { useAppStore } from '../../store/useAppStore';
import { computeDeletedIndices, computeDuplicatedIndices } from './pageOps';
import { CropResizeModal, HeaderFooterModal, MergeModal, SplitModal } from './PagesModals';

export const PagesContextualBar: React.FC = () => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const selectedPages = useAppStore((s) => s.selectedPages);
  const currentPage = useAppStore((s) => s.currentPage);
  const fileName = useAppStore((s) => s.fileName);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [mergeOpen, setMergeOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [hfOpen, setHfOpen] = useState(false);

  if (!pdfBytes) return null;
  const targets = selectedPages.length > 0 ? selectedPages : [currentPage];

  const handleRotate = async (deg: number) => {
    const next = await mupdfClient.rotatePages(pdfBytes, targets, deg);
    await applyDocumentEdit(`Rotate ${targets.length} page(s)`, next);
  };

  const handleDuplicate = async () => {
    const order = computeDuplicatedIndices(pagesMeta.length, targets);
    const next = await mupdfClient.rearrangePages(pdfBytes, order);
    await applyDocumentEdit(`Duplicate ${targets.length} page(s)`, next);
  };

  const handleDelete = async () => {
    const remaining = computeDeletedIndices(pagesMeta.length, targets);
    if (remaining.length === 0) {
      showToast('A PDF must keep at least one page');
      return;
    }
    const next = await mupdfClient.rearrangePages(pdfBytes, remaining);
    await applyDocumentEdit(`Delete ${targets.length} page(s)`, next);
  };

  const handleInsertBlank = async () => {
    const refMeta = pagesMeta[currentPage] ?? { widthPt: 612, heightPt: 792 };
    const next = await mupdfClient.insertBlankPage(pdfBytes, currentPage, refMeta.widthPt, refMeta.heightPt);
    await applyDocumentEdit('Insert blank page', next);
    showToast(`Inserted blank page after page ${currentPage + 1}`);
  };

  const handleExtract = async () => {
    const extracted = await mupdfClient.extractPages(pdfBytes, targets);
    const blob = new Blob([new Uint8Array(extracted)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName.replace(/\.pdf$/i, '')}-extracted.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Extracted ${targets.length} page(s)`);
  };

  return (
    <>
      <div
        className="glass-surface hairline-b no-print flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px]"
        role="region"
        aria-label="Page tools"
      >
        <PillButton size="sm" icon="rotate-ccw" onClick={() => void handleRotate(-90)}>
          Rotate Left
        </PillButton>
        <PillButton size="sm" icon="rotate-cw" onClick={() => void handleRotate(90)}>
          Rotate Right
        </PillButton>
        <PillButton size="sm" icon="duplicate" onClick={() => void handleDuplicate()}>
          Duplicate
        </PillButton>
        <PillButton size="sm" icon="plus" onClick={() => void handleInsertBlank()}>
          Blank Page
        </PillButton>
        <PillButton
          size="sm"
          icon="trash"
          disabled={pagesMeta.length - targets.length < 1}
          onClick={() => void handleDelete()}
          style={{ color: 'var(--danger)' }}
        >
          Delete
        </PillButton>
        <span className="mx-1 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />
        <PillButton size="sm" icon="download" onClick={() => void handleExtract()}>
          Extract ({targets.length})
        </PillButton>
        <PillButton size="sm" icon="crop" onClick={() => setCropOpen(true)}>
          Crop / Resize
        </PillButton>
        <PillButton size="sm" icon="hash" onClick={() => setHfOpen(true)}>
          Numbers / Bates
        </PillButton>
        <PillButton size="sm" icon="merge" onClick={() => setMergeOpen(true)}>
          Merge / Insert
        </PillButton>
        <PillButton size="sm" icon="split" onClick={() => setSplitOpen(true)}>
          Split
        </PillButton>
      </div>

      <MergeModal open={mergeOpen} onClose={() => setMergeOpen(false)} />
      <SplitModal open={splitOpen} onClose={() => setSplitOpen(false)} />
      <CropResizeModal open={cropOpen} onClose={() => setCropOpen(false)} />
      <HeaderFooterModal open={hfOpen} onClose={() => setHfOpen(false)} />
    </>
  );
};
