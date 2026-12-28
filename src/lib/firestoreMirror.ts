import { doc, setDoc } from 'firebase/firestore';
import { FIRESTORE_NAME, type Colecao, type Dados } from './collections';
import { db } from './firebase';
import { getCurrentUid } from './session';

/**
 * Cópia de cada gravação para o Firestore, só de ida: o app nunca lê daqui.
 *
 * Existe porque o app de Ritual ainda lê o plano, as refeições, as receitas e os
 * ingredientes de `users/{uid}/...`, e para que voltar à versão anterior não
 * perca edições. Exclusões NÃO são espelhadas: nada é apagado do Firebase.
 * Remover quando o app de Ritual ler do Supabase.
 */
export function mirrorToFirestore(colecao: Colecao, id: string, dados: Dados): void {
  const uid = getCurrentUid();
  if (!db || !uid) return;
  const isProfile = colecao === 'userProfile';
  try {
    setDoc(
      doc(db, 'users', uid, FIRESTORE_NAME[colecao], isProfile ? 'main' : id),
      isProfile ? { profile: dados } : dados,
    ).catch((err) => console.warn(`[espelho:${colecao}] falhou:`, err));
  } catch (err) {
    console.warn(`[espelho:${colecao}] inválido:`, err);
  }
}
