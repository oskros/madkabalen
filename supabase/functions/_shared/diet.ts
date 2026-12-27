export type Diet = 'vegan' | 'veg' | 'pesc'
export type DietCounts = { vegDays: number; veganDays: number; pescDays: number }
export type DishDiet = { vegan: boolean; vegetarian: boolean; pescetarian: boolean }

export const DIET_LABEL: Record<Diet, string> = { vegan: 'vegansk', veg: 'vegetar', pesc: 'fisk' }

export const DIET_DAY_WORDS: Record<Diet, { key: keyof DietCounts; day: string; days: string; tiny: string }> = {
  veg: { key: 'vegDays', day: 'Vegetardag', days: 'Vegetardage', tiny: 'veg' },
  vegan: { key: 'veganDays', day: 'Vegansk dag', days: 'Veganske dage', tiny: 'vegan' },
  pesc: { key: 'pescDays', day: 'Fiskedag', days: 'Fiskedage', tiny: 'fisk' },
}

export const FOOD_GROUP_ORDER = ['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg', 'honey'] as const
export type FoodGroup = (typeof FOOD_GROUP_ORDER)[number]
export type Preset = 'all' | 'pescetarian' | 'vegetarian' | 'vegan'

const MEAT: FoodGroup[] = ['red_meat', 'poultry', 'pork']
export const PRESET_GROUPS: Record<Preset, FoodGroup[]> = {
  all: [],
  pescetarian: MEAT,
  vegetarian: ['fish', 'shellfish', ...MEAT],
  vegan: [...FOOD_GROUP_ORDER],
}
/** The groups a diet never allows. Some vegans eat honey, so for them honey is only ticked by default. */
export const PRESET_CORE: Record<Preset, FoodGroup[]> = { ...PRESET_GROUPS, vegan: FOOD_GROUP_ORDER.filter((g) => g !== 'honey') }
export const PRESET_WORDS: Record<Preset, string> = { all: 'alt', pescetarian: 'pescetar', vegetarian: 'vegetar', vegan: 'vegansk' }
export const GROUP_WORDS: Record<FoodGroup, string> = {
  fish: 'fisk', shellfish: 'skaldyr', red_meat: 'rødt kød', poultry: 'fjerkræ', pork: 'svinekød', dairy: 'mælkeprodukter', egg: 'æg', honey: 'honning',
}

export const isFoodGroup = (g: unknown): g is FoodGroup => FOOD_GROUP_ORDER.includes(g as FoodGroup)

/** The groups in on-screen order, without duplicates or unknown values. */
export function orderedGroups(groups: readonly unknown[]): FoodGroup[] {
  return FOOD_GROUP_ORDER.filter((g) => groups.includes(g))
}

export const avoidsAll = (groups: readonly unknown[], wanted: readonly FoodGroup[]) => wanted.every((g) => groups.includes(g))

/** The preset these groups are, with or without its optional groups, or null for a custom choice. */
export function presetOf(groups: readonly unknown[]): Preset | null {
  const set = orderedGroups(groups)
  return (Object.keys(PRESET_GROUPS) as Preset[]).find((p) => avoidsAll(set, PRESET_CORE[p]) && avoidsAll(PRESET_GROUPS[p], set)) ?? null
}

/** The family's standing diet as text for the model, e.g. "kost: vegetar; spiser ikke: fisk, skaldyr, rødt kød, fjerkræ, svinekød; undgår: koriander". */
export function rulesText(groups: readonly unknown[] = [], avoid: string[] = []): string {
  const set = orderedGroups(groups)
  const preset = presetOf(set)
  return [
    preset && preset !== 'all' ? `kost: ${PRESET_WORDS[preset]}` : null,
    set.length ? `spiser ikke: ${set.map((g) => GROUP_WORDS[g]).join(', ')}` : null,
    `undgår: ${avoid.length ? avoid.join(', ') : 'intet'}`,
  ].filter(Boolean).join('; ')
}

export function fitsDiet(d: DishDiet, diet: Diet | undefined): boolean {
  if (diet === 'vegan') return d.vegan
  if (diet === 'veg') return d.vegetarian
  if (diet === 'pesc') return d.pescetarian
  return true
}

/** A dinner keeps a diet only when its side does too: a vegan evening needs a vegan side. */
export function dinnerDiet(main: DishDiet, side: DishDiet | null): DishDiet {
  if (!side) return main
  return { vegan: main.vegan && side.vegan, vegetarian: main.vegetarian && side.vegetarian, pescetarian: main.pescetarian && (side.pescetarian || side.vegetarian) }
}

/** The day's diet decides the side, and a vegetarian main never gets a side with meat or fish. */
export function sideFits(main: DishDiet, side: DishDiet, diet: Diet | undefined): boolean {
  if (main.vegetarian && !side.vegetarian) return false
  if (diet === 'vegan') return side.vegan
  if (diet === 'pesc') return side.vegetarian || side.pescetarian
  return true
}

export function spreadDays(days: number[], n: number): number[] {
  const k = Math.min(n, days.length)
  return Array.from({ length: k }, (_, i) => days[Math.round(((i + 1) * (days.length + 1)) / (k + 1)) - 1])
}

export function clampDiet(c: DietCounts, days: number): DietCounts {
  const out = { ...c }
  let over = out.vegDays + out.veganDays + out.pescDays - days
  for (const k of ['veganDays', 'pescDays', 'vegDays'] as const) {
    const cut = Math.min(Math.max(over, 0), out[k])
    out[k] -= cut
    over -= cut
  }
  return out
}

export function dietDays(days: number, counts: DietCounts, kept: { day: number; dish: DishDiet | null }[] = []): Map<number, Diet> {
  const left: Record<Diet, number> = { vegan: counts.veganDays, veg: counts.vegDays, pesc: counts.pescDays }
  const out = new Map<number, Diet>()
  const keptDays = new Set(kept.map((k) => k.day))
  const fits = (k: (typeof kept)[number]) => (k.dish ? (['vegan', 'veg', 'pesc'] as Diet[]).filter((d) => left[d] > 0 && fitsDiet(k.dish!, d)).length : 0)
  for (const k of [...kept].sort((a, b) => fits(a) - fits(b) || a.day - b.day)) {
    if (!k.dish || k.day > days) continue
    const diet = (['vegan', 'veg', 'pesc'] as Diet[]).find((d) => left[d] > 0 && fitsDiet(k.dish!, d))
    if (diet) {
      left[diet]--
      out.set(k.day, diet)
    }
  }
  const free = Array.from({ length: days }, (_, i) => i + 1).filter((d) => !keptDays.has(d))
  const spots = spreadDays(free, left.vegan + left.veg + left.pesc)
  let last: Diet | null = null
  for (const day of spots) {
    const order = (['veg', 'pesc', 'vegan'] as Diet[]).filter((d) => left[d] > 0).sort((a, b) => left[b] - left[a] || Number(a === last) - Number(b === last))
    const diet = order.find((d) => d !== last) ?? order[0]
    left[diet]--
    out.set(day, diet)
    last = diet
  }
  return out
}
