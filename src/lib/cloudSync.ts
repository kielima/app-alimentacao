import type { Colecao, Dados } from './collections';
import { mirrorToFirestore } from './firestoreMirror';
import { createOutbox, writeKey, type Outbox, type PendingWrite } from './outbox';
import { getSupabaseUid, onSupabaseUidChange } from './session';
import { supabase, TABELA } from './supabase';
import { markFailed, markPending, markSynced } from './syncStatus';

/**
 * Sincronização entre os stores locais e a tabela `registros` do Supabase.
 *
 * - `save()` põe a gravação numa fila persistente e a envia; sem rede, ela fica
 *   na fila e é reenviada depois, mesmo que o app seja fechado.
 * - `pull()` lê tudo de uma vez ao abrir, ao voltar para o app e ao voltar a
 *   rede. Itens gravados aqui e ainda não confirmados nunca são sobrescritos.
 */

export interface ServerRow {
  id: string;
  dados: Dados;
}

export interface StoreHandle {
  /** Troca o cache pelo estado do servidor, mantendo os ids em `keepLocal`. */
  applyServer: (rows: ServerRow[], keepLocal: Set<string>) => void;
  clear: () => void;
}

const PAGE = 1000; // limite de linhas por resposta da API do Supabase
const CHUNK = 100;
const RETRY_MS = 15_000;
const CACHE_OWNER_KEY = 'app-alimentacao:cache-owner';

const stores = new Map<Colecao, StoreHandle>();

let outbox: Outbox | null = null;
let hydrated = false;
let flushing: Promise<void> | null = null;
let pulling: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
// Chaves gravadas enquanto uma leitura está em voo: a resposta pode ser anterior.
let writtenDuringPull: Set<string> | null = null;

export function registerStore(colecao: Colecao, handle: StoreHandle): void {
  stores.set(colecao, handle);
}

/** true depois da primeira leitura completa do servidor para o usuário atual. */
export function isHydrated(): boolean {
  return hydrated;
}

export function save(
  colecao: Colecao,
  writes: { id: string; dados: Dados | null }[],
): void {
  if (!outbox) {
    console.error(`[sync:${colecao}] gravação ignorada: sem usuário logado.`);
    return;
  }
  if (writes.length === 0) return;
  outbox.add(writes.map((w) => ({ colecao, ...w })));
  for (const { id, dados } of writes) {
    writtenDuringPull?.add(writeKey(colecao, id));
    if (dados) mirrorToFirestore(colecao, id, dados);
  }
  markPending();
  void flush();
}

async function send(uid: string, pending: PendingWrite[], box: Outbox): Promise<void> {
  const upserts = pending.filter((w) => w.dados !== null);
  for (let i = 0; i < upserts.length; i += CHUNK) {
    const chunk = upserts.slice(i, i + CHUNK);
    const { error } = await supabase.from(TABELA).upsert(
      chunk.map((w) => ({
        user_id: uid,
        colecao: w.colecao,
        id: w.id,
        dados: w.dados,
        excluido_em: null,
      })),
    );
    if (error) throw error;
    box.confirm(chunk);
  }

  // Excluir só marca a linha; a tabela nem permite DELETE.
  for (const w of pending.filter((p) => p.dados === null)) {
    const { error } = await supabase
      .from(TABELA)
      .update({ excluido_em: new Date().toISOString() })
      .match({ user_id: uid, colecao: w.colecao, id: w.id });
    if (error) throw error;
    box.confirm([w]);
  }
}

function scheduleRetry(): void {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void sync();
  }, RETRY_MS);
}

/** Envia a fila. Chamadas simultâneas compartilham o mesmo envio. */
export function flush(): Promise<void> {
  flushing ??= (async () => {
    const box = outbox;
    const uid = getSupabaseUid();
    if (!box || !uid) return;
    try {
      let pending = box.list();
      while (pending.length > 0 && box === outbox) {
        await send(uid, pending, box);
        pending = box.list();
      }
      if (box === outbox) markSynced();
    } catch (err) {
      console.warn('[sync] envio falhou, será repetido:', err);
      if (box === outbox) {
        markFailed(true);
        scheduleRetry();
      }
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function fetchAll(uid: string): Promise<Map<string, ServerRow[]>> {
  const byCollection = new Map<string, ServerRow[]>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(TABELA)
      .select('colecao, id, dados')
      .eq('user_id', uid)
      .is('excluido_em', null)
      .order('colecao')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const { colecao, id, dados } of data) {
      const rows = byCollection.get(colecao) ?? [];
      rows.push({ id, dados });
      byCollection.set(colecao, rows);
    }
    if (data.length < PAGE) return byCollection;
  }
}

function pull(): Promise<void> {
  pulling ??= (async () => {
    const box = outbox;
    const uid = getSupabaseUid();
    if (!box || !uid) return;
    const written = new Set(box.keys());
    writtenDuringPull = written;
    try {
      const server = await fetchAll(uid);
      if (box !== outbox) return;
      hydrated = true;
      for (const [colecao, store] of stores) {
        const rows = server.get(colecao) ?? [];
        const prefix = writeKey(colecao, '');
        const keepLocal = new Set(
          [...written].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)),
        );
        store.applyServer(rows, keepLocal);
      }
      if (box.keys().size === 0) markSynced();
    } catch (err) {
      console.warn('[sync] leitura falhou, será repetida:', err);
      if (box === outbox) {
        markFailed(box.keys().size > 0);
        scheduleRetry();
      }
    } finally {
      writtenDuringPull = null;
    }
  })().finally(() => {
    pulling = null;
  });
  return pulling;
}

async function sync(): Promise<void> {
  await flush();
  await pull();
}

function readOwner(): string | null {
  try {
    return localStorage.getItem(CACHE_OWNER_KEY);
  } catch {
    return null;
  }
}

function claimCache(uid: string | null): void {
  // O cache local só vale para quem o gravou; se for o mesmo usuário, fica, e o
  // app abre com os dados mesmo sem rede.
  if (uid && readOwner() === uid) return;
  stores.forEach((s) => s.clear());
  try {
    if (uid) localStorage.setItem(CACHE_OWNER_KEY, uid);
    else localStorage.removeItem(CACHE_OWNER_KEY);
  } catch {
    // ignore
  }
}

onSupabaseUidChange((uid) => {
  hydrated = false;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  outbox = uid ? createOutbox(uid) : null;
  claimCache(uid);
  if (!uid) return;
  // Uma operação do usuário anterior pode estar terminando: espera e recomeça.
  void Promise.all([flushing, pulling]).then(sync);
});

window.addEventListener('online', () => void sync());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void sync();
});
