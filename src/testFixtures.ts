import type { Plan } from './api'
import { dayNo } from './dates'
import type { Line } from './grocery'
import type { ListItem } from './shoppingLists'
import type { ShopFacts, ShopFactsRow } from './shopFacts'
import shopCsv from './fixtures/ingredient_shopping.csv?raw'
import leadCsv from './fixtures/line_lead_words.csv?raw'
import modifierCsv from './fixtures/line_modifier_words.csv?raw'
import { DEFAULT_PLAN_SETTINGS, type Recipe, type Dinner, type Pools } from './types'
import { composeKey, type Composed, type ComposerNeeds } from '../supabase/functions/_shared/composer'
import { sideFits, type Diet } from '../supabase/functions/_shared/diet'
import { gaps } from '../supabase/functions/_shared/pairing'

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
  merged_into_key: null, merged_into_name: null, kept_apart: false, ...over,
})

const FLAGS = new Set(['whole_joint', 'per_person', 'juice_bottled', 'staple', 'vague', 'sold_frozen', 'keeps_chilled', 'freezer_bread', 'shelf_fish', 'frozen'])
const NUMBERS = new Set(['substitute_rank', 'tbsp_per_pack', 'tin_amount', 'fillet_g', 'fillets_per_tin', 'piece_g', 'juice_tbsp', 'zest_tbsp', 'slices', 'pack_margin', 'stk_head_max'])

/** Snapshot of the ingredient_shopping data the migration loads. */
export function parseShopFacts(csv: string): ShopFactsRow[] {
  const [head, ...rows] = csv.trim().split('\n').map((r) => r.split(','))
  const value = (c: string, v: string) => {
    if (FLAGS.has(c)) return v === 'true'
    if (v === '') return null
    if (c === 'unit_g') return Object.fromEntries(v.split(';').map((p) => [p.split(':')[0], Number(p.split(':')[1])]))
    if (c === 'count_words') return Object.fromEntries(v.split(';').map((p) => p.split(':')))
    return NUMBERS.has(c) ? Number(v) : v
  }
  return rows.map((r) => Object.fromEntries(head.map((c, i) => [c, value(c, r[i])])) as ShopFactsRow)
}

export const SHOP_FACTS = parseShopFacts(shopCsv)

/** Snapshot of the line_lead_words rows the migration loads (oar_configs alembic/data/line_lead_words). */
export const LEAD_WORDS: ReadonlySet<string> = new Set(leadCsv.trim().split('\n').slice(1).map((r) => r.split(',')[0]))
/** Snapshot of the line_modifier_words rows the amount parser reads (api.modifierWords). */
export const MODIFIER_WORDS: string[] = modifierCsv.trim().split('\n').slice(1).map((r) => r.split(','))
  .filter(([, kind]) => ['size', 'state', 'colour', 'prep'].includes(kind)).map(([word]) => word)
const SHOP_BY_NAME = new Map(SHOP_FACTS.map((r) => [r.name, r]))
export const factsFor = (name: string | null | undefined): ShopFacts | null => (name && SHOP_BY_NAME.get(name)) || null

/** A grocery line, with the shopping facts its ingredient has in the snapshot unless given. */
export const line = (recipe_id: string, i: number, raw: string, over: Partial<Line> = {}): Line => {
  const base: Line = {
    recipe_id, ingredient_index: i, raw, name: null, category: 'other',
    parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4', ...over,
  }
  const shop = 'shop' in over ? over.shop ?? null : factsFor(base.name)
  return { ...base, shop, buy: 'buy' in over ? over.buy ?? null : factsFor(shop?.buy_as) }
}

type PoolsWithSides = Omit<Pools, 'composed' | 'sideCards'> & { sides?: Recipe[]; needs?: (main: Recipe) => Partial<ComposerNeeds>; plated?: Recipe[] }

const DIETS: (Diet | undefined)[] = [undefined, 'veg', 'vegan', 'pesc']
const sideFitsDiet = (m: Recipe, s: Recipe, diet: Diet | undefined) => sideFits(dishDietOf(m), dishDietOf(s), diet)
const dishDietOf = (r: Recipe) => ({ vegan: r.is_vegan, vegetarian: r.is_vegetarian, pescetarian: Boolean(r.is_pescetarian) })

/**
 * Pools as the composer would fill them: every main ranks `sides` in their order for each evening diet they fit, and
 * lacks what its pairing tags lack (or, untagged, a side when `needs_side` is set), unless `needs` says otherwise.
 * `plated` are mains already on the plan, composed but never drawn.
 */
export function composedPools(p: PoolsWithSides, include: string[] = []): Pools & { sides: Recipe[] } {
  const sides = p.sides ?? []
  const mains = [...(p.plated ?? []), ...p.mains, ...p.veg, ...(p.vegan ?? []), ...(p.pesc ?? []), ...(p.favourites ?? []), ...Object.values(p.include ?? {}).flatMap((x) => x.mains)]
  const composed = new Map<string, Composed>()
  for (const m of mains) {
    for (const diet of DIETS) {
      const lacks = m.pairing ? gaps(m.pairing) : []
      const needs: ComposerNeeds = {
        starch_gap: lacks.includes('stivelse'), staple: null, starch_open: false, veg_gap: lacks.includes('groent'), fresh_gap: lacks.includes('friskhed'),
        protein_need: 'ok', protein_g: null, dinner_protein: 20, needs_side: m.pairing ? lacks.some((d) => d !== 'stivelse') || Boolean(m.pairing.wants_side) : m.needs_side, wants_side: Boolean(m.pairing?.wants_side), ...p.needs?.(m),
      }
      const ranked = sides.filter((s) => s.id !== m.id && sideFitsDiet(m, s, diet)).map((s, i) => ({
        id: s.id, score: sides.length - i, protein_g: 0, heroes: s.heroes, proteins: s.proteins, active_minutes: s.active_minutes, fills: [],
        includes: include.filter((x) => s.ingredient_names?.includes(x)),
      }))
      composed.set(composeKey(m.id, diet), { main_id: m.id, needs, sides: ranked })
    }
  }
  const { needs: _needs, plated: _plated, ...rest } = p
  return { ...rest, sides, composed, sideCards: new Map(sides.map((s) => [s.id, s])) }
}
