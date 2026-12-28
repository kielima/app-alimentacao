// Estado global de sincronização com o Supabase, mostrado no menu.
// O último timestamp é espelhado em localStorage para sobreviver a recargas.

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'app-alimentacao:last-sync-at';

export interface SyncState {
  /** Epoch ms da última sincronização confirmada pelo servidor, ou null. */
  lastSyncedAt: number | null;
  /** Há gravações locais ainda não confirmadas pelo servidor. */
  pending: boolean;
  /** A última tentativa falhou (sem rede ou recusada); será repetida. */
  failed: boolean;
}

function readStored(): number | null {
  try {
    const n = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

let state: SyncState = { lastSyncedAt: readStored(), pending: false, failed: false };
const listeners = new Set<() => void>();

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function markSynced(): void {
  const at = Date.now();
  try {
    localStorage.setItem(STORAGE_KEY, String(at));
  } catch {
    // ignore quota / private mode
  }
  setState({ lastSyncedAt: at, pending: false, failed: false });
}

export function markPending(): void {
  setState({ pending: true });
}

export function markFailed(pending: boolean): void {
  setState({ pending, failed: true });
}

/** Hook React reativo ao estado de sincronização. */
export function useSyncStatus(): SyncState {
  const [snap, setSnap] = useState<SyncState>(state);
  useEffect(() => {
    const l = () => setSnap(state);
    listeners.add(l);
    l();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return snap;
}
