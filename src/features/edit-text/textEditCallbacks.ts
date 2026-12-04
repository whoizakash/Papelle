import type { TextBlock, TextEditDraft } from '../../types/papelle';

export interface ActiveTextEditActions {
  commit: () => Promise<void>;
  flush: () => Promise<void>;
  duplicate: () => Promise<void>;
  deleteLine: () => Promise<void>;
  makeLink: () => Promise<void>;
  cancel: () => void;
}

let currentActions: ActiveTextEditActions | null = null;
let inFlightFlush: Promise<void> | null = null;
const listeners = new Set<(actions: ActiveTextEditActions | null) => void>();

export function setActiveTextEditActions(actions: ActiveTextEditActions | null): void {
  currentActions = actions;
  for (const fn of listeners) fn(actions);
}

export function getActiveTextEditActions(): ActiveTextEditActions | null {
  return currentActions;
}

export function subscribeTextEditActions(fn: (actions: ActiveTextEditActions | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function runSerializedFlush(fn: () => Promise<void>): Promise<void> {
  if (inFlightFlush) return inFlightFlush;
  const p = fn().finally(() => {
    if (inFlightFlush === p) inFlightFlush = null;
  });
  inFlightFlush = p;
  return p;
}

export function hasInFlightTextCommit(): boolean {
  return inFlightFlush !== null;
}

export async function flushActiveTextEdit(): Promise<void> {
  if (inFlightFlush) {
    await inFlightFlush;
    return;
  }
  if (!currentActions) return;
  await runSerializedFlush(() => currentActions!.flush());
}

export function hasTextFormatChanged(block: TextBlock, draft: TextEditDraft): boolean {
  return (
    draft.fontFamily !== block.fontFamily ||
    Math.abs(draft.fontSize - block.fontSize) > 0.05 ||
    draft.fontWeight !== block.fontWeight ||
    draft.isItalic !== block.isItalic ||
    draft.isUnderline !== Boolean(block.isUnderline) ||
    draft.color.toLowerCase() !== block.color.toLowerCase() ||
    Math.abs(draft.lineHeight - block.lineHeight) > 0.01 ||
    draft.align !== block.align ||
    Math.abs(draft.letterSpacing - block.letterSpacing) > 0.05
  );
}

export function hasTextPositionChanged(block: TextBlock, draft: TextEditDraft): boolean {
  return Math.abs(draft.x - block.x) > 0.5 || Math.abs(draft.y - block.y) > 0.5;
}

export function hasTextSizeChanged(block: TextBlock, draft: TextEditDraft): boolean {
  return Boolean(draft.boxResized) && Math.abs(draft.width - block.width) > 1;
}

export function hasTextDraftChanges(
  block: TextBlock,
  draft: TextEditDraft,
  liveText?: string
): boolean {
  const effectiveText = liveText ?? draft.newText;
  const formatChanged = hasTextFormatChanged(block, draft);
  const positionChanged = hasTextPositionChanged(block, draft);
  const sizeChanged = hasTextSizeChanged(block, draft);
  if (block.isNew) {
    if (!effectiveText.trim()) return false;
    return effectiveText !== draft.originalText || formatChanged || positionChanged || sizeChanged;
  }
  return effectiveText !== draft.originalText || formatChanged || positionChanged || sizeChanged;
}
