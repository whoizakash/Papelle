import React, { useState } from 'react';
import { ModalSheet, PillButton } from '../components/AppleUI';
import { Icon } from '../components/Icon';
import { useAppStore } from '../store/useAppStore';

export const PasswordModal: React.FC = () => {
  const passwordPrompt = useAppStore((s) => s.passwordPrompt);
  const submitPassword = useAppStore((s) => s.submitPassword);
  const cancelPasswordPrompt = useAppStore((s) => s.cancelPasswordPrompt);
  const isLoading = useAppStore((s) => s.isLoading);

  const [password, setPassword] = useState('');

  if (!passwordPrompt) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    await submitPassword(password);
    setPassword('');
  };

  return (
    <ModalSheet
      open={Boolean(passwordPrompt)}
      onClose={cancelPasswordPrompt}
      title="Password Protected PDF"
      maxWidth="400px"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Icon name="lock" size={18} />
          </div>
          <p className="text-[13px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
            Enter the password to unlock <strong style={{ color: 'var(--text-primary)' }}>{passwordPrompt.fileName}</strong> locally on this device.
          </p>
        </div>

        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Document password"
          aria-label="Document password"
          className="w-full rounded-xl px-3.5 py-2.5 text-[14px] focus-ring"
          style={{
            backgroundColor: 'var(--bg-control)',
            border: '0.5px solid var(--hairline)',
            color: 'var(--text-primary)',
          }}
        />

        {passwordPrompt.wrongPassword && (
          <p className="text-[12.5px]" style={{ color: 'var(--danger)' }}>
            Incorrect password. Please try again.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <PillButton variant="ghost" onClick={cancelPasswordPrompt}>
            Cancel
          </PillButton>
          <PillButton type="submit" variant="primary" disabled={isLoading || !password}>
            {isLoading ? 'Unlocking…' : 'Unlock'}
          </PillButton>
        </div>
      </form>
    </ModalSheet>
  );
};
