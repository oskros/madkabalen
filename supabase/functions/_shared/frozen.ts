import type { Facts } from './listKey.ts'

/** `sold_frozen`: fillet fish or peeled prawns Danish supermarkets sell frozen, so a frozen pack does the job of fresh.
 * `chilled`: the recipe asks for the fish smoked, cured, tinned, in brine, whole, with skin or fresh (recipe_line_fish_buy).
 * `raw_dish`: the dish eats its fish raw or cured raw, so it is bought fresh (recipe_raw_fish). */
export type FishLine = { recipe_id: string; raw: string; name: string | null; sold_frozen?: boolean; chilled?: boolean; raw_dish?: boolean }

export const FROZEN_SUFFIX = ', frost'
export const isFrozenName = (name: string) => name.endsWith(FROZEN_SUFFIX)

export function frozenLine(line: Pick<FishLine, 'name' | 'sold_frozen' | 'chilled' | 'raw_dish'>): boolean {
  return line.name !== null && Boolean(line.sold_frozen) && !line.chilled && !line.raw_dish
}

/** Fish bought frozen this week: every recipe line asking for it can use a frozen pack. */
export function frozenKeys(lines: FishLine[]): Set<string> {
  const ok = new Map<string, boolean>()
  for (const l of lines) {
    if (!l.name || !l.sold_frozen) continue
    ok.set(l.name, (ok.get(l.name) ?? true) && frozenLine(l))
  }
  return new Set([...ok].filter(([, v]) => v).map(([k]) => k))
}

/** Meat and fish a household may take from its own freezer instead of buying: raw meat and poultry it buys in bulk or
 * from a butcher and freezes itself, bacon and sausages although shops shelve them chilled, and fish, except what keeps
 * in the fridge or a tin or is bought live. */
export const isFreezable = (facts: Facts, category: string) => {
  const kind = facts?.kind ?? category
  return (kind === 'meat' || kind === 'fish') && !facts?.keeps_chilled
}

/** `thaw`: the recipe asks for the line's meat or fish frozen and thawed (recipe_line_thaw), whoever buys it. */
export type ThawSource = FishLine & { label?: string | null; thaw?: boolean }

/** What each recipe needs thawed, by its list label: what the recipe itself wants thawed, fish the household buys frozen, and meat and fish it takes from its own freezer. */
export function thawNames(lines: ThawSource[], fish: boolean, freezer: Set<string>): Map<string, string[]> {
  const fishKeys = fish ? frozenKeys(lines) : new Set<string>()
  const out = new Map<string, string[]>()
  for (const l of lines) {
    if (!l.name || !(l.thaw || fishKeys.has(l.name) || freezer.has(l.name))) continue
    const label = (l.label ?? l.name).toLowerCase()
    const seen = out.get(l.recipe_id) ?? []
    if (!seen.includes(label)) out.set(l.recipe_id, [...seen, label])
  }
  return out
}
