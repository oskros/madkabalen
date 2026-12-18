import type { Recipe } from './types'
import type { Diet } from '../supabase/functions/_shared/diet'

export type Category = 'pork' | 'meat' | 'poultry' | 'fish' | 'vegetarian' | 'vegan' | 'other'

export const CATEGORY_LABEL: Record<Category, string> = {
  pork: 'Gris',
  meat: 'Kød',
  poultry: 'Fjerkræ',
  fish: 'Fisk',
  vegetarian: 'Vegetar',
  vegan: 'Vegansk',
  other: 'Ret',
}

const GROUP_CATEGORY: Record<NonNullable<Recipe['main_protein']>, Category | undefined> = {
  pork: 'pork',
  red_meat: 'meat',
  poultry: 'poultry',
  fish: 'fish',
  plant: undefined,
  none: undefined,
}

export function proteinsOf(r: Recipe): Category[] {
  if (r.is_vegan) return ['vegan']
  if (r.is_vegetarian) return ['vegetarian']
  const groups = r.protein_groups ?? (r.main_protein ? [r.main_protein] : [])
  const cats = groups.flatMap((g) => GROUP_CATEGORY[g] ?? [])
  return cats.length ? cats : ['other']
}

export function categoryOf(r: Recipe): Category {
  return proteinsOf(r)[0]
}

const DIET_CATEGORIES: Record<Diet, Category[]> = { veg: ['vegetarian', 'vegan'], vegan: ['vegan'], pesc: ['fish'] }

export function dietDiffers(diet: Diet | undefined, category: Category): boolean {
  return diet !== undefined && !DIET_CATEGORIES[diet].includes(category)
}
