import { createCloudStore } from '../utils/createCloudStore';
import { ingredientStatus, type Ingredient } from '../types/ingredient';

const store = createCloudStore<Ingredient>('app-alimentacao:user-ingredients', 'userIngredients');

export const getUserIngredients = store.getAll;
export const getUserIngredientById = store.getById;
export const upsertUserIngredient = store.upsert;
export const replaceUserIngredients = store.replace;
export const useUserIngredients = store.useAll;

/** Excluir manda para o Backlog; quem já está no Backlog some do app. */
export function deleteUserIngredient(id: string): void {
  const item = store.getById(id);
  if (item && ingredientStatus(item) !== 'backlog') {
    store.upsert({ ...item, status: 'backlog', checked: false });
  } else {
    store.remove(id);
  }
}
