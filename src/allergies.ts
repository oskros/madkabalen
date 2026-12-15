import { ALLERGY_LABELS, ALLERGY_ORDER, isUmbrella, UMBRELLA_WORDS, type Allergy } from '../supabase/functions/chat/allergies'
import { ingredientLabel } from './ingredientNames'

export { isUmbrella, type Allergy } from '../supabase/functions/chat/allergies'

export const ALLERGIES: { value: Allergy; label: string }[] = ALLERGY_ORDER.map((value) => ({ value, label: ALLERGY_LABELS[value] }))

export function toggleAllergy(list: readonly Allergy[], allergy: Allergy): Allergy[] {
  return ALLERGY_ORDER.filter((a) => (a === allergy) !== list.includes(a))
}

export const umbrellaLabel = (value: string): string => (isUmbrella(value) ? `${ingredientLabel(value)} (alle slags)` : ingredientLabel(value))

/** The general names that start with the typed text first, then the other hits. */
export function withUmbrellas(query: string, found: readonly string[]): string[] {
  const q = query.trim().toLowerCase()
  const general = q ? UMBRELLA_WORDS.filter((w) => w.startsWith(q) || found.includes(w)) : []
  return [...general, ...found.filter((f) => !isUmbrella(f))]
}
