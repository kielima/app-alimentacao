import { createCloudStore } from '../utils/createCloudStore';
import type { HouseholdItem } from '../types/household';

const store = createCloudStore<HouseholdItem>('app-alimentacao:household-items', 'householdItems');

export const getHouseholdItems = store.getAll;
export const getHouseholdItem = store.getById;
export const upsertHouseholdItem = store.upsert;
export const replaceHouseholdItems = store.replace;
export const useHouseholdItems = store.useAll;

/** Excluir manda para o Backlog; quem já está no Backlog some do app. */
export function deleteHouseholdItem(id: string): void {
  const item = store.getById(id);
  if (item && item.status !== 'backlog') {
    store.upsert({ ...item, status: 'backlog', checked: false });
  } else {
    store.remove(id);
  }
}
