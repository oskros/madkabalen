import type { Dinner, Recipe } from './types'
import { displayName } from './recipeText'

/** The day each recipe is first cooked, which the shopping list ties its ingredients to. */
export function recipeDays(dinners: Dinner[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const s of dinners) for (const r of [s.main, s.side]) if (r && !r.hidden && !out.has(r.id)) out.set(r.id, s.day)
  return out
}

export function dishNames(dinners: Dinner[]): Map<number, string> {
  const names = new Map<number, string>()
  for (const s of dinners) {
    const main = [s.main, s.side].find((r): r is Recipe => r !== null && !r.hidden)
    if (main) names.set(s.day, displayName(main.name))
  }
  return names
}

export const dinnerDates = (dinners: Dinner[]) => new Map(dinners.flatMap((s) => (s.date ? [[s.day, s.date] as const] : [])))
