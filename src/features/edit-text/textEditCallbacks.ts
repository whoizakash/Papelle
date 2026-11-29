export interface ActiveTextEditActions {
  commit: () => Promise<void>;
  duplicate: () => Promise<void>;
  deleteLine: () => Promise<void>;
  makeLink: () => Promise<void>;
  cancel: () => void;
}

let currentActions: ActiveTextEditActions | null = null;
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
