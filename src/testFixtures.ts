import type { Plan } from './api'
import { dayNo } from './dates'
import type { Line } from './grocery'
import type { ListItem } from './shoppingLists'
import { DEFAULT_PLAN_SETTINGS, type Recipe, type Dinner } from './types'

export const dish = (id: string, over: Partial<Recipe> = {}) =>
  ({ id, name: id, rating: null, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [], ...over }) as Recipe

export const dinner = (date: string, main: string | null = `r-${date}`, over: Partial<Dinner> = {}): Dinner =>
  ({ day: dayNo(date), date, main: main === null ? null : dish(main), side: null, kept: false, ...over })

export const plan = (id: string | null, dinners: Dinner[], status: Plan['status'] = 'draft'): Plan =>
  ({ id, status, settings: { ...DEFAULT_PLAN_SETTINGS, days: dinners.length }, dinners })

export const listItem = (over: Partial<ListItem> = {}): ListItem => ({
  id: crypto.randomUUID(), list_id: 'L', name: 'Mælk', qty: null, unit: null, amount_text: null, note: null, key: 'mælk',
  category: 'dairy', position: 0, checked_at: null, checked_by: null, added_by: 'me', created_at: '2026-12-06T10:00:00Z',
  plan_id: null, plan_date: null, recipe_id: null, cleared_at: null, pending: false, have_at: null, family: null,
  merged_into_key: null, merged_into_name: null, ...over,
})

export const line = (recipe_id: string, i: number, raw: string, over: Partial<Line> = {}): Line => ({
  recipe_id, ingredient_index: i, raw, name: null, category: 'other',
  parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4', ...over,
})
