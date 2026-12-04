import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { sanitizeLinkUri } from '../engine/fileValidation';

export type LinkMode = 'url' | 'email' | 'phone' | 'page';

interface LinkPropertiesPopoverProps {
  initialUri: string;
  totalPages: number;
  leftPx: number;
  topPx: number;
  canDelete?: boolean;
  onSave: (safeUri: string) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

function parseInitialLink(uri: string): {
  mode: LinkMode;
  url: string;
  email: string;
  phone: string;
  page: string;
} {
  const trimmed = uri.trim();
  if (/^#page=\d+$/i.test(trimmed)) {
    return { mode: 'page', url: '', email: '', phone: '', page: trimmed.slice(6) };
  }
  if (/^mailto:/i.test(trimmed)) {
    return { mode: 'email', url: '', email: trimmed.slice(7), phone: '', page: '2' };
  }
  if (/^tel:/i.test(trimmed)) {
    return { mode: 'phone', url: '', email: '', phone: trimmed.slice(4), page: '2' };
  }
  return { mode: 'url', url: trimmed || 'https://', email: '', phone: '', page: '2' };
}

export const LinkPropertiesPopover: React.FC<LinkPropertiesPopoverProps> = ({
  initialUri,
  totalPages,
  leftPx,
  topPx,
  canDelete = true,
  onSave,
  onDelete,
  onClose,
}) => {
  const parsed = parseInitialLink(initialUri);
  const [mode, setMode] = useState<LinkMode>(parsed.mode);
  const [urlVal, setUrlVal] = useState(parsed.url);
  const [emailVal, setEmailVal] = useState(parsed.email);
  const [phoneVal, setPhoneVal] = useState(parsed.phone);
  const [pageVal, setPageVal] = useState(parsed.page);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const next = parseInitialLink(initialUri);
    setMode(next.mode);
    setUrlVal(next.url);
    setEmailVal(next.email);
    setPhoneVal(next.phone);
    setPageVal(next.page);
    setError(null);
  }, [initialUri]);

  const buildCandidateUri = (): string | null => {
    if (mode === 'url') {
      const raw = urlVal.trim();
      if (!raw || raw === 'https://' || raw === 'http://') return null;
      const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return sanitizeLinkUri(withScheme);
    }
    if (mode === 'email') {
      const raw = emailVal.trim().replace(/^mailto:/i, '');
      if (!raw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return null;
      return sanitizeLinkUri(`mailto:${raw}`);
    }
    if (mode === 'phone') {
      const raw = phoneVal.trim().replace(/^tel:/i, '');
      if (!raw) return null;
      return sanitizeLinkUri(`tel:${raw}`);
    }
    const pageNum = Math.floor(Number(pageVal));
    if (!Number.isFinite(pageNum) || pageNum < 1 || pageNum > Math.max(1, totalPages)) {
      return null;
    }
    return sanitizeLinkUri(`#page=${pageNum}`);
  };

  const handleApplyAndClose = async () => {
    const candidate = buildCandidateUri();
    if (!candidate) {
      setError(
        mode === 'url'
          ? 'Enter a valid http:// or https:// URL'
          : mode === 'email'
            ? 'Enter a valid email address'
            : mode === 'phone'
              ? 'Enter a valid phone number'
              : `Enter a page between 1 and ${Math.max(1, totalPages)}`
      );
      return;
    }
    if (candidate === initialUri.trim() && canDelete) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      await onSave(candidate);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label="Link properties"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          void handleApplyAndClose();
        }
      }}
      className="pointer-events-auto absolute z-40 w-[286px] rounded-xl p-3.5 text-[12.5px]"
      style={{
        left: leftPx,
        top: topPx,
        backgroundColor: 'var(--bg-shell)',
        color: 'var(--text-primary)',
        border: '1px solid rgba(29, 143, 225, 0.35)',
        boxShadow: '0 8px 28px rgba(0, 0, 0, 0.16), 0 0 0 1px rgba(29, 143, 225, 0.08)',
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13.5px] font-semibold">Link properties</span>
        <button
          type="button"
          aria-label="Close link properties"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-control)] cursor-pointer"
        >
          <Icon name="close" size={14} />
        </button>
      </div>

      <div className="flex flex-col gap-2.5">
        <label className="flex flex-col gap-1 cursor-pointer">
          <span className="flex items-center gap-2 font-medium">
            <input
              type="radio"
              name="papelle-link-mode"
              checked={mode === 'url'}
              onChange={() => {
                setMode('url');
                setError(null);
              }}
              className="accent-[#1D8FE1]"
            />
            <span>Link to external URL</span>
          </span>
          <input
            type="text"
            value={urlVal}
            placeholder="https://example.com"
            onFocus={() => setMode('url')}
            onChange={(e) => {
              setMode('url');
              setUrlVal(e.target.value);
              setError(null);
            }}
            className="ml-5 rounded-md px-2.5 py-1.5 text-[12.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--bg-shell)',
              border: mode === 'url' ? '1.5px solid #1D8FE1' : '1px solid var(--hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </label>

        <label className="flex flex-col gap-1 cursor-pointer">
          <span className="flex items-center gap-2 font-medium">
            <input
              type="radio"
              name="papelle-link-mode"
              checked={mode === 'email'}
              onChange={() => {
                setMode('email');
                setError(null);
              }}
              className="accent-[#1D8FE1]"
            />
            <span>Link to email address</span>
          </span>
          <input
            type="email"
            value={emailVal}
            placeholder="you@example.com"
            onFocus={() => setMode('email')}
            onChange={(e) => {
              setMode('email');
              setEmailVal(e.target.value);
              setError(null);
            }}
            className="ml-5 rounded-md px-2.5 py-1.5 text-[12.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--bg-shell)',
              border: mode === 'email' ? '1.5px solid #1D8FE1' : '1px solid var(--hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </label>

        <label className="flex flex-col gap-1 cursor-pointer">
          <span className="flex items-center gap-2 font-medium">
            <input
              type="radio"
              name="papelle-link-mode"
              checked={mode === 'phone'}
              onChange={() => {
                setMode('phone');
                setError(null);
              }}
              className="accent-[#1D8FE1]"
            />
            <span>Link to phone number</span>
          </span>
          <input
            type="tel"
            value={phoneVal}
            placeholder="+1234567890"
            onFocus={() => setMode('phone')}
            onChange={(e) => {
              setMode('phone');
              setPhoneVal(e.target.value);
              setError(null);
            }}
            className="ml-5 rounded-md px-2.5 py-1.5 text-[12.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--bg-shell)',
              border: mode === 'phone' ? '1.5px solid #1D8FE1' : '1px solid var(--hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </label>

        <label className="flex flex-col gap-1 cursor-pointer">
          <span className="flex items-center gap-2 font-medium">
            <input
              type="radio"
              name="papelle-link-mode"
              checked={mode === 'page'}
              onChange={() => {
                setMode('page');
                setError(null);
              }}
              className="accent-[#1D8FE1]"
            />
            <span>Link to internal page</span>
          </span>
          <input
            type="number"
            min={1}
            max={Math.max(1, totalPages)}
            value={pageVal}
            placeholder="2"
            onFocus={() => setMode('page')}
            onChange={(e) => {
              setMode('page');
              setPageVal(e.target.value);
              setError(null);
            }}
            className="ml-5 w-20 rounded-md px-2.5 py-1.5 text-[12.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--bg-shell)',
              border: mode === 'page' ? '1.5px solid #1D8FE1' : '1px solid var(--hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </label>
      </div>

      {error && (
        <p className="mt-2 text-[11.5px]" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}

      <div className="mt-3.5 flex items-center justify-between pt-2 hairline-t">
        {canDelete && onDelete ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void Promise.resolve(onDelete()).finally(() => setBusy(false));
            }}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--danger)' }}
          >
            <Icon name="trash" size={13} />
            <span>Delete link</span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleApplyAndClose()}
          className="text-[12.5px] font-semibold hover:underline cursor-pointer"
          style={{ color: '#1D8FE1' }}
        >
          {busy ? 'Saving…' : 'Close'}
        </button>
      </div>
    </div>
  );
};
