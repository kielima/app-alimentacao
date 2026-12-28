import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { ADMIN_EMAIL, auth, db, firebaseConfigured, googleProvider } from './firebase';
import { supabase } from './supabase';

export type AccessStatus = 'pending' | 'approved' | 'rejected';

export interface UserRecord {
  uid: string;
  email: string;
  displayName: string | null;
  photoURL: string | null;
  status: AccessStatus;
  requestedAt?: unknown;
  approvedAt?: unknown;
  approvedBy?: string | null;
}

function requireFirebase(): { authInstance: NonNullable<typeof auth>; dbInstance: NonNullable<typeof db> } {
  if (!firebaseConfigured || !auth || !db) {
    throw new Error('Firebase não configurado.');
  }
  return { authInstance: auth, dbInstance: db };
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export function onAuthStateReady(cb: (user: User | null) => void): Unsubscribe {
  const { authInstance } = requireFirebase();
  return onAuthStateChanged(authInstance, cb);
}

/**
 * Um login só, duas sessões: o popup do Firebase devolve também o ID token do
 * Google, e esse token abre a sessão do Supabase. Para o Supabase aceitá-lo, o
 * Client ID web do projeto Firebase precisa estar na lista de Client IDs do
 * provedor Google (Authentication > Sign In / Providers > Google).
 */
export async function signInWithGoogle(): Promise<void> {
  const { authInstance } = requireFirebase();
  if (!googleProvider) {
    throw new Error('Provider Google não configurado.');
  }
  const result = await signInWithPopup(authInstance, googleProvider);
  const idToken = GoogleAuthProvider.credentialFromResult(result)?.idToken;
  if (!idToken) throw new Error('O Google não devolveu o ID token.');
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
  });
  if (error) throw new Error(`Falha ao entrar no Supabase: ${error.message}`);
  rememberSupabaseUser(data.user.id, data.user.email);
}

export async function signOutUser(): Promise<void> {
  const { authInstance } = requireFirebase();
  forgetSupabaseUser();
  await supabase.auth.signOut({ scope: 'local' });
  await fbSignOut(authInstance);
}

const SUPABASE_USER_KEY = 'app-alimentacao:supabase-user';

function rememberSupabaseUser(id: string, email: string | undefined): void {
  localStorage.setItem(SUPABASE_USER_KEY, JSON.stringify({ id, email }));
}

function forgetSupabaseUser(): void {
  localStorage.removeItem(SUPABASE_USER_KEY);
}

const sameEmail = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * Último uid do Supabase usado neste aparelho com a mesma conta Google. Permite
 * abrir o app na hora: sem rede, o Supabase leva cerca de 30 s para desistir de
 * renovar um token vencido.
 */
export function getRememberedSupabaseUserId(email: string | null): string | null {
  const last = JSON.parse(localStorage.getItem(SUPABASE_USER_KEY) ?? 'null') as {
    id: string;
    email?: string;
  } | null;
  return last && sameEmail(last.email, email) ? last.id : null;
}

/**
 * Uid da sessão do Supabase da mesma conta Google que está no Firebase, ou null
 * quando é preciso entrar de novo. Lança erro se não deu para conferir (sem rede).
 */
export async function getSupabaseUserId(email: string | null): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error && isAuthRetryableFetchError(error)) throw error;
  const user = data.session?.user;
  if (!user || !sameEmail(user.email, email)) return null;
  rememberSupabaseUser(user.id, user.email);
  return user.id;
}

/**
 * Garante que existe um doc users/{uid}. Se não existir, cria como pending.
 * O admin (email hardcoded) é automaticamente aprovado na criação.
 */
export async function ensureUserRecord(user: User): Promise<UserRecord> {
  const { dbInstance } = requireFirebase();
  const ref = doc(dbInstance, 'users', user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return snap.data() as UserRecord;
  }
  const initialStatus: AccessStatus = isAdminEmail(user.email) ? 'approved' : 'pending';
  const record: Omit<UserRecord, 'requestedAt' | 'approvedAt'> & {
    requestedAt: unknown;
    approvedAt: unknown | null;
  } = {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName,
    photoURL: user.photoURL,
    status: initialStatus,
    requestedAt: serverTimestamp(),
    approvedAt: initialStatus === 'approved' ? serverTimestamp() : null,
    approvedBy: initialStatus === 'approved' ? user.uid : null,
  };
  await setDoc(ref, record);
  return record as UserRecord;
}

/**
 * Observa o doc users/{uid} para reagir a mudanças de status em tempo real.
 */
export function subscribeUserRecord(
  uid: string,
  cb: (event:
    | { type: 'data'; record: UserRecord | null }
    | { type: 'error'; error: Error }) => void,
): Unsubscribe {
  const { dbInstance } = requireFirebase();
  return onSnapshot(
    doc(dbInstance, 'users', uid),
    (snap) => {
      cb({ type: 'data', record: snap.exists() ? (snap.data() as UserRecord) : null });
    },
    (err) => {
      console.warn('[auth] subscribeUserRecord error:', err);
      cb({ type: 'error', error: err });
    },
  );
}

/**
 * Lista todos os pendentes (somente admin tem permissão pelas rules).
 */
export function subscribePendingUsers(cb: (users: UserRecord[]) => void): Unsubscribe {
  const { dbInstance } = requireFirebase();
  const q = query(collection(dbInstance, 'users'), where('status', '==', 'pending'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserRecord);
      cb(list);
    },
    (err) => {
      console.warn('[auth] subscribePendingUsers error:', err);
      cb([]);
    },
  );
}

export async function approveUser(uid: string, adminUid: string): Promise<void> {
  const { dbInstance } = requireFirebase();
  await updateDoc(doc(dbInstance, 'users', uid), {
    status: 'approved',
    approvedAt: serverTimestamp(),
    approvedBy: adminUid,
  });
}

export async function rejectUser(uid: string, adminUid: string): Promise<void> {
  const { dbInstance } = requireFirebase();
  await updateDoc(doc(dbInstance, 'users', uid), {
    status: 'rejected',
    approvedAt: serverTimestamp(),
    approvedBy: adminUid,
  });
}

export { GoogleAuthProvider };
