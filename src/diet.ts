import { avoidsAll, FOOD_GROUP_ORDER, GROUP_WORDS, PRESET_GROUPS, PRESET_WORDS, type FoodGroup, type Preset } from '../supabase/functions/_shared/diet'
import { capitalise } from './text'

export { presetOf, type FoodGroup, type Preset } from '../supabase/functions/_shared/diet'

export const presets: { value: Preset; label: string }[] = (Object.keys(PRESET_WORDS) as Preset[]).map((value) => ({ value, label: capitalise(PRESET_WORDS[value]) }))

export const FOOD_GROUPS: { value: FoodGroup; label: string }[] = FOOD_GROUP_ORDER.map((value) => ({ value, label: capitalise(GROUP_WORDS[value]) }))

export const presetChoice = (preset: Preset): FoodGroup[] => [...PRESET_GROUPS[preset]]

export type DietDays = 'vegDays' | 'veganDays' | 'pescDays'

/** Honey alone does not make a vegan evening worth planning for. */
const VEGAN_DAY_GROUPS = PRESET_GROUPS.vegan.filter((g) => g !== 'honey')

/** The per-plan diet counters that still mean something for a household that never eats these groups. */
export function dietDayKeys(groups: readonly FoodGroup[]): DietDays[] {
  return [
    ...(avoidsAll(groups, PRESET_GROUPS.vegetarian) ? [] : ['vegDays' as const]),
    ...(avoidsAll(groups, VEGAN_DAY_GROUPS) ? [] : ['veganDays' as const]),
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
