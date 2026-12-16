import { needsSide, type Pairing } from './pairing.ts'

/** The estimate is shown to the nearest 50 kcal, so it never reads more precise than it is. */
export const KCAL_STEP = 50

/** kcal per person by recipe id or staple id; an id with no estimate is absent. */
export type KcalTable = ReadonlyMap<string, number>

type Part = { id: string } | null | undefined
type Dish = { pairing?: Pairing | null; meal_type?: string | null; needs_side: boolean }

/** The whole plate per person: the main plus its planned side recipe and staple. Unknown when any part served lacks an estimate. */
export function dinnerKcal(d: { main: Part; side?: Part; staple?: Part }, recipes: KcalTable, staples: KcalTable): number | null {
  if (!d.main) return null
  const parts = [recipes.get(d.main.id), d.side ? recipes.get(d.side.id) : 0, d.staple ? staples.get(d.staple.id) : 0]
  if (parts.some((k) => k == null)) return null
  return parts.reduce<number>((sum, k) => sum + k!, 0)
}

/** A main normally served with a side, shown with neither a side recipe nor a staple, leaves the side out of its estimate. */
export const withoutSide = (dish: Dish, side?: Part, staple?: Part) => !side && !staple && dish.meal_type !== 'side' && needsSide(dish)

export const roundKcal = (kcal: number) => Math.max(KCAL_STEP, Math.round(kcal / KCAL_STEP) * KCAL_STEP)

export function kcalText(kcal: number | null, noSide: boolean): string | null {
  if (kcal == null) return null
  return `ca. ${roundKcal(kcal).toLocaleString('da-DK')} kcal pr. person${noSide ? ', uden tilbehør' : ''}`
}
