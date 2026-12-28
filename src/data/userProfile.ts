import { useMemo } from 'react';
import { PERFIL_ID } from '../lib/collections';
import { createCloudStore } from '../utils/createCloudStore';
import type { UserProfile } from '../types/userProfile';

// Coleção de uma linha só. O cache antigo (chave `user-profile`) guardava o
// perfil solto, sem id, por isso a chave é outra.
const store = createCloudStore<UserProfile & { id: string }>(
  'app-alimentacao:user-profile-v2',
  'userProfile',
);

function withoutId(row: (UserProfile & { id: string }) | undefined): UserProfile | null {
  if (!row) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, ...profile } = row;
  return profile;
}

export function getUserProfile(): UserProfile | null {
  return withoutId(store.getById(PERFIL_ID));
}

export function setUserProfile(profile: UserProfile): void {
  store.upsert({ ...profile, updatedAt: new Date().toISOString(), id: PERFIL_ID });
}

export function patchUserProfile(partial: Partial<UserProfile>): void {
  setUserProfile({ ...(getUserProfile() ?? ({} as UserProfile)), ...partial });
}

export function useUserProfile(): UserProfile | null {
  const rows = store.useAll();
  return useMemo(() => withoutId(rows.find((r) => r.id === PERFIL_ID)), [rows]);
}
