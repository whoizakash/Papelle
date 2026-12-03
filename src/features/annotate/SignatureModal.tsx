import React, { useEffect, useRef, useState } from 'react';
import { ModalSheet, PillButton, SegmentedControl, Switch } from '../../components/AppleUI';
import {
  decodeImageDataUrl,
  MAX_IMAGE_BYTES,
  sanitizeDownloadFilename,
  validateImageBytes,
} from '../../engine/fileValidation';
import {
  deleteSavedSignature,
  loadSavedSignatures,
  saveSignatureLocal,
  type SavedSignature,
} from '../../engine/idbSession';
import { useAppStore } from '../../store/useAppStore';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  onInsertSignature: (dataUrl: string, widthPt: number, heightPt: number) => void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  open,
  onClose,
  onInsertSignature,
}) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedName, setTypedName] = useState('Alex Morgan');
  const [saveLocal, setSaveLocal] = useState(false);
  const [savedList, setSavedList] = useState<SavedSignature[]>([]);
  const [inkColor, setInkColor] = useState('#111827');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      void loadSavedSignatures().then(setSavedList);
    }
  }, [open]);

  const clearPad = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * c.width;
    const y = ((e.clientY - rect.top) / rect.height) * c.height;
    drawingRef.current = true;
    c.setPointerCapture(e.pointerId);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(2, (e.pressure || 0.5) * 5);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const rect = c.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * c.width;
    const y = ((e.clientY - rect.top) / rect.height) * c.height;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const finalizeDataUrl = async (dataUrl: string, label: string, w = 170, h = 58) => {
    if (saveLocal) {
      await saveSignatureLocal({
        id: `${Date.now()}`,
        label,
        dataUrl,
        createdAt: Date.now(),
      });
    }
    onInsertSignature(dataUrl, w, h);
    onClose();
  };

  const handleApplyDraw = async () => {
    const c = canvasRef.current;
    if (!c) return;
    const dataUrl = c.toDataURL('image/png');
    await finalizeDataUrl(dataUrl, 'Drawn Signature');
  };

  const handleApplyType = async () => {
    const c = document.createElement('canvas');
    c.width = 520;
    c.height = 150;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = inkColor;
    ctx.font = '700 64px "Dancing Script", cursive';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedName || 'Signature', 20, 78);
    await finalizeDataUrl(c.toDataURL('image/png'), typedName || 'Typed Signature');
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    const showToast = useAppStore.getState().showToast;
    if (file.size > MAX_IMAGE_BYTES) {
      showToast('Signature image exceeds 25 MB limit');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const fmt = validateImageBytes(bytes, file.name);
      const mime = fmt === 'jpeg' ? 'image/jpeg' : `image/${fmt}`;
      const blob = new Blob([bytes], { type: mime });
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('Failed to read image'));
        };
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(blob);
      });
      decodeImageDataUrl(dataUrl);
      await finalizeDataUrl(dataUrl, sanitizeDownloadFilename(file.name, 'signature.png'), 160, 60);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unsupported signature image (use PNG, JPG, WebP, or GIF)');
    }
  };

  const handleQuickStamp = async (text: string) => {
    const c = document.createElement('canvas');
    c.width = 360;
    c.height = 90;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = inkColor;
    ctx.font = '600 32px Inter, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 16, 46);
    await finalizeDataUrl(c.toDataURL('image/png'), text, 120, 32);
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Signature & Stamps" maxWidth="480px">
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="flex items-center justify-between gap-2">
          <SegmentedControl
            compact
            layoutId="sig-tabs"
            ariaLabel="Signature mode"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'draw', label: 'Draw' },
              { value: 'type', label: 'Type' },
              { value: 'upload', label: 'Upload' },
            ]}
          />
          <div className="flex items-center gap-1.5">
            {['#111827', '#007AFF', '#1E3A8A'].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Ink ${c}`}
                onClick={() => setInkColor(c)}
                className="h-5 w-5 rounded-full cursor-pointer"
                style={{
                  backgroundColor: c,
                  boxShadow: inkColor === c ? '0 0 0 2px var(--accent)' : undefined,
                }}
              />
            ))}
          </div>
        </div>

        {tab === 'draw' && (
          <div className="flex flex-col gap-2">
            <canvas
              ref={canvasRef}
              width={680}
              height={220}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full rounded-2xl bg-white touch-none cursor-crosshair"
              style={{ border: '0.5px solid var(--hairline-strong)', height: 150 }}
            />
            <div className="flex items-center justify-between">
              <PillButton size="sm" variant="ghost" onClick={clearPad}>Clear</PillButton>
              <PillButton size="sm" variant="primary" onClick={() => void handleApplyDraw()}>
                Insert Signature
              </PillButton>
            </div>
          </div>
        )}

        {tab === 'type' && (
          <div className="flex flex-col gap-3">
            <input
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder="Your name"
              className="rounded-xl px-3 py-2 text-[14px]"
              style={{ backgroundColor: 'var(--bg-control)', border: '0.5px solid var(--hairline)' }}
            />
            <div
              className="flex h-24 items-center justify-center rounded-2xl bg-white px-4"
              style={{
                border: '0.5px solid var(--hairline)',
                fontFamily: '"Dancing Script", cursive',
                fontSize: 40,
                color: inkColor,
              }}
            >
              {typedName || 'Signature'}
            </div>
            <div className="flex justify-end">
              <PillButton size="sm" variant="primary" onClick={() => void handleApplyType()}>
                Insert Signature
              </PillButton>
            </div>
          </div>
        )}

        {tab === 'upload' && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-8" style={{ borderColor: 'var(--hairline-strong)' }}>
            <p style={{ color: 'var(--text-secondary)' }}>Upload PNG, JPG, WebP, or GIF signature</p>
            <PillButton size="sm" icon="upload" onClick={() => fileRef.current?.click()}>
              Choose Image
            </PillButton>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                void handleUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 hairline-t">
          <label className="flex items-center gap-2">
            <Switch checked={saveLocal} onChange={setSaveLocal} label="Save signature locally" />
            <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              Save locally on this device
            </span>
          </label>

          <div className="flex items-center gap-1.5">
            <PillButton size="sm" onClick={() => void handleQuickStamp(new Date().toLocaleDateString())}>
              + Date
            </PillButton>
            <PillButton
              size="sm"
              onClick={() => {
                const initials = (typedName || 'A M')
                  .split(/\s+/)
                  .map((w) => w[0]?.toUpperCase() || '')
                  .join('');
                void handleQuickStamp(initials || 'AM');
              }}
            >
              + Initials
            </PillButton>
          </div>
        </div>

        {savedList.length > 0 && (
          <div className="flex flex-col gap-1.5 pt-2 hairline-t">
            <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Saved Signatures
            </span>
            <div className="flex flex-wrap gap-2">
              {savedList.map((sig) => (
                <div
                  key={sig.id}
                  className="flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5"
                  style={{ border: '0.5px solid var(--hairline)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onInsertSignature(sig.dataUrl, 160, 56);
                      onClose();
                    }}
                    className="cursor-pointer"
                  >
                    <img src={sig.dataUrl} alt={sig.label} className="h-7 max-w-[110px] object-contain" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${sig.label}`}
                    onClick={() => {
                      void deleteSavedSignature(sig.id).then(() =>
                        setSavedList((prev) => prev.filter((x) => x.id !== sig.id))
                      );
                    }}
                    className="text-[11px] text-[var(--danger)] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
