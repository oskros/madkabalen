import type { Slot } from './types'
import { isoWeek } from './week'

const day = 86400000
const toDate = (date: string) => new Date(`${date}T00:00:00Z`)
const fromDate = (d: Date) => d.toISOString().slice(0, 10)

export function addDays(date: string, n: number): string {
  return fromDate(new Date(toDate(date).getTime() + n * day))
}

export function mondayOf(week: string): string {
  const [y, w] = week.split('-W').map(Number)
  const jan4 = new Date(Date.UTC(y, 0, 4))
  return addDays(fromDate(jan4), (w - 1) * 7 - ((jan4.getUTCDay() || 7) - 1))
}

export const dateFor = (week: string, dayNo: number) => addDays(mondayOf(week), dayNo - 1)

function weekOf(date: string): string {
  const d = toDate(date)
  return isoWeek(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

export function weekDay(date: string): { week: string; day: number } {
  return { week: weekOf(date), day: (toDate(date).getUTCDay() || 7) }
}

/** The plan keeps the dates it has, in order; dinners added at the end get the days after its last dinner. */
export function planDates(week: string, known: string[], n: number): string[] {
  const out = [...new Set(known)].sort().slice(0, n)
  let next = out.length ? addDays(out[out.length - 1], 1) : mondayOf(week)
  while (out.length < n) {
    out.push(next)
    next = addDays(next, 1)
  }
  return out
}

export function withDates(week: string, slots: Slot[]): Slot[] {
  const dates = planDates(week, slots.flatMap((s) => (s.date ? [s.date] : [])), slots.length)
  return slots.map((s, i) => ({ ...s, date: dates[i] }))
}
