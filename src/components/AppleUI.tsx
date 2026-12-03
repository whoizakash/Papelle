import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon, IconName } from './Icon';

export const SPRING_CONFIG = { duration: 0.14, ease: [0.2, 0, 0, 1] as const };

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId?: string;
  ariaLabel: string;
  compact?: boolean;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId = 'segmented-pill',
  ariaLabel,
  compact = false,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-0.5 rounded-[2px] p-1 select-none"
      style={{
        backgroundColor: 'var(--bg-control)',
        border: '1px solid var(--hairline)',
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative flex items-center gap-1.5 rounded-[2px] font-medium transition-colors duration-100 focus-ring cursor-pointer ${
              compact ? 'px-3 py-1 text-[12px]' : 'px-3.5 py-1.5 text-[13px]'
            }`}
            style={{
              color: active ? 'var(--accent)' : 'var(--text-secondary)',
              minHeight: '28px',
            }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ duration: 0.14, ease: [0.2, 0, 0, 1] }}
                className="absolute inset-0 rounded-[2px]"
                style={{
                  backgroundColor: 'var(--bg-segment-active)',
                  border: '1px solid var(--hairline)',
                }}
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {opt.icon && <Icon name={opt.icon} size={compact ? 14 : 15} />}
              <span className="whitespace-nowrap">{opt.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface PillButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
}

export const PillButton: React.FC<PillButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className = '',
  style,
  ...rest
}) => {
  const sizeClasses =
    size === 'sm'
      ? 'px-3 py-1.5 text-[12px] min-h-[30px]'
      : size === 'lg'
        ? 'px-5 py-2.5 text-[14px] min-h-[42px]'
        : 'px-4 py-1.5 text-[13px] min-h-[34px]';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)', border: '1px solid transparent' }
      : variant === 'danger'
        ? { backgroundColor: 'var(--danger)', color: '#FFFFFF', border: '1px solid transparent' }
        : variant === 'ghost'
          ? { backgroundColor: 'transparent', color: 'var(--text-primary)', border: '1px solid transparent' }
          : {
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              border: '1px solid var(--hairline)',
            };

  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-[2px] font-medium transition-colors duration-100 active:opacity-90 disabled:opacity-40 disabled:pointer-events-none focus-ring cursor-pointer ${sizeClasses} ${className}`}
      style={{ ...variantStyle, ...style }}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
};

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  active?: boolean;
  size?: number;
}

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  label,
  active = false,
  size = 18,
  className = '',
  style,
  ...rest
}) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={active || undefined}
    className={`inline-flex items-center justify-center rounded-[2px] min-w-[34px] min-h-[34px] md:min-w-[32px] md:min-h-[32px] transition-colors duration-100 focus-ring cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${className}`}
    style={{
      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
      color: active ? 'var(--accent)' : 'var(--text-primary)',
      border: active ? '1px solid var(--accent)' : '1px solid transparent',
      ...style,
    }}
    {...rest}
  >
    <Icon name={icon} size={size} />
  </button>
);

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className="relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full p-[2px] transition-colors focus-ring cursor-pointer"
    style={{
      backgroundColor: checked ? 'var(--accent)' : 'var(--bg-control-hover)',
    }}
  >
    <motion.span
      layout
      transition={SPRING_CONFIG}
      className="h-[22px] w-[22px] rounded-full bg-white shadow-sm"
      style={{ x: checked ? 20 : 0 }}
    />
  </button>
);

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  ariaLabel: string;
}

export const Slider: React.FC<SliderProps> = ({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
}) => (
  <input
    type="range"
    aria-label={ariaLabel}
    min={min}
    max={max}
    step={step}
    value={value}
    onChange={(e) => onChange(Number(e.target.value))}
    className="w-full accent-[var(--accent)] h-1.5 rounded-full cursor-pointer"
  />
);

interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}

export const ModalSheet: React.FC<ModalSheetProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidth = '540px',
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const content = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
          />
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={SPRING_CONFIG}
            className="glass-popover relative z-10 w-full rounded-t-[4px] sm:rounded-[4px] overflow-hidden max-h-[88vh] flex flex-col"
            style={{ maxWidth }}
          >
            <div className="flex items-center justify-between px-5 py-3.5 hairline-b shrink-0">
              <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
              <IconButton icon="close" label="Close" onClick={onClose} size={16} />
            </div>
            <div className="overflow-y-auto p-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
