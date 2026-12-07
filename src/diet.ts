import { avoidsAll, foodGroupOrder, groupWords, presetGroups, presetWords, type FoodGroup, type Preset } from '../supabase/functions/chat/diet'
import { capitalise } from './text'

export { presetOf, type FoodGroup, type Preset } from '../supabase/functions/chat/diet'

export const presets: { value: Preset; label: string }[] = (Object.keys(presetWords) as Preset[]).map((value) => ({ value, label: capitalise(presetWords[value]) }))

export const foodGroups: { value: FoodGroup; label: string }[] = foodGroupOrder.map((value) => ({ value, label: capitalise(groupWords[value]) }))

export const presetChoice = (preset: Preset): FoodGroup[] => [...presetGroups[preset]]

export type DietDays = 'vegDays' | 'veganDays' | 'pescDays'

/** The per-plan diet counters that still mean something for a household that never eats these groups. */
export function dietDayKeys(groups: readonly FoodGroup[]): DietDays[] {
  return [
    ...(avoidsAll(groups, presetGroups.vegetarian) ? [] : ['vegDays' as const]),
    ...(avoidsAll(groups, presetGroups.vegan) ? [] : ['veganDays' as const]),
    ...(avoidsAll(groups, presetGroups.pescetarian) || avoidsAll(groups, ['fish', 'shellfish']) ? [] : ['pescDays' as const]),
  ]
}

export function forDiet<S extends Record<DietDays, number>>(settings: S, groups: readonly FoodGroup[]): S {
  const keep = dietDayKeys(groups)
  const out = { ...settings }
  for (const k of ['vegDays', 'veganDays', 'pescDays'] as const) if (!keep.includes(k)) out[k] = 0 as S[DietDays]
  return out
}

export function toggleGroup(groups: readonly FoodGroup[], group: FoodGroup): FoodGroup[] {
  return foodGroupOrder.filter((g) => (g === group) !== groups.includes(g))
}
