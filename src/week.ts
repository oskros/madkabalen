import type { PlanStatus } from './api'

export function isoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

function weekStart(week: string): Date {
  const [y, w] = week.split('-W').map(Number)
  const jan4 = new Date(Date.UTC(y, 0, 4))
  const monday = new Date(jan4)
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (w - 1) * 7)
  return monday
}

export function shiftWeek(week: string, by: number): string {
  const d = weekStart(week)
  d.setUTCDate(d.getUTCDate() + by * 7 + 3)
  return isoWeek(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

const months = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']

export function weekRange(week: string): string {
  const a = weekStart(week)
  const b = new Date(a)
  b.setUTCDate(a.getUTCDate() + 6)
  const left = a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()}.` : `${a.getUTCDate()}. ${months[a.getUTCMonth()]}`
  return `${left}–${b.getUTCDate()}. ${months[b.getUTCMonth()]}`
}

export function weekNumber(week: string): number {
  return Number(week.split('-W')[1])
}

export type SavedWeek = { week: string; status: PlanStatus }

const maxWeeksAhead = 12

export function navWeeks(saved: SavedWeek[], selected?: string, now = isoWeek()): string[] {
  const limit = shiftWeek(now, maxWeeksAhead)
  const weeks = new Set([...saved.map((w) => w.week), now, shiftWeek(now, 1)])
  const lastSaved = saved.map((w) => w.week).filter((w) => w >= now).sort().at(-1)
  if (lastSaved) {
    const following = shiftWeek(lastSaved, 1)
    if (following <= limit) weeks.add(following)
  }
  if (selected && selected >= now && selected <= limit) weeks.add(selected)
  return [...weeks].sort()
}
