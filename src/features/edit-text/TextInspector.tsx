import React, { useEffect, useRef, useState } from 'react';
import { IconButton, PillButton } from '../../components/AppleUI';
import { Icon } from '../../components/Icon';
import { EDITOR_FONT_OPTIONS, toDisplayFontOption } from '../../engine/fontMatcher';
import { MAX_FONT_BYTES, sanitizeCssFontFamily, validateFontBytes } from '../../engine/fileValidation';
import { useAppStore } from '../../store/useAppStore';
import { getActiveTextEditActions, subscribeTextEditActions, type ActiveTextEditActions } from './textEditCallbacks';

const COLOR_PRESETS = ['#000000', '#1D1D1F', '#6E6E73', '#007AFF', '#FF3B30', '#34C759', '#FF9500'];

export const TextInspector: React.FC = () => {
  const fontInputRef = useRef<HTMLInputElement>(null);
  const draft = useAppStore((s) => s.activeTextDraft);
  const activeBlock = useAppStore((s) => s.activeTextBlock);
  const setActiveTextDraft = useAppStore((s) => s.setActiveTextDraft);
  const customFonts = useAppStore((s) => s.customFonts);
  const addCustomFont = useAppStore((s) => s.addCustomFont);
  const showToast = useAppStore((s) => s.showToast);

  const [actions, setActions] = useState<ActiveTextEditActions | null>(() => getActiveTextEditActions());

  useEffect(() => subscribeTextEditActions(setActions), []);

  if (!draft || !activeBlock) {
    return (
      <div
        className="glass-surface hairline-b no-print flex items-center justify-center px-3 py-1.5 text-[12px]"
        style={{ color: 'var(--text-secondary)' }}
      >
        Click any text to edit live or drag to move, or click blank space to add text
      </div>
    );
  }

  const update = (patch: Partial<typeof draft>) => {
    setActiveTextDraft({ ...draft, ...patch });
  };

  const handleUploadFont = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.size > MAX_FONT_BYTES) {
      showToast('Font file exceeds the 15 MB size limit');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      validateFontBytes(bytes, file.name);
      const name = sanitizeCssFontFamily(file.name.replace(/\.(ttf|otf|woff2?)$/i, ''), 'CustomFont');
      const face = new FontFace(name, bytes);
      await face.load();
      document.fonts.add(face);
      addCustomFont({ name, bytes, familyCss: name });
      update({
        fontFamily: name,
        cssFontFamily: undefined,
        pdfJsFontName: undefined,
        embeddedFontKey: undefined,
        standard14Font: undefined,
      });
      showToast(`Loaded "${name}" in memory`);
    } catch {
      showToast('Could not parse this font file (use TTF or OTF for PDF embedding)');
    }
  };

  return (
    <div
      data-text-inspector="true"
      className="glass-surface hairline-b no-print flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 text-[12px]"
      role="region"
      aria-label="Text Inspector"
      onMouseDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'OPTION') {
          e.preventDefault();
        }
      }}
    >
      {activeBlock.isNew ? (
        <span
          className="inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[11px] font-medium"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent)' }}
        >
          New text
        </span>
      ) : activeBlock.isSubstituted && !activeBlock.pdfJsFontName ? (
        <span
          className="inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[11px] font-medium"
          style={{ backgroundColor: 'rgba(255, 149, 0, 0.14)', color: 'var(--warning)', border: '1px solid var(--warning)' }}
          title={`Original PDF font was substituted with ${draft.fontFamily}`}
        >
          <Icon name="font" size={12} />
          Font substituted
        </span>
      ) : (
        <span
          className="inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[11px] font-medium"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent)' }}
          title="Preserving original PDF font"
        >
          <Icon name="font" size={12} />
          Original font
        </span>
      )}

      <select
        aria-label="Font family"
        value={toDisplayFontOption(draft.fontFamily)}
        onChange={(e) =>
          update({
            fontFamily: e.target.value,
            cssFontFamily: undefined,
            pdfJsFontName: undefined,
            embeddedFontKey: undefined,
            standard14Font: undefined,
          })
        }
        className="rounded-[2px] px-2 py-1 text-[11.5px] font-medium focus-ring"
        style={{
          backgroundColor: 'var(--bg-control)',
          border: '1px solid var(--hairline)',
          color: 'var(--text-primary)',
        }}
      >
        {EDITOR_FONT_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
        {customFonts.map((cf) => (
          <option key={cf.name} value={cf.name}>{cf.name} (Custom)</option>
        ))}
      </select>

      <PillButton size="sm" icon="upload" onClick={() => fontInputRef.current?.click()}>
        Font
      </PillButton>
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff2"
        className="hidden"
        onChange={(e) => {
          void handleUploadFont(e.target.files);
          e.target.value = '';
        }}
      />

      <span className="mx-0.5 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />

      {/* Size */}
      <div
        className="flex items-center gap-0.5 rounded-[2px] px-1 py-0.5"
        style={{ backgroundColor: 'var(--bg-control)', border: '1px solid var(--hairline)' }}
      >
        <button
          type="button"
          aria-label="Decrease font size"
          onClick={() => update({ fontSize: Math.max(6, Math.round((draft.fontSize - 1) * 10) / 10) })}
          className="px-1 text-[12px] cursor-pointer"
        >
          −
        </button>
        <input
          type="number"
          aria-label="Font size"
          min={6}
          max={144}
          step={0.5}
          value={Math.round(draft.fontSize * 10) / 10}
          onChange={(e) => update({ fontSize: Math.max(6, Number(e.target.value) || 12) })}
          className="w-10 bg-transparent text-center text-[11.5px] font-medium tabular-nums focus:outline-none"
        />
        <button
          type="button"
          aria-label="Increase font size"
          onClick={() => update({ fontSize: Math.min(144, Math.round((draft.fontSize + 1) * 10) / 10) })}
          className="px-1 text-[12px] cursor-pointer"
        >
          +
        </button>
      </div>

      {/* Bold / Italic / Underline */}
      <div className="flex items-center gap-0.5">
        <IconButton
          icon="bold"
          label="Bold"
          active={draft.fontWeight >= 600}
          onClick={() => {
            const nextWeight = draft.fontWeight >= 600 ? 400 : 700;
            const styleChanged = nextWeight !== activeBlock.fontWeight || draft.isItalic !== activeBlock.isItalic;
            update({
              fontWeight: nextWeight,
              ...(styleChanged ? { cssFontFamily: undefined, pdfJsFontName: undefined } : {}),
            });
          }}
          size={14}
          className="!min-w-[28px] !min-h-[28px]"
        />
        <IconButton
          icon="italic"
          label="Italic"
          active={draft.isItalic}
          onClick={() => {
            const nextItalic = !draft.isItalic;
            const styleChanged = draft.fontWeight !== activeBlock.fontWeight || nextItalic !== activeBlock.isItalic;
            update({
              isItalic: nextItalic,
              ...(styleChanged ? { cssFontFamily: undefined, pdfJsFontName: undefined } : {}),
            });
          }}
          size={14}
          className="!min-w-[28px] !min-h-[28px]"
        />
        <IconButton
          icon="underline"
          label="Underline"
          active={draft.isUnderline}
          onClick={() => update({ isUnderline: !draft.isUnderline })}
          size={14}
          className="!min-w-[28px] !min-h-[28px]"
        />
      </div>

      {/* Alignment */}
      <div className="flex items-center gap-0.5">
        <IconButton
          icon="align-left"
          label="Align left"
          active={draft.align === 'left'}
          onClick={() => update({ align: 'left' })}
          size={14}
          className="!min-w-[28px] !min-h-[28px]"
        />
        <IconButton
          icon="align-center"
          label="Align center"
          active={draft.align === 'center'}
          onClick={() => update({ align: 'center' })}
          size={14}
          className="!min-w-[28px] !min-h-[28px]"
        />
        <IconButton
          icon="align-right"
          label="Align right"
          active={draft.align === 'right'}
          onClick={() => update({ align: 'right' })}
          size={14}
          className="!min-w-[28px] !min-h-[28px]"
        />
      </div>

      {/* Colors */}
      <div className="flex items-center gap-1 px-0.5">
        {COLOR_PRESETS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Color ${c}`}
            onClick={() => update({ color: c })}
            className="h-3.5 w-3.5 rounded-full transition-transform hover:scale-110 cursor-pointer"
            style={{
              backgroundColor: c,
              boxShadow: draft.color.toLowerCase() === c.toLowerCase() ? '0 0 0 2px var(--accent)' : '0 0 0 1px rgba(0,0,0,0.18)',
            }}
          />
        ))}
        <input
          type="color"
          aria-label="Custom color"
          value={draft.color}
          onChange={(e) => update({ color: e.target.value })}
          className="h-4.5 w-4.5 cursor-pointer rounded-full border-0 bg-transparent p-0"
        />
      </div>

      {/* Spacing */}
      <div className="flex items-center gap-2.5 px-1">
        <label className="flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Line</span>
          <input
            type="number"
            aria-label="Line height"
            min={0.9}
            max={2.4}
            step={0.05}
            value={Math.round(draft.lineHeight * 100) / 100}
            onChange={(e) => update({ lineHeight: Math.max(0.8, Number(e.target.value) || 1.2) })}
            className="font-mono-tech w-[62px] rounded-[2px] px-2 py-1 text-center text-[11.5px] focus-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            style={{ backgroundColor: 'var(--bg-control)', border: '1px solid var(--hairline)', color: 'var(--text-primary)' }}
          />
        </label>
        <label className="flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Track</span>
          <input
            type="number"
            aria-label="Letter spacing"
            min={-2}
            max={10}
            step={0.1}
            value={Math.round(draft.letterSpacing * 100) / 100}
            onChange={(e) => update({ letterSpacing: Number(e.target.value) || 0 })}
            className="font-mono-tech w-[62px] rounded-[2px] px-2 py-1 text-center text-[11.5px] focus-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            style={{ backgroundColor: 'var(--bg-control)', border: '1px solid var(--hairline)', color: 'var(--text-primary)' }}
          />
        </label>
      </div>

      <span className="mx-1 h-4 w-[0.5px]" style={{ backgroundColor: 'var(--hairline-strong)' }} />

      {/* Actions */}
      <div className="flex items-center gap-1">
        {!activeBlock.isNew && (
          <>
            <IconButton
              icon="link"
              label="Create link on text"
              onClick={() => void actions?.makeLink()}
              size={14}
              className="!min-w-[28px] !min-h-[28px]"
            />
            <IconButton
              icon="duplicate"
              label="Duplicate text"
              onClick={() => void actions?.duplicate()}
              size={14}
              className="!min-w-[28px] !min-h-[28px]"
            />
            <IconButton
              icon="trash"
              label="Delete text line"
              onClick={() => void actions?.deleteLine()}
              size={14}
              className="!min-w-[28px] !min-h-[28px]"
              style={{ color: 'var(--danger)' }}
            />
          </>
        )}
        <PillButton size="sm" variant="ghost" onClick={() => actions?.cancel()}>
          Revert
        </PillButton>
      </div>
    </div>
  );
};
