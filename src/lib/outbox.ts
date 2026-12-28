import type { Colecao, Dados } from './collections';

/** Gravação feita neste aparelho e ainda não confirmada pelo Supabase. */
export interface PendingWrite {
  colecao: Colecao;
  id: string;
  /** null = exclusão. */
  dados: Dados | null;
  /** Muda a cada gravação: só sai da fila a versão que foi mesmo enviada. */
  version: string;
}

type Queue = Record<string, PendingWrite>;

export const writeKey = (colecao: string, id: string) => `${colecao}/${id}`;

/**
 * Fila persistida em localStorage, uma por usuário. Relê o localStorage a cada
 * operação para que duas abas abertas não sobrescrevam a fila uma da outra.
 */
export function createOutbox(uid: string) {
  const storageKey = `app-alimentacao:outbox:${uid}`;
  // Usada só quando o localStorage recusa a gravação (cota, modo privado).
  let memory: Queue | null = null;

  function read(): Queue {
    if (memory) return memory;
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Queue;
    } catch {
      return {};
    }
  }

  function write(queue: Queue): void {
    try {
      localStorage.setItem(storageKey, JSON.stringify(queue));
      memory = null;
    } catch {
      memory = queue;
    }
  }

  return {
    list: (): PendingWrite[] => Object.values(read()),
    keys: (): Set<string> => new Set(Object.keys(read())),
    add(writes: Omit<PendingWrite, 'version'>[]): void {
      const queue = read();
      for (const w of writes) {
        queue[writeKey(w.colecao, w.id)] = { ...w, version: crypto.randomUUID() };
      }
      write(queue);
    },
    confirm(sent: PendingWrite[]): void {
      const queue = read();
      for (const w of sent) {
        const key = writeKey(w.colecao, w.id);
        if (queue[key]?.version === w.version) delete queue[key];
      }
      write(queue);
    },
  };
}

export type Outbox = ReturnType<typeof createOutbox>;
