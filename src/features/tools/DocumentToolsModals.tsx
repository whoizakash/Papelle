import React, { useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { zipSync } from 'fflate';
import { ModalSheet, PillButton, SegmentedControl, Slider } from '../../components/AppleUI';
import { mupdfClient } from '../../engine/mupdfClient';
import { renderPdfJsPage } from '../../engine/pdfjsClient';
import { hexToRgbColor } from '../../engine/textEditor';
import {
  decodeImageDataUrl,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  triggerSafeBlobDownload,
  validateImageBytes,
  validatePdfInput,
} from '../../engine/fileValidation';
import { imageBytesToPdfBytes } from '../pages/pageOps';
import { useAppStore } from '../../store/useAppStore';

interface ToolModalProps {
  activeModal: string | null;
  onClose: () => void;
  onJumpToPage: (pageIndex: number) => void;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const DocumentToolsModals: React.FC<ToolModalProps> = ({
  activeModal,
  onClose,
  onJumpToPage,
}) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const pdfDoc = useAppStore((s) => s.pdfDoc);
  const pagesMeta = useAppStore((s) => s.pagesMeta);
  const outline = useAppStore((s) => s.outline);
  const currentPage = useAppStore((s) => s.currentPage);
  const fileName = useAppStore((s) => s.fileName);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const openPdfFile = useAppStore((s) => s.openPdfFile);
  const showToast = useAppStore((s) => s.showToast);

  // Watermark
  const [wmMode, setWmMode] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [wmAngle, setWmAngle] = useState(35);
  const [wmTiled, setWmTiled] = useState(false);
  const [wmColor, setWmColor] = useState('#6E6E73');
  const [wmImgUrl, setWmImgUrl] = useState<string | null>(null);

  // Compress
  const [compPreset, setCompPreset] = useState<'low' | 'medium' | 'high'>('medium');
  const [compPreviewBytes, setCompPreviewBytes] = useState<Uint8Array | null>(null);
  const [compBusy, setCompBusy] = useState(false);

  // Encrypt
  const [userPw, setUserPw] = useState('');
  const [ownerPw, setOwnerPw] = useState('');

  // Metadata
  const [meta, setMeta] = useState<Record<string, string>>({
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
  });

  // Create form field
  const [fieldType, setFieldType] = useState<'text' | 'checkbox' | 'dropdown'>('text');
  const [fieldName, setFieldName] = useState('custom_field');
  const [fieldOptions, setFieldOptions] = useState('Option A, Option B, Option C');

  // Visual Diff
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);
  const [diffResult, setDiffResult] = useState<{ diffPixels: number } | null>(null);

  useEffect(() => {
    if (activeModal === 'metadata' && pdfBytes) {
      void mupdfClient.getMetadata(pdfBytes).then((m) => setMeta(m));
    }
    if (activeModal === 'compress') {
      setCompPreviewBytes(null);
    }
  }, [activeModal, pdfBytes]);

  if (!pdfBytes) return null;

  const applyWatermark = async () => {
    const doc = await PDFDocument.load(pdfBytes);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const pages = doc.getPages();

    let embeddedImg: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
    if (wmMode === 'image' && wmImgUrl) {
      const { bytes } = decodeImageDataUrl(wmImgUrl);
      embeddedImg = await doc.embedPng(bytes);
    }

    for (const p of pages) {
      const { width, height } = p.getSize();
      const positions: Array<[number, number]> = wmTiled
        ? [
            [width * 0.15, height * 0.2],
            [width * 0.55, height * 0.2],
            [width * 0.15, height * 0.55],
            [width * 0.55, height * 0.55],
            [width * 0.35, height * 0.82],
          ]
        : [[width * 0.22, height * 0.45]];

      for (const [x, y] of positions) {
        if (wmMode === 'image' && embeddedImg) {
          p.drawImage(embeddedImg, {
            x,
            y,
            width: 140,
            height: 70,
            opacity: wmOpacity,
            rotate: degrees(wmAngle),
          });
        } else {
          p.drawText(wmText || 'WATERMARK', {
            x,
            y,
            size: wmTiled ? 24 : 42,
            font,
            color: hexToRgbColor(wmColor),
            opacity: wmOpacity,
            rotate: degrees(wmAngle),
          });
        }
      }
    }

    const next = new Uint8Array(await doc.save());
    await applyDocumentEdit('Apply watermark', next);
    onClose();
    showToast('Watermark applied');
  };

  const previewCompress = async () => {
    setCompBusy(true);
    try {
      const out = await mupdfClient.compress(pdfBytes, compPreset);
      setCompPreviewBytes(out);
    } finally {
      setCompBusy(false);
    }
  };

  const applyCompress = async () => {
    const out = compPreviewBytes ?? (await mupdfClient.compress(pdfBytes, compPreset));
    await applyDocumentEdit(`Compress (${compPreset})`, out);
    onClose();
    showToast(`Compressed ${formatBytes(pdfBytes.byteLength)} → ${formatBytes(out.byteLength)}`);
  };

  const handleDownloadEncrypted = async () => {
    if (!userPw) return;
    const enc = await mupdfClient.encrypt(pdfBytes, userPw, ownerPw || userPw);
    const blob = new Blob([new Uint8Array(enc)], { type: 'application/pdf' });
    triggerSafeBlobDownload(blob, `${fileName.replace(/\.pdf$/i, '')}-protected.pdf`, 'protected.pdf');
    onClose();
    showToast('Downloaded AES-256 encrypted PDF');
  };

  const handleSaveMetadata = async () => {
    const next = await mupdfClient.setMetadata(pdfBytes, meta);
    await applyDocumentEdit('Edit metadata', next);
    onClose();
    showToast('Metadata updated');
  };

  const handleStripMetadata = async () => {
    const next = await mupdfClient.stripMetadata(pdfBytes);
    await applyDocumentEdit('Strip metadata', next);
    onClose();
    showToast('Removed all metadata');
  };

  const handleCreateFormField = async () => {
    const doc = await PDFDocument.load(pdfBytes);
    const form = doc.getForm();
    const page = doc.getPages()[currentPage];
    if (!page) return;
    const { height } = page.getSize();
    const name = `${fieldName || 'field'}_${Date.now().toString().slice(-4)}`;

    if (fieldType === 'checkbox') {
      const cb = form.createCheckBox(name);
      cb.addToPage(page, { x: 80, y: height - 160, width: 18, height: 18 });
    } else if (fieldType === 'dropdown') {
      const dd = form.createDropdown(name);
      dd.addOptions(
        fieldOptions
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
      dd.addToPage(page, { x: 80, y: height - 160, width: 180, height: 24 });
    } else {
      const tf = form.createTextField(name);
      tf.addToPage(page, { x: 80, y: height - 160, width: 200, height: 24 });
    }

    const next = new Uint8Array(await doc.save());
    await applyDocumentEdit(`Create ${fieldType} form field`, next);
    onClose();
    showToast(`Added ${fieldType} form field on page ${currentPage + 1}`);
  };

  const handleExportImagesZip = async (fmt: 'png' | 'jpeg') => {
    if (!pdfDoc) return;
    const files: Record<string, Uint8Array> = {};
    const c = document.createElement('canvas');
    for (let i = 0; i < pagesMeta.length; i++) {
      await renderPdfJsPage(pdfDoc, i, 2.0, c, 1);
      const blob = await new Promise<Blob>((res) =>
        c.toBlob((b) => res(b!), fmt === 'png' ? 'image/png' : 'image/jpeg', 0.92)
      );
      files[`page-${String(i + 1).padStart(3, '0')}.${fmt}`] = new Uint8Array(await blob.arrayBuffer());
    }
    const zipBytes = zipSync(files);
    const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
    triggerSafeBlobDownload(blob, `${fileName.replace(/\.pdf$/i, '')}-${fmt}.zip`, `pages-${fmt}.zip`);
    onClose();
    showToast(`Exported ${pagesMeta.length} page(s) as ${fmt.toUpperCase()} ZIP`);
  };

  const handleImagesToPdf = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const docs: Uint8Array[] = [];
    for (const f of Array.from(files)) {
      try {
        if (f.size > MAX_IMAGE_BYTES) {
          throw new Error(`"${f.name}" exceeds the 25 MB image size limit.`);
        }
        const bytes = new Uint8Array(await f.arrayBuffer());
        validateImageBytes(bytes, f.name);
        docs.push(await imageBytesToPdfBytes(bytes, f.name));
      } catch (err) {
        showToast(err instanceof Error ? err.message : `Unsupported image "${f.name}"`);
        return;
      }
    }
    const combined = await mupdfClient.mergeDocuments(docs);
    await openPdfFile(combined, 'images-combined.pdf');
    onClose();
    showToast(`Created PDF from ${files.length} image(s)`);
  };

  const handleCompareFile = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    if (file.size > MAX_PDF_BYTES) {
      showToast('Comparison PDF exceeds 150 MB size limit');
      return;
    }
    const bytesB = new Uint8Array(await file.arrayBuffer());
    try {
      validatePdfInput(bytesB, file.name);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid comparison PDF');
      return;
    }
    const diff = await mupdfClient.renderDiff(pdfBytes, bytesB, currentPage, 1.1);
    setDiffResult({ diffPixels: diff.diffPixels });
    const canvas = diffCanvasRef.current;
    if (canvas) {
      canvas.width = diff.width;
      canvas.height = diff.height;
      const ctx = canvas.getContext('2d')!;
      const imgData = new ImageData(new Uint8ClampedArray(diff.pixels), diff.width, diff.height);
      ctx.putImageData(imgData, 0, 0);
    }
  };

  return (
    <>
      <ModalSheet open={activeModal === 'watermark'} onClose={onClose} title="Watermark" maxWidth="440px">
        <div className="flex flex-col gap-4 text-[13px]">
          <SegmentedControl
            compact
            layoutId="wm-mode"
            ariaLabel="Watermark mode"
            value={wmMode}
            onChange={setWmMode}
            options={[
              { value: 'text', label: 'Text' },
              { value: 'image', label: 'Image' },
            ]}
          />
          {wmMode === 'text' ? (
            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={wmText}
                onChange={(e) => setWmText(e.target.value)}
                placeholder="Watermark text"
                className="rounded-xl px-3 py-2"
                style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
              />
              <label className="flex items-center justify-between">
                <span>Color</span>
                <input type="color" value={wmColor} onChange={(e) => setWmColor(e.target.value)} />
              </label>
            </div>
          ) : (
            <input
              type="file"
              accept="image/png"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > MAX_IMAGE_BYTES) {
                  showToast('Watermark image exceeds 25 MB limit');
                  return;
                }
                const bytes = new Uint8Array(await f.arrayBuffer());
                try {
                  if (validateImageBytes(bytes, f.name) !== 'png') {
                    throw new Error('Watermark image must be a PNG file.');
                  }
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Invalid PNG watermark image');
                  return;
                }
                const r = new FileReader();
                r.onload = () => setWmImgUrl(String(r.result));
                r.readAsDataURL(f);
              }}
            />
          )}
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Opacity ({Math.round(wmOpacity * 100)}%)</span>
            <Slider ariaLabel="Watermark opacity" min={0.05} max={0.9} step={0.05} value={wmOpacity} onChange={setWmOpacity} />
          </label>
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Angle ({wmAngle}°)</span>
            <Slider ariaLabel="Watermark angle" min={-90} max={90} step={5} value={wmAngle} onChange={setWmAngle} />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Tile across page</span>
            <input type="checkbox" checked={wmTiled} onChange={(e) => setWmTiled(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
          </label>
          <div className="flex justify-end gap-2 pt-2 hairline-t">
            <PillButton variant="ghost" onClick={onClose}>Cancel</PillButton>
            <PillButton variant="primary" onClick={() => void applyWatermark()}>Apply</PillButton>
          </div>
        </div>
      </ModalSheet>

      <ModalSheet open={activeModal === 'compress'} onClose={onClose} title="Compress PDF" maxWidth="420px">
        <div className="flex flex-col gap-4 text-[13px]">
          <p style={{ color: 'var(--text-secondary)' }}>
            Current size: <strong style={{ color: 'var(--text-primary)' }}>{formatBytes(pdfBytes.byteLength)}</strong>
          </p>
          <SegmentedControl
            compact
            layoutId="comp-preset"
            ariaLabel="Compression preset"
            value={compPreset}
            onChange={(v) => {
              setCompPreset(v);
              setCompPreviewBytes(null);
            }}
            options={[
              { value: 'low', label: 'Light' },
              { value: 'medium', label: 'Balanced' },
              { value: 'high', label: 'Maximum' },
            ]}
          />
          {compPreviewBytes && (
            <div className="rounded-xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--accent-soft)' }}>
              Estimated size: <strong>{formatBytes(compPreviewBytes.byteLength)}</strong> (
              {Math.max(0, Math.round((1 - compPreviewBytes.byteLength / pdfBytes.byteLength) * 100))}% smaller)
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 hairline-t">
            <PillButton disabled={compBusy} onClick={() => void previewCompress()}>
              {compBusy ? 'Calculating…' : 'Preview Size'}
            </PillButton>
            <PillButton variant="primary" disabled={compBusy} onClick={() => void applyCompress()}>
              Apply Compression
            </PillButton>
          </div>
        </div>
      </ModalSheet>

      <ModalSheet open={activeModal === 'encrypt'} onClose={onClose} title="Password Protect (AES-256)" maxWidth="400px">
        <div className="flex flex-col gap-3.5 text-[13px]">
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Open password</span>
            <input
              type="password"
              value={userPw}
              onChange={(e) => setUserPw(e.target.value)}
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Permissions / Owner password (optional)</span>
            <input
              type="password"
              value={ownerPw}
              onChange={(e) => setOwnerPw(e.target.value)}
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 hairline-t">
            <PillButton variant="ghost" onClick={onClose}>Cancel</PillButton>
            <PillButton variant="primary" disabled={!userPw} onClick={() => void handleDownloadEncrypted()}>
              Export Encrypted PDF
            </PillButton>
          </div>
        </div>
      </ModalSheet>

      <ModalSheet open={activeModal === 'metadata'} onClose={onClose} title="Document Metadata" maxWidth="440px">
        <div className="flex flex-col gap-3 text-[13px]">
          {(['title', 'author', 'subject', 'keywords', 'creator'] as const).map((key) => (
            <label key={key} className="flex flex-col gap-1">
              <span className="capitalize" style={{ color: 'var(--text-secondary)' }}>{key}</span>
              <input
                type="text"
                value={meta[key] ?? ''}
                onChange={(e) => setMeta((prev) => ({ ...prev, [key]: e.target.value }))}
                className="rounded-xl px-3 py-1.5"
                style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
              />
            </label>
          ))}
          <div className="flex items-center justify-between pt-2 hairline-t">
            <PillButton variant="danger" size="sm" onClick={() => void handleStripMetadata()}>
              Remove All Metadata
            </PillButton>
            <PillButton variant="primary" size="sm" onClick={() => void handleSaveMetadata()}>
              Save Metadata
            </PillButton>
          </div>
        </div>
      </ModalSheet>

      <ModalSheet open={activeModal === 'forms'} onClose={onClose} title="Create Form Field" maxWidth="400px">
        <div className="flex flex-col gap-3.5 text-[13px]">
          <SegmentedControl
            compact
            layoutId="form-field-type"
            ariaLabel="Form field type"
            value={fieldType}
            onChange={setFieldType}
            options={[
              { value: 'text', label: 'Text' },
              { value: 'checkbox', label: 'Checkbox' },
              { value: 'dropdown', label: 'Dropdown' },
            ]}
          />
          <label className="flex flex-col gap-1">
            <span style={{ color: 'var(--text-secondary)' }}>Field Name</span>
            <input
              type="text"
              value={fieldName}
              onChange={(e) => setFieldName(e.target.value)}
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
          </label>
          {fieldType === 'dropdown' && (
            <label className="flex flex-col gap-1">
              <span style={{ color: 'var(--text-secondary)' }}>Options (comma-separated)</span>
              <input
                type="text"
                value={fieldOptions}
                onChange={(e) => setFieldOptions(e.target.value)}
                className="rounded-xl px-3 py-2"
                style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
              />
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2 hairline-t">
            <PillButton variant="ghost" onClick={onClose}>Cancel</PillButton>
            <PillButton variant="primary" onClick={() => void handleCreateFormField()}>
              Add to Page {currentPage + 1}
            </PillButton>
          </div>
        </div>
      </ModalSheet>

      <ModalSheet open={activeModal === 'outline'} onClose={onClose} title="Document Outline" maxWidth="400px">
        {outline.length === 0 ? (
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            This PDF has no embedded bookmarks/outline.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5 text-[13px]">
            {outline.map((node, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (typeof node.pageIndex === 'number') {
                    onJumpToPage(node.pageIndex);
                    onClose();
                  }
                }}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-control)] cursor-pointer"
              >
                <span className="font-medium">{node.title}</span>
                {typeof node.pageIndex === 'number' && (
                  <span style={{ color: 'var(--text-secondary)' }}>p. {node.pageIndex + 1}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </ModalSheet>

      <ModalSheet open={activeModal === 'images'} onClose={onClose} title="PDF ↔ Images" maxWidth="420px">
        <div className="flex flex-col gap-4 text-[13px]">
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Export PDF Pages as Images (ZIP)</h3>
            <div className="flex gap-2">
              <PillButton onClick={() => void handleExportImagesZip('png')}>Export PNG ZIP</PillButton>
              <PillButton onClick={() => void handleExportImagesZip('jpeg')}>Export JPG ZIP</PillButton>
            </div>
          </div>
          <div className="flex flex-col gap-2 pt-3 hairline-t">
            <h3 className="font-semibold">Convert Images → New PDF</h3>
            <input type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => void handleImagesToPdf(e.target.files)} />
          </div>
        </div>
      </ModalSheet>

      <ModalSheet open={activeModal === 'diff'} onClose={onClose} title="Visual Diff (Compare Two PDFs)" maxWidth="640px">
        <div className="flex flex-col gap-3 text-[13px]">
          <p style={{ color: 'var(--text-secondary)' }}>
            Select a second PDF to compare page {currentPage + 1} visually (differences highlighted in red).
          </p>
          <input type="file" accept=".pdf,application/pdf" onChange={(e) => void handleCompareFile(e.target.files)} />
          {diffResult && (
            <div className="text-[12.5px] font-medium" style={{ color: diffResult.diffPixels > 0 ? 'var(--danger)' : 'var(--success)' }}>
              {diffResult.diffPixels.toLocaleString()} differing pixels detected on page {currentPage + 1}
            </div>
          )}
          <div className="max-h-[420px] overflow-auto rounded-xl border bg-white" style={{ borderColor: 'var(--hairline)' }}>
            <canvas ref={diffCanvasRef} className="mx-auto block max-w-full" />
          </div>
        </div>
      </ModalSheet>
    </>
  );
};
