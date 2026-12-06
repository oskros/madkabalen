export const avoidCategories = [
  { value: 'fisk', label: 'Fisk' },
  { value: 'kød', label: 'Kød' },
  { value: 'gris', label: 'Gris' },
]

const legacyLabels: Record<string, string> = { grisekød: 'Gris' }

export function ingredientLabel(value: string): string {
  return avoidCategories.find((c) => c.value === value)?.label ?? legacyLabels[value] ?? value
}

