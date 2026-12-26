import { dayNo, fromDayNo, MINUTES_PER_DAY } from './dates'
import { dishWaits, prepAt } from '../supabase/functions/send-reminders/reminders'

export type AheadDish = {
  name: string
  course: string
  pre_prep_minutes: number | null
  pre_prep_note: string | null
  post_prep_minutes: number | null
  post_prep_note: string | null
  /** The dish's own cooking in minutes, active and passive. */
  total: number
}

/** `day`: the date to do it on, `before`: how many days before the meal, `time`: a clock time on the day before and the day itself. */
export type AheadStep = { day: string; before: number; moment: number; time: string | null; dish: string; course: string; text: string; kind: 'prep' | 'made' }

export const beforeLabel = (before: number) => (before === 0 ? 'Samme dag' : before === 1 ? 'Dagen før' : `${before} dage før`)

const clock = (m: number) => `Kl. ${Math.floor(m / 60)}${m % 60 ? `.${String(m % 60).padStart(2, '0')}` : ''}`

/** The steps by the day they fall on, earliest first. */
export function aheadDays(steps: AheadStep[]): { day: string; before: number; steps: AheadStep[] }[] {
  const days: { day: string; before: number; steps: AheadStep[] }[] = []
  for (const s of steps) {
    const last = days.at(-1)
    if (last?.day === s.day) last.steps.push(s)
    else days.push({ day: s.day, before: s.before, steps: [s] })
  }
  return days
}

/**
 * What to do ahead of the meal, earliest first: the waits before and after each dish's cooking, timed as the plan's
 * reminders time them, counted back from serving.
 */
export function doAhead(date: string, serveAt: string, dishes: AheadDish[]): AheadStep[] {
  const serveDay = dayNo(date)
  const steps: AheadStep[] = []
  for (const d of dishes) {
    const waits = dishWaits(d, d.total)
    const add = (kind: AheadStep['kind'], minutes: number, cook: number, note: string | null) => {
      const moment = prepAt(date, minutes, serveAt, cook)
      const day = Math.floor(moment / MINUTES_PER_DAY)
      const time = moment - day * MINUTES_PER_DAY
      const before = serveDay - day
      steps.push({ day: fromDayNo(day), before, moment, time: before >= 2 ? null : clock(time), dish: d.name, course: d.course, text: note?.trim() || (kind === 'made' ? 'Lav retten.' : 'Forbered.'), kind })
    }
    if (waits.pre) add('prep', waits.pre.minutes, waits.pre.cook, d.pre_prep_note)
    if (waits.post) add('made', waits.post.minutes, waits.post.cook, d.post_prep_note)
  }
  return steps.sort((a, b) => a.moment - b.moment)
}

/** Whether every do-ahead step of a dish falls on or after `today`. */
export function aheadInTime(date: string, serveAt: string, dish: Omit<AheadDish, 'name' | 'course'>, today: string): boolean {
  return doAhead(date, serveAt, [{ ...dish, name: '', course: '' }]).every((s) => s.day >= today)
}
