import { useMemo } from 'react';
import { useTenantData } from '../../context/TenantDataContext';

export function useRecipes() {
  const { recipes, recipesLoading } = useTenantData();
  return { recipes, loading: recipesLoading };
}

export function useRecipe(id: string | undefined) {
  const { recipes, recipesLoading } = useTenantData();

  const recipe = useMemo(
    () => (id ? recipes.find((r) => r.id === id) ?? null : null),
    [recipes, id]
  );

  return { recipe, loading: recipesLoading };
}
