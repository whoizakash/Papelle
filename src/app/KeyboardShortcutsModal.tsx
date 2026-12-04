import React from 'react';
import { ModalSheet } from '../components/AppleUI';
import { useAppStore } from '../store/useAppStore';

const SHORTCUTS = [
  ['Open PDF', 'Cmd / Ctrl + O'],
  ['Save / Export PDF', 'Cmd / Ctrl + S'],
  ['Undo', 'Cmd / Ctrl + Z'],
  ['Redo', 'Cmd / Ctrl + Shift + Z'],
  ['Find & Replace', 'Cmd / Ctrl + F'],
  ['Copy Selected Image / Overlay', 'Cmd / Ctrl + C'],
  ['Paste Image onto Page', 'Cmd / Ctrl + V'],
  ['Zoom In / Out', '+ / -'],
  ['Delete Selection', 'Delete / Backspace'],
  ['Nudge Selected Object', 'Arrow Keys (Shift = 10pt)'],
  ['Edit Text / Annotate / Pages', '1 / 2 / 3'],
  ['Keyboard Shortcuts', '?'],
];

export const KeyboardShortcutsModal: React.FC = () => {
  const open = useAppStore((s) => s.shortcutsOpen);
  const setOpen = useAppStore((s) => s.setShortcutsOpen);

  return (
    <ModalSheet open={open} onClose={() => setOpen(false)} title="Keyboard Shortcuts" maxWidth="460px">
      <div className="flex flex-col divide-y" style={{ borderColor: 'var(--hairline)' }}>
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between py-2.5 text-[13px]">
            <span style={{ color: 'var(--text-primary)' }}>{label}</span>
            <kbd
              className="rounded-lg px-2 py-1 text-[11.5px] font-medium"
              style={{
                backgroundColor: 'var(--bg-control)',
                border: '0.5px solid var(--hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              {keys}
            </kbd>
          </div>
        ))}
      </div>
    </ModalSheet>
  );
};
