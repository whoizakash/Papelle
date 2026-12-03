import React from 'react';
import { Icon, type IconName } from '../components/Icon';
import { useAppStore } from '../store/useAppStore';
import type { MainTool } from '../types/papelle';

const ITEMS: Array<{ id: MainTool; label: string; icon: IconName }> = [
  { id: 'edit-text', label: 'Edit', icon: 'text-cursor' },
  { id: 'annotate', label: 'Annotate', icon: 'pencil' },
  { id: 'pages', label: 'Pages', icon: 'pages' },
  { id: 'more', label: 'More', icon: 'ellipsis' },
];

export const MobileBottomBar: React.FC = () => {
  const activeTool = useAppStore((s) => s.activeTool);
  const setActiveTool = useAppStore((s) => s.setActiveTool);

  return (
    <nav
      aria-label="Mobile Tool Bar"
      className="glass-surface hairline-t no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around px-2 pt-1 pb-[max(6px,env(safe-area-inset-bottom))] md:hidden"
    >
      {ITEMS.map((item) => {
        const active = activeTool === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
            onClick={() => setActiveTool(item.id)}
            className="flex min-h-[44px] min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-[2px] px-2 py-1 focus-ring cursor-pointer transition-colors duration-100"
            style={{
              color: active ? 'var(--accent)' : 'var(--text-secondary)',
              backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
              border: active ? '1px solid var(--accent)' : '1px solid transparent',
            }}
          >
            <Icon name={item.icon} size={19} />
            <span className="text-[10.5px] font-medium">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
