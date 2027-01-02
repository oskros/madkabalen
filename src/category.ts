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

type Part = Pick<Recipe, 'is_vegan' | 'is_vegetarian' | 'protein_groups' | 'main_protein'>

const MEAT_OR_FISH: Category[] = ['pork', 'meat', 'poultry', 'fish']

export function proteinsOf(r: Part): Category[] {
  if (r.is_vegan) return ['vegan']
  if (r.is_vegetarian) return ['vegetarian']
  const groups = r.protein_groups ?? (r.main_protein ? [r.main_protein] : [])
  const cats = groups.flatMap((g) => GROUP_CATEGORY[g] ?? [])
  return cats.length ? cats : ['other']
}

export function categoryOf(r: Recipe): Category {
  return proteinsOf(r)[0]
}

type Plate = { main: Recipe | null; side?: Part | null; staple?: Part | null; topping?: Part | null; addon?: Part | null; sauce?: Part | null }

/** An added protein tip as a part of the plate: a pork tip brings pork. */
export const addonPart = (a: { is_vegetarian: boolean; is_vegan: boolean; kind: string }): Part =>
  ({ is_vegetarian: a.is_vegetarian, is_vegan: a.is_vegan, protein_groups: a.kind === 'pork' ? ['pork'] : [], main_protein: null })

/**
 * The badge describes the whole plate: meat or fish a side, staple, topping, added tip or added sauce brings joins the main's, ahead
 * of a vegetarian or unknown main; a vegan main with a vegetarian side, staple or topping is vegetarian.
 */
export function plateProteins(d: Plate): Category[] {
  if (!d.main) return ['other']
  const main = proteinsOf(d.main)
  const extras = [d.side, d.staple, d.topping, d.addon, d.sauce].filter((p): p is Part => Boolean(p))
  const brought = extras.flatMap((p) => (p.is_vegetarian || p.is_vegan ? [] : proteinsOf(p).filter((c) => MEAT_OR_FISH.includes(c))))
  if (brought.length) return [...new Set([...main.filter((c) => MEAT_OR_FISH.includes(c)), ...brought])]
  if (main[0] === 'vegan' && extras.some((p) => p.is_vegetarian && !p.is_vegan)) return ['vegetarian']
  return main
}

export const plateCategory = (d: Plate): Category => plateProteins(d)[0]

const DIET_CATEGORIES: Record<Diet, Category[]> = { veg: ['vegetarian', 'vegan'], vegan: ['vegan'], pesc: ['fish'] }

/** The plate has something the evening's diet does not allow. */
export function dietDiffers(diet: Diet | undefined, categories: Category[]): boolean {
  return diet !== undefined && categories.some((c) => !DIET_CATEGORIES[diet].includes(c))
}
