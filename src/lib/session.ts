// Pub/sub central com o uid do usuário aprovado, um canal por serviço:
// - Firebase: docs compartilhados com o app de Ritual (água, treino) e o espelho.
// - Supabase: todos os dados do app (lib/cloudSync.ts).

type Listener = (uid: string | null) => void;

function createUidChannel() {
  let current: string | null = null;
  const listeners = new Set<Listener>();
  return {
    get: () => current,
    set(uid: string | null): void {
      if (uid === current) return;
      current = uid;
      listeners.forEach((l) => l(uid));
    },
    onChange(cb: Listener): () => void {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

const firebaseUid = createUidChannel();
export const getCurrentUid = firebaseUid.get;
export const setCurrentUid = firebaseUid.set;
export const onUidChange = firebaseUid.onChange;

const supabaseUid = createUidChannel();
export const getSupabaseUid = supabaseUid.get;
export const setSupabaseUid = supabaseUid.set;
export const onSupabaseUidChange = supabaseUid.onChange;
