import { sideFits, type Diet, type DishDiet } from './diet.ts'
import { covers, gaps, type Pairing } from './pairing.ts'
import { fitsTime } from './planning.ts'

/** A sauce the household may eat, from a sauce family that pairs with something. */
export type Sauce = {
  id: string; name: string; family: string; is_vegetarian: boolean; is_vegan: boolean; is_pescetarian: boolean
  /** kcal per person: one portion of its kind; null or absent when unknown. */
  kcal?: number | null
  active_minutes?: number | null
  passive_minutes?: number | null
}

/**
 * The shop product a sauce family is bought as, standing in for any recipe of the family ("mango chutney" for a
 * Hokkaido chutney): one portion of the family's kind a person, its kcal, its diet, and whether the household may eat it.
 */
export type BoughtSauce = {
  ingredient: string; name: string; grams: number; kcal: number | null
  is_vegetarian: boolean; is_vegan: boolean; is_pescetarian: boolean; allowed: boolean
}

/**
 * An approved pair: the sauce family beside a dish family or a side family, in `months` only (null: all year).
 * `ignores_own_sauce`: it holds even when the main has its own sauce. `needs_gap`: only when the evening lacks it.
 */
export type SaucePair = {
  family: string
  dish_family: string | null
  side_family: string | null
  months: number[] | null
  ignores_own_sauce: boolean
  needs_gap: 'friskhed' | null
}

/** What sauce_kit() gives: the household's sauces, the approved pairs, each staple's side family, and each family's product. */
export type SauceKit = { sauces: Sauce[]; pairs: SaucePair[]; staples: Record<string, string>; bought?: Record<string, BoughtSauce> }

type Dish = { id: string; pairing?: Pairing | null }

export type SauceDinner = { date: string; main: Dish | null; side: Dish | null; staple?: { id: string } | null }

/** Stews, soups, pasta, pizza and other dishes that carry their own sauce never get one, whatever the side. */
const NO_SAUCE_FAMILY = 'anden_ret'

export const NO_SAUCES: SauceKit = { sauces: [], pairs: [], staples: {}, bought: {} }

export function sauceKit(data: unknown): SauceKit {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  return Array.isArray(d.condiments) && Array.isArray(d.pairs)
    ? { sauces: d.condiments as Sauce[], pairs: d.pairs as SaucePair[], staples: (d.staples ?? {}) as Record<string, string>, bought: (d.bought ?? {}) as Record<string, BoughtSauce> }
    : NO_SAUCES
}

export const sauceDiet = (s: Sauce): DishDiet => ({ vegan: s.is_vegan, vegetarian: s.is_vegetarian, pescetarian: s.is_pescetarian })

const monthOf = (date: string) => Number(date.slice(5, 7))

/** The side families on the plate: the side recipe's when its tag is sure, and the staple's. */
function sideFamilies(kit: SauceKit, d: SauceDinner): string[] {
  const p = d.side?.pairing
  return [
    ...(p?.family_sure && p.side_family ? [p.side_family] : []),
    ...(d.staple && kit.staples[d.staple.id] ? [kit.staples[d.staple.id]] : []),
  ]
}

/** The evening lacks something fresh when the main is heavy without it and the side does not bring it. */
const lacksFresh = (main: Pairing, side: Pairing | null | undefined) =>
  gaps(main).includes('friskhed') && !(side && covers(side).includes('friskhed'))

/**
 * The sauce families that may go beside this dinner. A pair needs a sure family on the main or on the plate's side,
 * the dinner's month, a main that wants a sauce (unless the pair holds beside the main's own sauce), and, when it asks
 * for it, an evening that lacks something fresh. The main's own pairs come first; a side triggers a sauce only when
 * the main has none.
 */
export function sauceFamilies(kit: SauceKit, d: SauceDinner): string[] {
  const main = d.main?.pairing
  if (!main || main.dish_family === NO_SAUCE_FAMILY) return []
  const month = monthOf(d.date)
  const ok = (p: SaucePair) =>
    (!p.months || p.months.includes(month))
    && (main.needs_condiment || p.ignores_own_sauce)
    && (p.needs_gap !== 'friskhed' || lacksFresh(main, d.side?.pairing))
  const own = main.family_sure && main.dish_family
    ? kit.pairs.filter((p) => p.dish_family === main.dish_family && ok(p))
    : []
  const sides = sideFamilies(kit, d)
  const pairs = own.length ? own : kit.pairs.filter((p) => p.side_family !== null && sides.includes(p.side_family) && ok(p))
  return [...new Set(pairs.map((p) => p.family))].sort()
}

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

const rotate = <T>(xs: T[], at: number) => [...xs.slice(at), ...xs.slice(0, at)]

/**
 * "Passer med": the sauces for the dinner, the pick first. A family first, then a recipe of it, so a family with many
 * recipes is not favoured; both picks follow the dinner's date and main, so a dinner keeps its sauce and another plan
 * varies. After the pick the families take turns. A sauce must fit the evening's diet the way a side does.
 */
export function sauceOptions(kit: SauceKit, d: SauceDinner, mainDiet: DishDiet, diet: Diet | undefined): Sauce[] {
  if (!d.main) return []
  const families = sauceFamilies(kit, d)
  const fitting = kit.sauces.filter((s) => families.includes(s.family) && s.id !== d.side?.id && sideFits(mainDiet, sauceDiet(s), diet))
  const usable = [...new Set(fitting.map((s) => s.family))].sort()
  if (!usable.length) return []
  const seed = `${d.date}|${d.main.id}`
  const lists = rotate(usable, hash(seed) % usable.length).map((family) => {
    const recipes = fitting.filter((s) => s.family === family).sort((a, b) => a.id.localeCompare(b.id))
    return rotate(recipes, hash(`${seed}|${family}`) % recipes.length)
  })
  const longest = Math.max(...lists.map((l) => l.length))
  return Array.from({ length: longest }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i]] : []))).flat()
}

export const pickSauce = (kit: SauceKit, d: SauceDinner, mainDiet: DishDiet, diet: Diet | undefined): Sauce | null =>
  sauceOptions(kit, d, mainDiet, diet)[0] ?? null

/** The sauce the family rotated to, else the pick, and the one after it, round to the first. */
export function sauceChoice(options: Sauce[], chosen: string | null | undefined): { shown: Sauce | null; next: Sauce | null } {
  const at = Math.max(0, options.findIndex((s) => s.id === chosen))
  return { shown: options[at] ?? null, next: options.length > 1 ? options[(at + 1) % options.length] : null }
}

/** The product the sauce is bought as, when its family has one the evening can have. */
export function boughtSauce(kit: SauceKit, sauce: Pick<Sauce, 'family'>, mainDiet: DishDiet, diet: Diet | undefined): BoughtSauce | null {
  const b = kit.bought?.[sauce.family]
  return b && b.allowed && sideFits(mainDiet, { vegan: b.is_vegan, vegetarian: b.is_vegetarian, pescetarian: b.is_pescetarian }, diet) ? b : null
}

type Timed = { active_minutes?: number | null; passive_minutes?: number | null }

/**
 * Whether the sauce is bought unless the family says otherwise: when it has a product and the evening's time limit does
 * not hold with the main and the sauce's recipe, working times added and waits overlapping, as for a homemade staple.
 */
export function boughtByDefault(main: Timed, sauce: Timed, bought: BoughtSauce | null, limit: number | null): boolean {
  return Boolean(bought) && !fitsTime((main.active_minutes ?? 0) + (sauce.active_minutes ?? 0), Math.max(main.passive_minutes ?? 0, sauce.passive_minutes ?? 0), limit)
}
