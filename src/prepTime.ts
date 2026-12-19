import { addDays, dayHeading, dayNo, daysBetween, fromDayNo, MINUTES_PER_DAY, today } from './dates'
import { ahead, totalMinutes } from './recipeText'
import { capitalise, listText } from './text'
import type { Dinner, Waits } from './types'

export type { Waits }
import { dishWaits, localMinutes, minutesOf, prepAt, THAW_AT } from '../supabase/functions/send-reminders/reminders'

export type Prep = { kind: 'thaw' | 'prep' | 'made'; label: string; text: string; late?: boolean }

const madeAhead = (waits: Record<string, Waits>, id: string | undefined) => (id ? (waits[id]?.post ?? 0) > 0 : false)

/**
 * Minutes of cooking at dinner time: the side is cooked alongside the main, so the longer of the two counts back from
 * dinner time. A made-ahead dish is not cooked then. 0 when the main has no time, or nothing is cooked at dinner time.
 */
export function cookMinutes(d: Pick<Dinner, 'main' | 'side'>, waits: Record<string, Waits> = {}): number {
  const side = d.side?.active_minutes && !madeAhead(waits, d.side.id) ? totalMinutes(d.side) : 0
  if (madeAhead(waits, d.main?.id)) return side
  if (!d.main?.active_minutes) return 0
  return Math.max(totalMinutes(d.main), side)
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

/**
 * Thawing and the waits of one dish of a dinner, each at the moment its reminder goes out, earliest first.
 * `cook` is the dinner's cooking at dinner time, `own` the dish's own cooking.
 */
export function prepChips({ date, dinnerTime, now, cook, own = 0, prePrep, postPrep, thaw }: {
  date: string
  dinnerTime: string
  now: Date
  cook: number
  own?: number
  prePrep?: number | null
  postPrep?: number | null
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
  const waits = dishWaits({ pre_prep_minutes: prePrep, post_prep_minutes: postPrep, total: own }, cook)
  if (waits.pre) out.push(chip('prep', prepAt(date, waits.pre.minutes, dinnerTime, waits.pre.cook), (w) => `Forbered fra ${w}`))
  if (waits.post) out.push(chip('made', prepAt(date, waits.post.minutes, dinnerTime, waits.post.cook), (w) => `Lav retten fra ${w}`))
  return out.sort((a, b) => a.moment - b.moment).map((x) => x.prep)
}

export type PrepRow = { kind: Prep['kind']; heading: string; note: string; late?: boolean }

type DetailWaits = {
  pre_prep_minutes: number | null
  pre_prep_note: string | null
  post_prep_minutes?: number | null
  post_prep_note?: string | null
  prep_minutes?: number | null
  cook_minutes?: number | null
  passive_minutes?: number | null
}

/** In a plan the headings say when to start, as the reminders do; elsewhere how far ahead of dinner, cooking included. */
export function prepRows(detail: DetailWaits, thaw?: string[], preps?: Prep[]): PrepRow[] {
  const rows: PrepRow[] = []
  const own = (detail.prep_minutes ?? 0) + (detail.cook_minutes ?? 0) + (detail.passive_minutes ?? 0)
  const pre = detail.pre_prep_minutes ?? 0
  const post = detail.post_prep_minutes ?? 0
  if (thaw?.length) rows.push({ kind: 'thaw', heading: 'Natten over', note: `Tø ${listText(thaw)} op i køleskabet.` })
  if (pre > 0) rows.push({ kind: 'prep', heading: ahead(pre + post, own, post > 0), note: detail.pre_prep_note?.trim() || 'Kræver forberedelse.' })
  if (post > 0) rows.push({ kind: 'made', heading: ahead(post, own, true), note: detail.post_prep_note?.trim() || 'Laves i forvejen.' })
  if (!preps) return rows
  const order = (k: Prep['kind']) => preps.findIndex((p) => p.kind === k)
  return rows
    .map((r) => {
      const p = preps.find((x) => x.kind === r.kind)
      return p ? { ...r, heading: p.label, late: p.late } : r
    })
    .sort((a, b) => order(a.kind) - order(b.kind))
}
