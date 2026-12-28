import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ensureUserRecord,
  getRememberedSupabaseUserId,
  getSupabaseUserId,
  isAdminEmail,
  onAuthStateReady,
  signInWithGoogle,
  signOutUser,
  subscribeUserRecord,
  type AccessStatus,
  type UserRecord,
} from '../lib/auth';
import { firebaseConfigured } from '../lib/firebase';
import { copyFirestoreOnce } from '../lib/firestoreCopy';
import { setCurrentUid, setSupabaseUid } from '../lib/session';
import { supabase } from '../lib/supabase';

export type AuthState =
  | { phase: 'loading' }
  | { phase: 'unconfigured' }
  | { phase: 'signed-out' }
  | { phase: 'pending'; user: User; record: UserRecord }
  | { phase: 'rejected'; user: User; record: UserRecord }
  | { phase: 'approved'; user: User; record: UserRecord; isAdmin: boolean }
  | { phase: 'error'; user: User; message: string };

export interface UseAuth {
  state: AuthState;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  signInError: string | null;
  signingIn: boolean;
}

/** Desliga os dados dos dois serviços. */
function clearUids(): void {
  setSupabaseUid(null);
  setCurrentUid(null);
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  // Erros da API do Supabase são objetos simples com `message`.
  const message = (err as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && message) return message;
  return fallback;
}

export function useAuth(): UseAuth {
  const [state, setState] = useState<AuthState>(() =>
    firebaseConfigured ? { phase: 'loading' } : { phase: 'unconfigured' },
  );
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  // Liga a conta já aprovada no Firebase aos dados no Supabase.
  const connectRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!firebaseConfigured) {
      clearUids();
      return;
    }

    let recordUnsub: (() => void) | null = null;
    let cancelled = false;

    async function connect(user: User, record: UserRecord): Promise<void> {
      const current = connectRef.current;
      const stale = () => cancelled || connectRef.current !== current;
      try {
        const remembered = getRememberedSupabaseUserId(user.email);
        const supabaseUid = remembered ?? (await getSupabaseUserId(user.email));
        if (stale()) return;
        if (!supabaseUid) {
          clearUids();
          setState({ phase: 'signed-out' });
          return;
        }
        if (remembered) {
          // Abre já com os dados do aparelho e confere a sessão em paralelo.
          getSupabaseUserId(user.email).then(
            (uid) => {
              if (uid || stale()) return;
              clearUids();
              setState({ phase: 'signed-out' });
            },
            (err) => console.warn('[useAuth] sessão do Supabase não conferida:', err),
          );
        }
        await copyFirestoreOnce(user.uid, supabaseUid);
        if (stale()) return;
        setCurrentUid(user.uid);
        setSupabaseUid(supabaseUid);
        setState({ phase: 'approved', user, record, isAdmin: isAdminEmail(user.email) });
      } catch (err) {
        console.error('[useAuth] Falha ao abrir os dados no Supabase:', err);
        if (stale()) return;
        clearUids();
        setState({
          phase: 'error',
          user,
          message: errorMessage(err, 'Falha ao abrir seus dados no Supabase.'),
        });
      }
    }

    // Sessão encerrada ou revogada: pede login de novo. O que ainda não foi
    // enviado continua na fila deste aparelho.
    const { data: supabaseAuth } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT' || cancelled) return;
      clearUids();
      setState({ phase: 'signed-out' });
    });

    const unsubAuth = onAuthStateReady(async (user) => {
      if (recordUnsub) {
        recordUnsub();
        recordUnsub = null;
      }
      connectRef.current = null;
      if (!user) {
        clearUids();
        if (!cancelled) setState({ phase: 'signed-out' });
        return;
      }
      try {
        await ensureUserRecord(user);
      } catch (err) {
        console.error('[useAuth] Falha ao garantir users/{uid}:', err);
        if (!cancelled) {
          clearUids();
          setState({
            phase: 'error',
            user,
            message: errorMessage(
              err,
              'Falha ao criar seu registro de usuário. Verifique as Firestore rules.',
            ),
          });
        }
        return;
      }
      if (cancelled) return;
      recordUnsub = subscribeUserRecord(user.uid, (event) => {
        if (event.type === 'error') {
          clearUids();
          setState({
            phase: 'error',
            user,
            message: errorMessage(
              event.error,
              'Falha ao ler seu registro de usuário. Verifique as Firestore rules.',
            ),
          });
          return;
        }
        const record = event.record;
        if (!record) {
          // doc ainda não existe (eventual consistency). Mantém estado anterior.
          return;
        }
        const status: AccessStatus = record.status;
        if (status === 'approved') {
          connectRef.current = () => connect(user, record);
          void connectRef.current();
        } else if (status === 'rejected') {
          connectRef.current = null;
          clearUids();
          setState({ phase: 'rejected', user, record });
        } else {
          connectRef.current = null;
          clearUids();
          setState({ phase: 'pending', user, record });
        }
      });
    });

    return () => {
      cancelled = true;
      unsubAuth();
      supabaseAuth.subscription.unsubscribe();
      if (recordUnsub) recordUnsub();
      clearUids();
    };
  }, []);

  const signIn = useCallback(async () => {
    setSignInError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      await connectRef.current?.();
    } catch (err) {
      setSignInError(errorMessage(err, 'Erro ao entrar.'));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.warn('[useAuth] signOut error:', err);
    }
  }, []);

  return { state, signIn, signOut, signInError, signingIn };
}
