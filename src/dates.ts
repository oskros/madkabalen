const day = 86400000
const toDate = (date: string) => new Date(`${date}T00:00:00Z`)
const fromDate = (d: Date) => d.toISOString().slice(0, 10)

export function addDays(date: string, n: number): string {
  return fromDate(new Date(toDate(date).getTime() + n * day))
}

export const dayNo = (date: string) => Math.round(toDate(date).getTime() / day)
export const fromDayNo = (n: number) => fromDate(new Date(n * day))
export const daysBetween = (a: string, b: string) => dayNo(b) - dayNo(a)

const copenhagen = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Date and minutes past midnight in Copenhagen, where every household lives. */
export function copenhagenNow(now = new Date()): { date: string; minutes: number } {
  const p = Object.fromEntries(copenhagen.formatToParts(now).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

export const today = (now = new Date()) => copenhagenNow(now).date

export function mondayOf(week: string): string {
  const [y, w] = week.split('-W').map(Number)
  const jan4 = new Date(Date.UTC(y, 0, 4))
  return addDays(fromDate(jan4), (w - 1) * 7 - ((jan4.getUTCDay() || 7) - 1))
}

export const weekdayNo = (date: string) => toDate(date).getUTCDay() || 7

export function isoWeekOf(date: string): number {
  const thursday = addDays(date, 4 - weekdayNo(date))
  return Math.ceil((daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) + 1) / 7)
}

const weekdays = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn']
const letters = ['M', 'T', 'O', 'T', 'F', 'L', 'S']
const monthsShort = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const monthsDot = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const dom = (date: string) => toDate(date).getUTCDate()
const month = (date: string) => toDate(date).getUTCMonth()

export const weekdayName = (date: string) => weekdays[weekdayNo(date) - 1]
export const weekdayLetter = (date: string) => letters[weekdayNo(date) - 1]

/** "søn 6. dec" */
export const dateLabel = (date: string) => `${weekdayName(date)} ${dom(date)}. ${monthsShort[month(date)]}`

/** "Søn 6." */
export const dayHeading = (date: string) => `${cap(weekdayName(date))} ${dom(date)}.`

/** "ons 16." */
export const shortDate = (date: string) => `${weekdayName(date)} ${dom(date)}.`

export const dayOfMonth = dom

/** "6.-12. dec." or "28. nov.-4. dec." */
export function rangeLabel(first: string, last: string): string {
  if (first === last) return `${dom(first)}. ${monthsDot[month(first)]}`
  const sameMonth = month(first) === month(last) && first.slice(0, 4) === last.slice(0, 4)
  return `${dom(first)}.${sameMonth ? '' : ` ${monthsDot[month(first)]}`}-${dom(last)}. ${monthsDot[month(last)]}`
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
