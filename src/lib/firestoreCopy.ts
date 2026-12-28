import { collection, getDocsFromServer } from 'firebase/firestore';
import type { Ingredient } from '../types/ingredient';
import { COLECOES, FIRESTORE_NAME, PERFIL_ID, type Colecao, type Dados } from './collections';
import {
  migrateLegacyDispensaData,
  type LegacyPantryItem,
  type LegacyShoppingItem,
} from './dispensaMigration';
import { db } from './firebase';
import { supabase, TABELA } from './supabase';

const MARKER = { colecao: 'meta', id: 'copia-firestore' };
const CHUNK = 100;

interface Row {
  colecao: Colecao;
  id: string;
  dados: Dados;
}

const localFlag = (uid: string) => `app-alimentacao:firestore-copiado:${uid}`;

async function readCollection(firebaseUid: string, name: string): Promise<(Dados & { id: string })[]> {
  if (!db) throw new Error('Firebase não configurado.');
  // Sempre do servidor: o cache offline do Firestore pode estar incompleto.
  const snap = await getDocsFromServer(collection(db, 'users', firebaseUid, name));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

function toRow(colecao: Colecao, { id, ...dados }: Dados & { id: string }): Row {
  if (colecao === 'userProfile') {
    return { colecao, id: PERFIL_ID, dados: (dados.profile ?? {}) as Dados };
  }
  return { colecao, id, dados };
}

async function readFirestore(firebaseUid: string): Promise<Row[]> {
  const [pantry, shopping, ...lists] = await Promise.all([
    readCollection(firebaseUid, 'pantry'),
    readCollection(firebaseUid, 'shoppingList'),
    ...COLECOES.map((c) => readCollection(firebaseUid, FIRESTORE_NAME[c])),
  ]);
  const rows = new Map<string, Row>();
  const add = (row: Row) => rows.set(`${row.colecao}/${row.id}`, row);
  COLECOES.forEach((colecao, i) => {
    for (const item of lists[i]) {
      if (colecao === 'userProfile' && item.id !== 'main') continue;
      add(toRow(colecao, item));
    }
  });

  // Contas que nunca abriram a versão que juntou dispensa e lista de compras
  // ainda têm as duas coleções antigas.
  if (pantry.length > 0 || shopping.length > 0) {
    const ingredients = lists[COLECOES.indexOf('userIngredients')] as unknown as Ingredient[];
    const legacy = migrateLegacyDispensaData(
      ingredients,
      pantry as unknown as LegacyPantryItem[],
      shopping as unknown as LegacyShoppingItem[],
    );
    legacy.updatedIngredients.forEach((i) =>
      add(toRow('userIngredients', i as unknown as Dados & { id: string })),
    );
    legacy.householdItems.forEach((i) =>
      add(toRow('householdItems', i as unknown as Dados & { id: string })),
    );
  }
  return [...rows.values()];
}

async function countRows(uid: string, colecao: Colecao): Promise<number> {
  const { count, error } = await supabase
    .from(TABELA)
    .select('id', { count: 'exact', head: true })
    .match({ user_id: uid, colecao });
  if (error) throw error;
  return count ?? 0;
}

/**
 * Copia, uma única vez por conta, tudo o que está no Firestore para o Supabase.
 * O Firestore só é lido. A marca de "copiado" só é gravada depois de conferir a
 * contagem de cada coleção; se algo falhar antes disso, a próxima abertura
 * repete a cópia sem sobrescrever o que já chegou.
 */
export async function copyFirestoreOnce(firebaseUid: string, uid: string): Promise<void> {
  const flag = localFlag(uid);
  if (localStorage.getItem(flag)) return;

  const { data: marker, error: markerError } = await supabase
    .from(TABELA)
    .select('id')
    .match({ user_id: uid, ...MARKER })
    .maybeSingle();
  if (markerError) throw markerError;

  if (!marker) {
    const rows = await readFirestore(firebaseUid);
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await supabase
        .from(TABELA)
        .upsert(
          rows.slice(i, i + CHUNK).map((r) => ({ ...r, user_id: uid })),
          { onConflict: 'user_id,colecao,id', ignoreDuplicates: true },
        );
      if (error) throw error;
    }

    const totals: Partial<Record<Colecao, number>> = {};
    for (const colecao of COLECOES) {
      const expected = rows.filter((r) => r.colecao === colecao).length;
      const found = await countRows(uid, colecao);
      if (found < expected) {
        throw new Error(`Cópia incompleta em ${colecao}: ${found} de ${expected}.`);
      }
      totals[colecao] = expected;
    }
    const { error } = await supabase
      .from(TABELA)
      .upsert({ user_id: uid, ...MARKER, dados: { copiado_em: new Date().toISOString(), totals } });
    if (error) throw error;
  }
  localStorage.setItem(flag, '1');
}
