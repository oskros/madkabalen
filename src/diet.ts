import { avoidsAll, FOOD_GROUP_ORDER, GROUP_WORDS, PRESET_CORE, PRESET_GROUPS, PRESET_WORDS, type FoodGroup, type Preset } from '../supabase/functions/_shared/diet'
import { capitalise } from './text'

export { presetOf, type FoodGroup, type Preset } from '../supabase/functions/_shared/diet'

export const presets: { value: Preset; label: string }[] = (Object.keys(PRESET_WORDS) as Preset[]).map((value) => ({ value, label: capitalise(PRESET_WORDS[value]) }))

export const FOOD_GROUPS: { value: FoodGroup; label: string }[] = FOOD_GROUP_ORDER.map((value) => ({ value, label: capitalise(GROUP_WORDS[value]) }))

/** Where a long group name breaks in the checkbox grid, for display only. */
export const GROUP_BREAKS: Partial<Record<FoodGroup, string>> = { dairy: 'Mælke\u00ADprodukter' }

export const presetChoice = (preset: Preset): FoodGroup[] => [...PRESET_GROUPS[preset]]

export type DietDays = 'vegDays' | 'veganDays' | 'pescDays'

/** The per-plan diet counters that still mean something for a household that never eats these groups. */
export function dietDayKeys(groups: readonly FoodGroup[]): DietDays[] {
  return [
    ...(avoidsAll(groups, PRESET_GROUPS.vegetarian) ? [] : ['vegDays' as const]),
    ...(avoidsAll(groups, PRESET_CORE.vegan) ? [] : ['veganDays' as const]),
    ...(avoidsAll(groups, PRESET_GROUPS.pescetarian) || avoidsAll(groups, ['fish', 'shellfish']) ? [] : ['pescDays' as const]),
  ]
}

export function forDiet<S extends Record<DietDays, number>>(settings: S, groups: readonly FoodGroup[]): S {
  const keep = dietDayKeys(groups)
  const out = { ...settings }
  for (const k of ['vegDays', 'veganDays', 'pescDays'] as const) if (!keep.includes(k)) out[k] = 0 as S[DietDays]
  return out
}

export function toggleGroup(groups: readonly FoodGroup[], group: FoodGroup): FoodGroup[] {
  return FOOD_GROUP_ORDER.filter((g) => (g === group) !== groups.includes(g))
}

/** The diet a household's groups start from: the strictest one they leave out entirely. Any other group is an extra. */
export function dietBase(groups: readonly FoodGroup[]): Preset {
  return presets.reduce<Preset>((best, p) => (avoidsAll(groups, PRESET_CORE[p.value]) && PRESET_CORE[p.value].length > PRESET_CORE[best].length ? p.value : best), 'all')
}

/** The groups the diet locks; a group it only ticks by default stays the household's choice. */
export const coveredBy = (preset: Preset, group: FoodGroup): boolean => PRESET_CORE[preset].includes(group)

/** A group the diet ticks by default but leaves to the household, such as honey for vegans. */
export const optionalIn = (preset: Preset, group: FoodGroup): boolean => PRESET_GROUPS[preset].includes(group) && !coveredBy(preset, group)

/** Groups the diet ticks, locked or by default, are not extras. */
export const isExtra = (groups: readonly FoodGroup[], base: Preset, group: FoodGroup): boolean => groups.includes(group) && !PRESET_GROUPS[base].includes(group)

/** Switching diet ticks the new diet's groups and keeps the extras. */
export function withDiet(groups: readonly FoodGroup[], preset: Preset): FoodGroup[] {
  const base = dietBase(groups)
  return FOOD_GROUP_ORDER.filter((g) => PRESET_GROUPS[preset].includes(g) || isExtra(groups, base, g))
}

export const PRESET_NOTE: Record<Preset, string | null> = { all: null, pescetarian: 'Uden kød', vegetarian: 'Uden kød, fisk og skaldyr', vegan: 'Intet fra dyr' }
