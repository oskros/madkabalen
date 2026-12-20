import { dayNo, MINUTES_PER_DAY } from './dates'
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

export type AheadGroup = 'dage' | 'dagen' | 'morgen' | 'senere'
export type AheadStep = { group: AheadGroup; moment: number; when: string; dish: string; course: string; text: string; kind: 'prep' | 'made' }

export const AHEAD_HEADINGS: Record<AheadGroup, string> = { dage: 'Dage før', dagen: 'Dagen før', morgen: 'Om morgenen', senere: 'Senere på dagen' }

const NOON = 12 * 60

const clock = (m: number) => `Kl. ${Math.floor(m / 60)}${m % 60 ? `.${String(m % 60).padStart(2, '0')}` : ''}`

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
      const group: AheadGroup = before >= 2 ? 'dage' : before === 1 ? 'dagen' : time < NOON ? 'morgen' : 'senere'
      const when = before >= 2 ? `${before} dage før` : clock(time)
      steps.push({ group, moment, when, dish: d.name, course: d.course, text: note?.trim() || (kind === 'made' ? 'Lav retten.' : 'Forbered.'), kind })
    }
    if (waits.pre) add('prep', waits.pre.minutes, waits.pre.cook, d.pre_prep_note)
    if (waits.post) add('made', waits.post.minutes, waits.post.cook, d.post_prep_note)
  }
  return steps.sort((a, b) => a.moment - b.moment)
}
