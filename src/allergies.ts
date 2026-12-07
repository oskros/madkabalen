import { allergyLabels, allergyOrder, isUmbrella, umbrellaWords, type Allergy } from '../supabase/functions/chat/allergies'
import { capitalise } from './text'

export { isUmbrella, type Allergy } from '../supabase/functions/chat/allergies'

export const allergies: { value: Allergy; label: string }[] = allergyOrder.map((value) => ({ value, label: allergyLabels[value] }))

export function toggleAllergy(list: readonly Allergy[], allergy: Allergy): Allergy[] {
  return allergyOrder.filter((a) => (a === allergy) !== list.includes(a))
}

export const umbrellaLabel = (value: string): string => (isUmbrella(value) ? `${capitalise(value)} (alle slags)` : capitalise(value))

/** The general names that start with the typed text first, then the other hits. */
export function withUmbrellas(query: string, found: readonly string[]): string[] {
  const q = query.trim().toLowerCase()
  const general = q ? umbrellaWords.filter((w) => w.startsWith(q) || found.includes(w)) : []
  return [...general, ...found.filter((f) => !isUmbrella(f))]
}
