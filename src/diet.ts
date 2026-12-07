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

export function toggleGroup(groups: FoodGroup[], group: FoodGroup): FoodGroup[] {
  return foodGroups.map((g) => g.value).filter((g) => (g === group) !== groups.includes(g))
}
