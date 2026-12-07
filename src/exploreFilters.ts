import type { BrowseQuery, Household } from './api'

export type Diet = '' | 'vegetar' | 'vegansk'

export type Filters = {
  mealType: string
  ingredients: string[]
  diet: Diet
  dish?: string
  source: string
  maxMinutes: number | null
  sort: NonNullable<BrowseQuery['sort']>
}

export type FilterKey = 'type' | 'diet' | 'dish' | 'source' | 'time' | `i-${string}`

export type ActiveFilter = { key: FilterKey; label: string }

export const mealLabel: Record<string, string> = { main: 'Aftensmad', side: 'Tilbehør', appetizer: 'Forret', dessert: 'Dessert', other: 'Andet' }
const dietLabel = { vegetar: 'Vegetar', vegansk: 'Vegansk' } as const

export function initialFilters(defaultType: string): Filters {
  return { mealType: defaultType, ingredients: [], diet: '', source: '', maxMinutes: null, sort: 'suggested' }
}

export function resetFilters(f: Filters, defaultType: string): Filters {
  return { ...initialFilters(defaultType), sort: f.sort }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function activeFilters(f: Filters, defaultType: string, ingredientName: (v: string) => string): ActiveFilter[] {
  return [
    ...(f.mealType !== defaultType ? [{ key: 'type' as const, label: mealLabel[f.mealType] ?? 'Alle' }] : []),
    ...f.ingredients.map((i) => ({ key: `i-${i}` as const, label: ingredientName(i) })),
    ...(f.diet ? [{ key: 'diet' as const, label: dietLabel[f.diet] }] : []),
    ...(f.dish ? [{ key: 'dish' as const, label: capitalise(f.dish) }] : []),
    ...(f.source ? [{ key: 'source' as const, label: f.source }] : []),
    ...(f.maxMinutes ? [{ key: 'time' as const, label: `Højst ${f.maxMinutes} min` }] : []),
  ]
}

export function withoutFilter(f: Filters, key: FilterKey, defaultType: string): Filters {
  if (key.startsWith('i-')) return { ...f, ingredients: f.ingredients.filter((i) => `i-${i}` !== key) }
  switch (key) {
    case 'type': return { ...f, mealType: defaultType }
    case 'diet': return { ...f, diet: '' }
    case 'dish': return { ...f, dish: undefined }
    case 'source': return { ...f, source: '' }
    case 'time': return { ...f, maxMinutes: null }
  }
  return f
}

export function setMealType(f: Filters, mealType: string): Filters {
  return { ...f, mealType, dish: mealType && mealType !== 'main' ? undefined : f.dish }
}

export function toggled(list: string[], value: string, max: number): string[] {
  if (list.includes(value)) return list.filter((x) => x !== value)
  return list.length >= max ? list : [...list, value]
}

export function toggleIngredient(f: Filters, value: string, max: number): Filters {
  const ingredients = toggled(f.ingredients, value, max)
  return ingredients === f.ingredients ? f : { ...f, ingredients }
}

type DietRules = Pick<Household, 'avoid_groups' | 'avoid' | 'allergies'>

export const hasDiet = (h: DietRules) => h.avoid_groups.length + h.avoid.length + h.allergies.length > 0

export function allergyNotice(h: DietRules, byDiet: boolean): string | null {
  return !byDiet && h.allergies.length > 0 ? 'Viser alle opskrifter, også med jeres allergier.' : null
}

const dietOffKey = 'madplan.explore.dietOff'

export function readByDiet(storage: Pick<Storage, 'getItem'>): boolean {
  return storage.getItem(dietOffKey) !== '1'
}

export function keepByDiet(storage: Pick<Storage, 'setItem' | 'removeItem'>, byDiet: boolean) {
  if (byDiet) storage.removeItem(dietOffKey)
  else storage.setItem(dietOffKey, '1')
}

export function toQuery(f: Filters, text: string, household = false): BrowseQuery {
  return {
    household,
    query: text.length >= 2 ? text.slice(0, 60) : '',
    ingredients: f.ingredients,
    source: f.source,
    mealType: f.mealType,
    maxMinutes: f.maxMinutes,
    dish: f.dish,
    sort: f.sort,
    vegetarian: f.diet === 'vegetar',
    vegan: f.diet === 'vegansk',
  }
}

export function sameResults(a: Filters, b: Filters): boolean {
  return JSON.stringify(toQuery(a, '')) === JSON.stringify(toQuery(b, ''))
}
