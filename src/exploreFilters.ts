import { OWN_SOURCE } from '../supabase/functions/_shared/planning'
import type { BrowseQuery, Household } from './api'
import { capitalise } from './text'
import { ingredientLabel } from './ingredientNames'
import { QUERY_MAX } from './limits'
import type { Shelf } from './shelfPicks'
import type { Protein, Recipe } from './types'
import { totalMinutes } from './recipeText'
import { CATEGORY_LABEL } from './category'

export type Diet = '' | 'vegetar' | 'vegansk' | 'pescetar'

export type Filters = {
  mealType: string
  ingredients: string[]
  diet: Diet
  dish?: string
  source: string
  maxMinutes: number | null
  season?: boolean
  favourites?: boolean
  protein?: Protein
  kid?: BrowseQuery['kid']
  sort: NonNullable<BrowseQuery['sort']>
}

export type FilterKey = 'type' | 'diet' | 'dish' | 'source' | 'time' | 'season' | 'favourites' | 'protein' | 'kid' | `i-${string}`

export type ActiveFilter = { key: FilterKey; label: string }

export const MEAL_LABEL: Record<string, string> = {
  main: 'Aftensmad', side: 'Tilbehør', condiment: 'Dip og sauce', appetizer: 'Forret', dessert: 'Dessert',
  smorrebrod: 'Smørrebrød og pålæg', baking: 'Bagværk', drink: 'Drikke', snack: 'Slik og snacks', breakfast: 'Morgenmad',
  other: 'Andet',
}
export const DIET_LABEL = { vegetar: 'Vegetar', vegansk: 'Vegansk', pescetar: 'Pescetar' } as const
export const PROTEIN_LABEL: Record<Protein, string> = { fish: CATEGORY_LABEL.fish, poultry: CATEGORY_LABEL.poultry, pork: CATEGORY_LABEL.pork, red_meat: CATEGORY_LABEL.meat, plant: 'Bælgfrugter og tofu' }

export const KID_LABEL = { yes: 'Børnevenlig', maybe: 'Børnevenlig + måske' } as const

export function initialFilters(defaultType: string): Filters {
  return { mealType: defaultType, ingredients: [], diet: '', source: '', maxMinutes: null, sort: 'suggested' }
}

export function resetFilters(f: Filters, defaultType: string): Filters {
  return { ...initialFilters(defaultType), sort: f.sort }
}

export function activeFilters(f: Filters, defaultType: string): ActiveFilter[] {
  return [
    ...(f.mealType !== defaultType ? [{ key: 'type' as const, label: MEAL_LABEL[f.mealType] ?? 'Alle' }] : []),
    ...f.ingredients.map((i) => ({ key: `i-${i}` as const, label: ingredientLabel(i) })),
    ...(f.diet ? [{ key: 'diet' as const, label: DIET_LABEL[f.diet] }] : []),
    ...(f.protein ? [{ key: 'protein' as const, label: PROTEIN_LABEL[f.protein] }] : []),
    ...(f.dish ? [{ key: 'dish' as const, label: capitalise(f.dish) }] : []),
    ...(f.source ? [{ key: 'source' as const, label: f.source === OWN_SOURCE ? 'Egne opskrifter' : f.source }] : []),
    ...(f.maxMinutes ? [{ key: 'time' as const, label: `Højst ${f.maxMinutes} min` }] : []),
    ...(f.season ? [{ key: 'season' as const, label: 'I sæson' }] : []),
    ...(f.favourites ? [{ key: 'favourites' as const, label: 'Favoritter' }] : []),
    ...(f.kid ? [{ key: 'kid' as const, label: KID_LABEL[f.kid] }] : []),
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
    case 'season': return { ...f, season: undefined }
    case 'favourites': return { ...f, favourites: undefined }
    case 'protein': return { ...f, protein: undefined }
    case 'kid': return { ...f, kid: undefined }
  }
  return f
}

export const QUICK_MINUTES = 30

const PICK_SHELF_KEYS = new Set<FilterKey>(['type', 'diet', 'time'])

const fitsDietFilter = (r: Recipe, diet: Diet) =>
  diet === 'vegansk' ? r.is_vegan : diet === 'vegetar' ? r.is_vegetarian : diet === 'pescetar' ? r.is_vegetarian || Boolean(r.is_pescetarian) : true

/**
 * Which shelf dishes to show, or null for no shelves. In Vælg selv for a dinner the shelves stay while only the evening's
 * diet and time narrow the list, and show only dishes that keep them.
 */
export function shelfFilter(f: Filters, defaultType: string, picking: boolean): ((r: Recipe) => boolean) | null {
  const active = activeFilters(f, defaultType)
  if (!picking) return active.length ? null : () => true
  if (f.mealType !== 'main' || !active.every((a) => PICK_SHELF_KEYS.has(a.key))) return null
  return (r) => fitsDietFilter(r, f.diet) && (!f.maxMinutes || (r.active_minutes >= 1 && totalMinutes(r) <= f.maxMinutes))
}

const SHELF_FILTERS: Record<Shelf['key'], Partial<Filters>> = {
  quick: { maxMinutes: QUICK_MINUTES },
  season: { season: true, sort: 'suggested' },
  favourites: { favourites: true, sort: 'suggested' },
}

/** The full list behind a shelf's "Se alle": every dinner, narrowed the way the shelf is. */
export function shelfFilters(f: Filters, shelf: Shelf['key'], defaultType: string): Filters {
  return { ...resetFilters(f, defaultType), mealType: 'main', ...SHELF_FILTERS[shelf] }
}

export function setMealType(f: Filters, mealType: string): Filters {
  return { ...f, mealType, dish: mealType && mealType !== 'main' ? undefined : f.dish }
}

export function pinFirst<T>(values: T[], pinned: T | undefined): T[] {
  return pinned === undefined || !values.includes(pinned) ? values : [pinned, ...values.filter((v) => v !== pinned)]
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
  return !byDiet && h.allergies.length > 0 ? 'Viser også retter med jeres allergier.' : null
}

const DIET_OFF_KEY = 'madplan.explore.dietOff'

export function readByDiet(storage: Pick<Storage, 'getItem'>): boolean {
  return storage.getItem(DIET_OFF_KEY) !== '1'
}

export function keepByDiet(storage: Pick<Storage, 'setItem' | 'removeItem'>, byDiet: boolean) {
  if (byDiet) storage.removeItem(DIET_OFF_KEY)
  else storage.setItem(DIET_OFF_KEY, '1')
}

const RETRY_MAX = 4

const lower = (s: string) => s.toLocaleLowerCase('da-DK')
const retryTerms = (query: string) => [...new Set(lower(query).split(/\s+/).filter((w) => w.length >= 3))].slice(0, RETRY_MAX)

/** Searches worth trying when a search finds nothing: ingredients that start like each word, a word at a time, then each word on its own. */
export function retryWords(query: string, names: string[][]): string[] {
  const words = retryTerms(query)
  const lists = words.map((_, i) => (names[i] ?? []).map(lower))
  const longest = Math.max(0, ...lists.map((l) => l.length))
  const spelled = Array.from({ length: longest }, (_, k) => lists.flatMap((l) => (k < l.length ? [l[k]] : [])))
  const tries = [...spelled.flat(), ...(words.length > 1 ? words : [])]
  return [...new Set(tries)].filter((w) => w !== words.join(' ')).slice(0, RETRY_MAX)
}

/** The start of each word, to look up ingredients spelled like it. */
export const retryPrefixes = (query: string) => retryTerms(query).map((w) => w.slice(0, 3))

export function toQuery(f: Filters, text: string, household = false): BrowseQuery {
  return {
    household,
    query: text.length >= 2 ? text.slice(0, QUERY_MAX) : '',
    ingredients: f.ingredients,
    source: f.source,
    mealType: f.mealType,
    maxMinutes: f.maxMinutes,
    dish: f.dish,
    sort: f.sort,
    vegetarian: f.diet === 'vegetar',
    vegan: f.diet === 'vegansk',
    ...(f.diet === 'pescetar' ? { pescetarian: true } : {}),
    ...(f.protein ? { protein: f.protein } : {}),
    ...(f.season ? { season: true } : {}),
    ...(f.favourites ? { favourites: true } : {}),
    ...(f.kid ? { kid: f.kid } : {}),
  }
}

export const toggleKid = (f: Filters): Filters => ({ ...f, kid: f.kid ? undefined : 'yes' })

export const toggleKidMaybe = (f: Filters): Filters => (f.kid ? { ...f, kid: f.kid === 'maybe' ? 'yes' : 'maybe' } : f)
