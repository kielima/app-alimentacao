import { createCloudStore } from '../utils/createCloudStore';
import type { Recipe } from '../types/recipe';

const store = createCloudStore<Recipe>('app-alimentacao:user-recipes', 'userRecipes');

export const getUserRecipes = store.getAll;
export const getUserRecipeById = store.getById;
export const upsertUserRecipe = store.upsert;
export const deleteUserRecipe = store.remove;
export const replaceUserRecipes = store.replace;
export const useUserRecipes = store.useAll;
