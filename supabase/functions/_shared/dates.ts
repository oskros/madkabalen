import { capitalise } from './text.ts'

export const MINUTES_PER_DAY = 1440
export const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS

const toDate = (date: string) => new Date(`${date}T00:00:00Z`)
const fromDate = (d: Date) => d.toISOString().slice(0, 10)

export function addDays(date: string, n: number): string {
  return fromDate(new Date(toDate(date).getTime() + n * DAY_MS))
}

export const dayNo = (date: string) => Math.round(toDate(date).getTime() / DAY_MS)
export const fromDayNo = (n: number) => fromDate(new Date(n * DAY_MS))
export const daysBetween = (a: string, b: string) => dayNo(b) - dayNo(a)

const copenhagen = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Date and minutes past midnight in Copenhagen, where every household lives. */
export function copenhagenNow(now = new Date()): { date: string; minutes: number } {
  const p = Object.fromEntries(copenhagen.formatToParts(now).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

export const today = (now = new Date()) => copenhagenNow(now).date

export const weekdayNo = (date: string) => toDate(date).getUTCDay() || 7

export function isoWeekOf(date: string): number {
  const thursday = addDays(date, 4 - weekdayNo(date))
  return Math.ceil((daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) + 1) / 7)
}

const WEEKDAYS = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn']
const LETTERS = ['M', 'T', 'O', 'T', 'F', 'L', 'S']
export const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const MONTHS_DOT = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']

const dom = (date: string) => toDate(date).getUTCDate()
const month = (date: string) => toDate(date).getUTCMonth()

export const weekdayName = (date: string) => WEEKDAYS[weekdayNo(date) - 1]
export const weekdayLetter = (date: string) => LETTERS[weekdayNo(date) - 1]

/** "søn 6. dec" */
export const dateLabel = (date: string) => `${weekdayName(date)} ${dom(date)}. ${MONTHS_SHORT[month(date)]}`

/** "Søn 6." */
export const dayHeading = (date: string) => `${capitalise(weekdayName(date))} ${dom(date)}.`

/** "ons 16." */
export const shortDate = (date: string) => `${weekdayName(date)} ${dom(date)}.`

export const dayOfMonth = dom

/** "6.-12. dec." or "28. nov.-4. dec." */
export function rangeLabel(first: string, last: string): string {
  if (first === last) return `${dom(first)}. ${MONTHS_DOT[month(first)]}`
  const sameMonth = month(first) === month(last) && first.slice(0, 4) === last.slice(0, 4)
  return `${dom(first)}.${sameMonth ? '' : ` ${MONTHS_DOT[month(first)]}`}-${dom(last)}. ${MONTHS_DOT[month(last)]}`
}

/** "I aften", "I morgen", or "Søn 6." */
export function relativeHeading(date: string, now: string): string {
  const d = daysBetween(now, date)
  if (d === 0) return 'I aften'
  if (d === 1) return 'I morgen'
  return dayHeading(date)
}

export function datesFrom(first: string, n: number): string[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => addDays(first, i))
}

export function datesBetween(first: string, last: string): string[] {
  return datesFrom(first, daysBetween(first, last) + 1)
}
