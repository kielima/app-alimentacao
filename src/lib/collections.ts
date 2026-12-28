/** Coleções do app no Supabase (coluna `colecao`) e o nome de cada uma no Firestore. */
export const FIRESTORE_NAME = {
  userIngredients: 'userIngredients',
  householdItems: 'householdItems',
  markets: 'markets',
  userRecipes: 'recipes',
  recipeCategories: 'recipeCategories',
  userMeals: 'userMeals',
  mealPlans: 'mealPlan',
  userProfile: 'profile',
  offContributions: 'offContributions',
  hiddenIngredients: 'hiddenIngredients',
  hiddenRecipes: 'hiddenRecipes',
} as const;

export type Colecao = keyof typeof FIRESTORE_NAME;

export const COLECOES = Object.keys(FIRESTORE_NAME) as Colecao[];

/** Id da linha única do perfil no Supabase (no Firestore é `profile/main`). */
export const PERFIL_ID = 'perfil';

export type Dados = Record<string, unknown>;
