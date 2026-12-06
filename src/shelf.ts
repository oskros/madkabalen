export type ShelfLife = {
  keeps_days: number
  ripens: boolean
  ripe_keeps_days: number | null
  unripe_keeps_days: number | null
}

export type ShelfRow = {
  key: string
  dates: string[]
  lines: string[]
  shelf: ShelfLife | null
  family?: string | null
  frozen?: boolean
}

export type ShelfNote = { kind: 'late' | 'hard'; date: string | null; text: string }

const weekdays = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']

export function dayNo(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}

export function addDays(date: string, n: number): string {
  return new Date((dayNo(date) + n) * 86400000).toISOString().slice(0, 10)
}

function dateLabel(date: string): string {
  const d = new Date(dayNo(date) * 86400000)
  return `${weekdays[d.getUTCDay()]} ${d.getUTCDate()}.`
}

// The day before the first dinner is the latest likely shopping trip; a plan made for tonight is shopped the day it is ready.
export function shopDay(firstDinner: string, readyAt: string | null): string {
  const before = addDays(firstDinner, -1)
  return readyAt && readyAt > before ? readyAt : before
}

// A recipe asking for hard or green fruit wants it unripe, so buying it ahead is no problem to note.
const wantsUnripe = /(?<![a-zæøå])(hård[et]?|faste?|grøn(ne|t)?|umoden|umodne)(?![a-zæøå])/i

function status(shelf: ShelfLife, k: number, unripe: boolean): 'ok' | 'hard' | 'late' {
  if (!shelf.ripens || unripe || shelf.ripe_keeps_days === null || shelf.unripe_keeps_days === null) {
    return k > shelf.keeps_days ? 'late' : 'ok'
  }
  if (k <= shelf.ripe_keeps_days) return 'ok'
  return k <= shelf.unripe_keeps_days ? 'hard' : 'late'
}

/** A note per row that will not keep from the shopping day to a dinner that needs it. Buying hard does not save a late row, so late wins. */
export function shelfNotes(rows: ShelfRow[], shop: string, today: string): Map<string, ShelfNote> {
  const notes = new Map<string, ShelfNote>()
  const from = dayNo(shop)
  for (const row of rows) {
    if (!row.shelf || row.frozen) continue
    const unripe = row.lines.some((l) => wantsUnripe.test(l))
    const dates = [...new Set(row.dates)].filter((d) => d >= today).sort()
    const marks = dates.map((d) => ({ date: d, status: status(row.shelf!, dayNo(d) - from, unripe) }))
    const late = marks.find((m) => m.status === 'late')
    if (late) {
      notes.set(row.key, { kind: 'late', date: late.date, text: `Til ${dateLabel(late.date)}, holder ikke så længe` })
      continue
    }
    const hard = marks.find((m) => m.status === 'hard')
    if (!hard) continue
    const buy = row.family === 'tomat' ? 'køb dem faste' : 'køb den hård'
    const all = marks.every((m) => m.status === 'hard')
    notes.set(row.key, all
      ? { kind: 'hard', date: null, text: buy.charAt(0).toUpperCase() + buy.slice(1) }
      : { kind: 'hard', date: hard.date, text: `Til ${dateLabel(hard.date)}: ${buy}` })
  }
  return notes
}
