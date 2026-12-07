export type Diet = 'all' | 'pescetarian' | 'vegetarian' | 'vegan'
export type FoodGroup = 'fish' | 'shellfish' | 'red_meat' | 'poultry' | 'pork'

export const diets: { value: Diet; label: string }[] = [
  { value: 'all', label: 'Alt' },
  { value: 'pescetarian', label: 'Pescetar' },
  { value: 'vegetarian', label: 'Vegetar' },
  { value: 'vegan', label: 'Vegansk' },
]

export const foodGroups: { value: FoodGroup; label: string }[] = [
  { value: 'fish', label: 'Fisk' },
  { value: 'shellfish', label: 'Skaldyr' },
  { value: 'red_meat', label: 'Rødt kød' },
  { value: 'poultry', label: 'Fjerkræ' },
  { value: 'pork', label: 'Svinekød' },
]

const meat: FoodGroup[] = ['red_meat', 'poultry', 'pork']

/** Food groups a diet already rules out. */
export function impliedGroups(diet: Diet): FoodGroup[] {
  if (diet === 'vegetarian' || diet === 'vegan') return ['fish', 'shellfish', ...meat]
  if (diet === 'pescetarian') return meat
  return []
}

export type DietDays = 'vegDays' | 'veganDays' | 'pescDays'

/** The per-plan diet counters that still mean something for a household with this diet. */
export function dietDayKeys(diet: Diet): DietDays[] {
  if (diet === 'vegan') return []
  if (diet === 'vegetarian') return ['veganDays']
  if (diet === 'pescetarian') return ['vegDays', 'veganDays']
  return ['vegDays', 'veganDays', 'pescDays']
}

export function forDiet<S extends Record<DietDays, number>>(settings: S, diet: Diet): S {
  const keep = dietDayKeys(diet)
  const out = { ...settings }
  for (const k of ['vegDays', 'veganDays', 'pescDays'] as const) if (!keep.includes(k)) out[k] = 0 as S[DietDays]
  return out
}

export function toggleGroup(groups: FoodGroup[], group: FoodGroup): FoodGroup[] {
  return foodGroups.map((g) => g.value).filter((g) => (g === group) !== groups.includes(g))
}
