import { formatQty, roundQty } from './grocery'
import { pieceCount, stapleKcalAt, type Staple, type StaplePart } from '../supabase/functions/_shared/staples'
import type { KcalTable } from '../supabase/functions/_shared/kcal'

/** A part counted in pieces as a recipe line shows it for `servings`: "2" and "gulerødder". */
export function piecesAmount(part: StaplePart, servings: number): { amount: string; item: string } | null {
  if (!part.piece) return null
  const n = pieceCount(part.grams * servings, part.piece)
  return { amount: formatQty(n), item: n > 1 ? part.piece.many : part.piece.one }
}

/**
 * The staple to buy for the household: grams by portions, pieces (naan, pita) one per person, children included. A
 * staple of vegetables counted in pieces shows no amount of its own; its recipe lists them.
 */
export function stapleAmount(s: Pick<Staple, 'per_person' | 'unit' | 'parts' | 'piece_one' | 'piece_many'>, servings: number, people: number): string {
  if ((s.parts ?? []).some((p) => p.piece)) return ''
  if (s.unit === 'stk') {
    const n = Math.ceil(s.per_person * people)
    return `${n} ${(n === 1 ? s.piece_one : s.piece_many) ?? 'stk'}`
  }
  const g = roundQty(s.per_person * servings, 'g')
  return g >= 1000 ? `${formatQty(roundQty(g / 1000, 'kg'))} kg` : `${g} g`
}

/** The staples' kcal per person for `servings`: counted in their rounded pieces where they have them, else as stored. */
export function staplesKcal(stored: KcalTable, staples: (Pick<Staple, 'id' | 'parts'> | null | undefined)[], servings: number): KcalTable {
  const out = new Map(stored)
  for (const s of staples) {
    const k = s && stapleKcalAt(s, servings)
    if (s && k != null) out.set(s.id, k)
  }
  return out
}
