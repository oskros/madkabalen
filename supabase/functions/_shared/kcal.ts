import type { Pairing } from './pairing.ts'

/** The estimate is shown to the nearest 50 kcal, so it never reads more precise than it is. */
export const KCAL_STEP = 50

/** kcal per person by recipe id or staple id; an id with no estimate is absent. */
export type KcalTable = ReadonlyMap<string, number>

type Part = { id: string } | null | undefined
type Dish = { pairing?: Pairing | null; meal_type?: string | null; needs_side: boolean }

/** The whole plate per person: the main plus its planned side recipe, staple, topping, added tip and added sauce. Unknown when any part served lacks an estimate. */
export function dinnerKcal(d: { main: Part; side?: Part; staple?: Part; topping?: Part; addon?: { kcal: number | null } | null; sauce?: { kcal?: number | null } | null }, recipes: KcalTable, staples: KcalTable): number | null {
  if (!d.main) return null
  const parts = [recipes.get(d.main.id), d.side ? recipes.get(d.side.id) : 0, d.staple ? staples.get(d.staple.id) : 0, d.topping ? staples.get(d.topping.id) : 0, d.addon ? d.addon.kcal : 0, d.sauce ? d.sauce.kcal : 0]
  if (parts.some((k) => k == null)) return null
  return parts.reduce<number>((sum, k) => sum + k!, 0)
}

/** A main normally served with a side, shown with neither a side recipe nor a staple, leaves the side out of its estimate. */
export const withoutSide = (dish: Dish, side?: Part, staple?: Part) => !side && !staple && dish.meal_type !== 'side' && dish.needs_side

export const roundKcal = (kcal: number, step = KCAL_STEP) => Math.max(step, Math.round(kcal / step) * step)

/** A biscuit or a slice is small, so baking is rounded to the nearest 10. */
export const KCAL_PIECE_STEP = 10

export const KCAL_PER_PERSON = 'pr. person'
export const KCAL_PER_PIECE = 'pr. stk.'
export const KCAL_PER_100G = 'pr. 100 g'
export const KCAL_PER_SLICE = 'pr. stykke'
export const KCAL_PER_TWO_SLICES = 'pr. 2 skiver'

/** A recipe's stored estimate: kcal per serving, kcal per 100 g, what its servings count and whether kcal divides by that count. */
export type KcalRow = { kcal: number | null; kcal_100g: number | null; yield_unit: string | null; servings_real: boolean }

/**
 * Baking serves pieces or a whole cake or loaf, not people: per piece when its yield counts pieces and the estimate
 * divides by that count, otherwise per 100 g. A recipe that makes jars (yield_unit 'glas' outside drinks, where a glass
 * is a serving) or a volume (yield_unit 'volume': litres of lemonade) is per 100 g, and so is a condiment whose source
 * gives no number of people, such as a flavoured oil, and a side or salad whose source gives none. A recipe with no
 * estimate per serving, such as one serving holding a whole cake, is per 100 g when it has that figure.
 * A whole cake or loaf counted in portions of its kind is per slice, or per two slices of bread.
 * Every other recipe is per person.
 */
export function kcalPer(mealType?: string | null, row?: KcalRow | null): string {
  if (row?.yield_unit === 'glas' && mealType !== 'drink') return KCAL_PER_100G
  if (row?.yield_unit === 'volume') return KCAL_PER_100G
  if (row && row.kcal == null && row.kcal_100g != null) return KCAL_PER_100G
  if ((mealType === 'condiment' || mealType === 'side') && row && !row.servings_real && row.kcal_100g != null) return KCAL_PER_100G
  if (mealType !== 'baking' || !row) return KCAL_PER_PERSON
  if (row.yield_unit === 'slice' && row.kcal != null) return KCAL_PER_SLICE
  if (row.yield_unit === 'two_slices' && row.kcal != null) return KCAL_PER_TWO_SLICES
  return row.yield_unit === 'stk' && row.servings_real && row.kcal != null ? KCAL_PER_PIECE : KCAL_PER_100G
}

export type KcalParts = { amount: string; per: string; side: string }

export function kcalParts(kcal: number | null, noSide: boolean, mealType?: string | null, row?: KcalRow | null): KcalParts | null {
  const per = kcalPer(mealType, row)
  const value = per === KCAL_PER_100G ? row!.kcal_100g : per === KCAL_PER_PERSON ? kcal : row!.kcal
  if (value == null) return null
  const step = per === KCAL_PER_PERSON ? KCAL_STEP : KCAL_PIECE_STEP
  return { amount: `ca. ${roundKcal(value, step).toLocaleString('da-DK')} kcal`, per, side: per === KCAL_PER_PERSON && noSide ? ', uden tilbehør' : '' }
}

export function kcalText(kcal: number | null, noSide: boolean, mealType?: string | null, row?: KcalRow | null): string | null {
  const p = kcalParts(kcal, noSide, mealType, row)
  return p && `${p.amount} ${p.per}${p.side}`
}
