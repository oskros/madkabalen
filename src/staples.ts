import { formatQty, roundQty } from './grocery'
import type { Staple } from '../supabase/functions/_shared/staples'

/** The staple to buy for the household: grams by portions, pieces (naan, pita) one per person, children included. */
export function stapleAmount(s: Pick<Staple, 'per_person' | 'unit'>, servings: number, people: number): string {
  if (s.unit === 'stk') return `${Math.ceil(s.per_person * people)} stk`
  const g = roundQty(s.per_person * servings, 'g')
  return g >= 1000 ? `${formatQty(roundQty(g / 1000, 'kg'))} kg` : `${g} g`
}
