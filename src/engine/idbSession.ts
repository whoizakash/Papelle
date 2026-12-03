import { openDB, DBSchema, IDBPDatabase } from 'idb';
import type { OverlayObject } from '../types/papelle';
import { decodeImageDataUrl } from './fileValidation';

export interface SavedSession {
  id: 'current';
  fileName: string;
  bytes: Uint8Array;
  overlays: OverlayObject[];
  updatedAt: number;
}

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: number;
}

interface PapelleDB extends DBSchema {
  sessions: {
    key: string;
    value: SavedSession;
  };
  signatures: {
    key: string;
    value: SavedSignature;
  };
}

const DB_NAME = 'papelle-local-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PapelleDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<PapelleDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('sessions')) {
          db.createObjectStore('sessions', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('signatures')) {
          db.createObjectStore('signatures', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveSession(session: Omit<SavedSession, 'id' | 'updatedAt'>): Promise<void> {
  const db = await getDb();
  await db.put('sessions', {
    id: 'current',
    fileName: session.fileName,
    bytes: session.bytes,
    overlays: session.overlays,
    updatedAt: Date.now(),
  });
}

export async function loadSession(): Promise<SavedSession | null> {
  try {
    const db = await getDb();
    const record = await db.get('sessions', 'current');
    return record ?? null;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  try {
    const db = await getDb();
    await db.delete('sessions', 'current');
  } catch {
    // Ignore storage errors
  }
}

export async function saveSignatureLocal(sig: SavedSignature): Promise<void> {
  decodeImageDataUrl(sig.dataUrl);
  const db = await getDb();
  await db.put('signatures', sig);
}

export async function loadSavedSignatures(): Promise<SavedSignature[]> {
  try {
    const db = await getDb();
    const all = await db.getAll('signatures');
    return all.filter((sig) => {
      try {
        decodeImageDataUrl(sig.dataUrl);
        return true;
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

export async function deleteSavedSignature(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('signatures', id);
}

const AUTOSAVE_OPTIN_KEY = 'papelle-autosave-optin';

export function isLocalAutosaveEnabled(): boolean {
  try {
    return localStorage.getItem(AUTOSAVE_OPTIN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setLocalAutosaveOptIn(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(AUTOSAVE_OPTIN_KEY, 'true');
    } else {
      localStorage.removeItem(AUTOSAVE_OPTIN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    const db = await getDb();
    await db.clear('sessions');
    await db.clear('signatures');
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem('papelle-theme');
    localStorage.removeItem(AUTOSAVE_OPTIN_KEY);
  } catch {
    // Ignore
  }
}
