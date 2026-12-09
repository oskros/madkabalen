import { addDays, dayHeading, dayNo, daysBetween, fromDayNo, MINUTES_PER_DAY, today } from './dates'
import { ahead, totalMinutes } from './recipeText'
import { capitalise, listText } from './text'
import type { Dinner } from './types'
import { localMinutes, minutesOf, prepAt, THAW_AT } from '../supabase/functions/send-reminders/reminders'

export type Prep = { kind: 'thaw' | 'prep'; label: string; text: string; late?: boolean }

/** The side is cooked alongside the main, so the longer of the two counts back from dinner time; 0 when the main has no time. */
export function cookMinutes(d: Pick<Dinner, 'main' | 'side'>): number {
  if (!d.main?.active_minutes) return 0
  return Math.max(totalMinutes(d.main), d.side?.active_minutes ? totalMinutes(d.side) : 0)
}

/** The thaw reminder goes out the evening before the dinner. */
export const thawAt = (date: string) => dayNo(addDays(date, -1)) * MINUTES_PER_DAY + THAW_AT

const clock = (m: number) => `kl. ${Math.floor(m / 60)}${m % 60 ? `.${String(m % 60).padStart(2, '0')}` : ''}`

/** A moment on the dinner's own day is just the time; any other day is named from today. */
export function momentLabel(moment: number, date: string, now: Date): string {
  const day = fromDayNo(Math.floor(moment / MINUTES_PER_DAY))
  const at = clock(moment - dayNo(day) * MINUTES_PER_DAY)
  if (day === date) return capitalise(at)
  const d = daysBetween(today(now), day)
  return `${d === -1 ? 'I går' : d === 0 ? 'I aften' : d === 1 ? 'I morgen' : dayHeading(day)} ${at}`
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** Thawing and pre-prep for one dish of a dinner, each at the moment its reminder goes out, earliest first. */
export function prepChips({ date, dinnerTime, now, cook, prePrep, thaw }: {
  date: string
  dinnerTime: string
  now: Date
  cook: number
  prePrep?: number | null
  thaw?: string[] | null
}): Prep[] {
  const t = localMinutes(now)
  const dinnerAt = dayNo(date) * MINUTES_PER_DAY + minutesOf(dinnerTime)
  const chip = (kind: Prep['kind'], moment: number, text: (when: string) => string) => {
    const label = momentLabel(moment, date, now)
    return { moment, prep: { kind, label, text: text(lower(label)), late: moment < t && t < dinnerAt } }
  }
  const out = []
  if (thaw?.length) out.push(chip('thaw', thawAt(date), (w) => `Tø ${listText(thaw)} op fra ${w}`))
  if (prePrep && prePrep > 0) out.push(chip('prep', prepAt(date, prePrep, dinnerTime, cook), (w) => `Forbered fra ${w}`))
  return out.sort((a, b) => a.moment - b.moment).map((x) => x.prep)
}

export type PrepRow = { kind: Prep['kind']; heading: string; note: string; late?: boolean }

/** In a plan the headings say when to start, as the reminders do; elsewhere how far ahead. */
export function prepRows(detail: { pre_prep_minutes: number | null; pre_prep_note: string | null }, thaw?: string[], preps?: Prep[]): PrepRow[] {
  const rows: PrepRow[] = []
  if (thaw?.length) rows.push({ kind: 'thaw', heading: 'Natten over', note: `Tø ${listText(thaw)} op i køleskabet.` })
  if (detail.pre_prep_minutes && detail.pre_prep_minutes > 0) rows.push({ kind: 'prep', heading: ahead(detail.pre_prep_minutes), note: detail.pre_prep_note?.trim() || 'Kræver forberedelse.' })
  if (!preps) return rows
  const order = (k: Prep['kind']) => preps.findIndex((p) => p.kind === k)
  return rows
    .map((r) => {
      const p = preps.find((x) => x.kind === r.kind)
      return p ? { ...r, heading: p.label, late: p.late } : r
    })
    .sort((a, b) => order(a.kind) - order(b.kind))
}
