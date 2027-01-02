import { formatQty, roundQty } from './grocery'
import { pieceCount, stapleKcalAt, type Piece, type Staple, type StaplePart } from '../supabase/functions/_shared/staples'
import type { KcalTable } from '../supabase/functions/_shared/kcal'

/** "1 gulerod", "½ agurk", "2 gulerødder". */
export const pieceText = (n: number, p: Piece) => `${formatQty(n)} ${n > 1 ? p.many : p.one}`

/** A part counted in pieces as a recipe line shows it for `servings`: "2" and "gulerødder". */
export function piecesAmount(part: StaplePart, servings: number): { amount: string; item: string } | null {
  if (!part.piece) return null
  const n = pieceCount(part.grams * servings, part.piece)
  return { amount: formatQty(n), item: n > 1 ? part.piece.many : part.piece.one }
}

/**
 * The staple to buy for the household: a staple of one vegetable or potato in pieces; grams by portions, pieces (naan,
 * pita) one per person, children included. A mix of vegetables shows no amount of its own.
 */
export function stapleAmount(s: Pick<Staple, 'per_person' | 'unit' | 'parts'>, servings: number, people: number): string {
  const pieces = (s.parts ?? []).filter((p) => p.piece)
  if (pieces.length === 1) return pieceText(pieceCount(pieces[0].grams * servings, pieces[0].piece!), pieces[0].piece!)
  if (pieces.length > 1) return ''
  if (s.unit === 'stk') return `${Math.ceil(s.per_person * people)} stk`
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
