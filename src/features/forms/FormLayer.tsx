import React, { useEffect, useState } from 'react';
import { mupdfClient } from '../../engine/mupdfClient';
import { useAppStore } from '../../store/useAppStore';

interface FormLayerProps {
  pageIndex: number;
  scale: number;
}

export const FormLayer: React.FC<FormLayerProps> = ({ pageIndex, scale }) => {
  const formFields = useAppStore((s) => s.formFields);
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const activeTool = useAppStore((s) => s.activeTool);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const pageFields = formFields.filter((f) => f.pageIndex === pageIndex);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});

  useEffect(() => {
    const map: Record<string, string> = {};
    for (const f of pageFields) map[f.name] = f.value;
    setDraftValues(map);
  }, [formFields, pageIndex]);

  if (pageFields.length === 0) return null;
  if (activeTool === 'edit-text' || activeTool === 'annotate') return null;

  const commitField = async (name: string, fieldType: string, value: string) => {
    if (!pdfBytes) return;
    const next = await mupdfClient.setWidgetValues(pdfBytes, [
      { pageIndex, name, value, fieldType },
    ]);
    await applyDocumentEdit(`Fill form field "${name}"`, next);
    showToast(`Updated "${name}"`);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-15">
      {pageFields.map((field) => {
        const [x, y, w, h] = field.rect;
        const val = draftValues[field.name] ?? field.value;
        const baseStyle: React.CSSProperties = {
          position: 'absolute',
          left: x * scale,
          top: y * scale,
          width: Math.max(14, w * scale),
          height: Math.max(14, h * scale),
          pointerEvents: 'auto',
          fontSize: Math.max(10, Math.min(14, h * 0.6 * scale)),
        };

        if (field.fieldType === 'checkbox' || field.fieldType === 'radio') {
          const checked = val !== '' && val !== 'Off' && val !== 'false';
          return (
            <input
              key={field.id}
              type={field.fieldType === 'radio' ? 'radio' : 'checkbox'}
              aria-label={field.label}
              disabled={field.readOnly}
              checked={checked}
              onChange={(e) => {
                const nextVal = e.target.checked ? 'Yes' : 'Off';
                setDraftValues((prev) => ({ ...prev, [field.name]: nextVal }));
                void commitField(field.name, field.fieldType, nextVal);
              }}
              style={baseStyle}
              className="accent-[var(--accent)] cursor-pointer"
            />
          );
        }

        if (field.fieldType === 'choice') {
          return (
            <select
              key={field.id}
              aria-label={field.label}
              disabled={field.readOnly}
              value={val}
              onChange={(e) => {
                const nextVal = e.target.value;
                setDraftValues((prev) => ({ ...prev, [field.name]: nextVal }));
                void commitField(field.name, field.fieldType, nextVal);
              }}
              style={{
                ...baseStyle,
                backgroundColor: '#F3F8FF',
                border: '1px solid var(--accent)',
                borderRadius: 4,
                color: '#1D1D1F',
              }}
            >
              {(field.options ?? []).map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          );
        }

        return (
          <input
            key={field.id}
            type="text"
            aria-label={field.label}
            disabled={field.readOnly}
            value={val}
            onChange={(e) => setDraftValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
            onBlur={() => {
              if (val !== field.value) {
                void commitField(field.name, field.fieldType, val);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void commitField(field.name, field.fieldType, val);
              }
            }}
            style={{
              ...baseStyle,
              backgroundColor: '#F3F8FF',
              border: '1px solid rgba(0, 122, 255, 0.5)',
              borderRadius: 4,
              padding: '0 4px',
              color: '#1D1D1F',
            }}
          />
        );
      })}
    </div>
  );
};
