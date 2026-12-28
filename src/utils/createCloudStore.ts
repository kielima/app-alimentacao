import { useEffect, useState } from 'react';
import type { Colecao, Dados } from '../lib/collections';
import { isHydrated, registerStore, save } from '../lib/cloudSync';

/**
 * Cache local síncrono (memória + localStorage) de uma coleção do Supabase.
 * - Reads são imediatos; o servidor atualiza o cache via lib/cloudSync.
 * - Writes atualizam o cache na hora e vão para a fila de envio.
 */
export function createCloudStore<T extends { id: string }>(storageKey: string, colecao: Colecao) {
  const listeners = new Set<() => void>();

  function readCache(): T[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  let cache: T[] = readCache();

  function setCache(list: T[]) {
    cache = list;
    try {
      localStorage.setItem(storageKey, JSON.stringify(list));
    } catch {
      // ignore quota errors
    }
    listeners.forEach((l) => l());
  }

  function toWrite(item: T): { id: string; dados: Dados } {
    const { id, ...dados } = item;
    return { id, dados };
  }

  registerStore(colecao, {
    applyServer(rows, keepLocal) {
      const next = [
        ...rows.filter((r) => !keepLocal.has(r.id)).map((r) => ({ ...r.dados, id: r.id }) as T),
        ...cache.filter((item) => keepLocal.has(item.id)),
      ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      // Notifica sempre (há quem espere a primeira leitura), mas só troca as
      // referências quando algo mudou.
      setCache(JSON.stringify(next) === JSON.stringify(cache) ? cache : next);
    },
    clear: () => setCache([]),
  });

  function getAll(): T[] {
    return cache;
  }

  function getById(id: string): T | undefined {
    return cache.find((r) => r.id === id);
  }

  function merge(items: T[]): T[] {
    const byId = new Map(cache.map((r) => [r.id, r]));
    items.forEach((item) => byId.set(item.id, item));
    return [...byId.values()];
  }

  function upsert(item: T): void {
    setCache(merge([item]));
    save(colecao, [toWrite(item)]);
  }

  function remove(id: string): void {
    setCache(cache.filter((r) => r.id !== id));
    save(colecao, [{ id, dados: null }]);
  }

  function replace(list: T[]): void {
    // Proteção contra perda de dados: antes da primeira leitura do servidor o
    // cache pode estar incompleto, então nada é excluído com base nele.
    if (!isHydrated()) {
      console.error(
        `[store:${colecao}] replace() sem excluir: dados ainda não carregados do servidor.`,
      );
      setCache(merge(list));
      save(colecao, list.map(toWrite));
      return;
    }
    const newIds = new Set(list.map((r) => r.id));
    const removed = cache.filter((r) => !newIds.has(r.id));
    setCache(list);
    save(colecao, [...removed.map((r) => ({ id: r.id, dados: null })), ...list.map(toWrite)]);
  }

  function useAll(): T[] {
    const [items, setItems] = useState<T[]>(() => cache);
    useEffect(() => {
      const listener = () => setItems([...cache]);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }, []);
    return items;
  }

  return { getAll, getById, upsert, remove, replace, useAll, isHydrated };
}
