export const ALLERGY_ORDER = ['gluten', 'crustaceans', 'egg', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'lupin', 'molluscs'] as const
export type Allergy = (typeof ALLERGY_ORDER)[number]

export const ALLERGY_LABELS: Record<Allergy, string> = {
  gluten: 'Gluten', crustaceans: 'Skaldyr', egg: 'Æg', fish: 'Fisk', peanuts: 'Jordnødder', soy: 'Soja', milk: 'Mælk', nuts: 'Nødder',
  celery: 'Selleri', mustard: 'Sennep', sesame: 'Sesam', lupin: 'Lupin', molluscs: 'Bløddyr',
}

export const isAllergy = (a: unknown): a is Allergy => ALLERGY_ORDER.includes(a as Allergy)

/** The allergies in on-screen order, without duplicates or unknown values. */
export function orderedAllergies(allergies: readonly unknown[]): Allergy[] {
  return ALLERGY_ORDER.filter((a) => allergies.includes(a))
}

export const allergyText = (allergies: readonly unknown[]): string => {
  const set = orderedAllergies(allergies)
  return set.length ? set.map((a) => ALLERGY_LABELS[a].toLowerCase()).join(', ') : 'ingen'
}

/** Excluding one of these excludes every ingredient of that kind; kød, fisk and skaldyr are whole food groups. */
export const UMBRELLA_WORDS = ['nødder', 'jordnødder', 'ost', 'svampe', 'kål', 'bær', 'løg', 'chili', 'bønner', 'kød', 'fisk', 'skaldyr'] as const

export const isUmbrella = (word: string): boolean => (UMBRELLA_WORDS as readonly string[]).includes(word)
