import React from 'react';
import { ModalSheet, PillButton } from '../components/AppleUI';
import { useAppStore } from '../store/useAppStore';

interface UndoHistoryModalProps {
  open: boolean;
  onClose: () => void;
}

export const UndoHistoryModal: React.FC<UndoHistoryModalProps> = ({ open, onClose }) => {
  const undoStack = useAppStore((s) => s.undoStack);
  const undo = useAppStore((s) => s.undo);

  const revertSteps = async (stepsBack: number) => {
    for (let i = 0; i < stepsBack; i++) {
      await undo();
    }
    onClose();
  };

  return (
    <ModalSheet open={open} onClose={onClose} title="Edit History" maxWidth="440px">
      {undoStack.length === 0 ? (
        <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          No edits recorded yet.
        </p>
      ) : (
        <div className="flex flex-col divide-y text-[13px]" style={{ borderColor: 'var(--hairline)' }}>
          {[...undoStack].reverse().map((cmd, revIdx) => {
            const stepsBack = revIdx + 1;
            return (
              <div key={cmd.id} className="flex items-center justify-between py-2.5 gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">
                    {undoStack.length - revIdx}. {cmd.label}
                  </div>
                </div>
                <PillButton size="sm" onClick={() => void revertSteps(stepsBack)}>
                  Revert
                </PillButton>
              </div>
            );
          })}
        </div>
      )}
    </ModalSheet>
  );
};
