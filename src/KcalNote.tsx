import { KCAL_PER_PERSON, kcalParts } from '../supabase/functions/_shared/kcal'
import { Flame } from './icons'
import './kcalNote.css'

export function KcalNote({ kcal, noSide, mealType }: { kcal: number | null; noSide: boolean; mealType?: string | null }) {
  const p = kcalParts(kcal, noSide, mealType)
  if (!p) return null
  return (
    <span className="kcal-note" title={`${p.amount} ${p.per}${p.side}`}>
      <Flame />
      <span>{p.amount}<span className={p.per === KCAL_PER_PERSON ? 'kcal-note-quiet' : undefined}> {p.per}</span>{p.side}</span>
    </span>
  )
}
