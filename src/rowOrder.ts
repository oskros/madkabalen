/** A row of the recipe form that can sit under a section heading: an ingredient line or a step. */
export type Sectioned = { key: string; group: string | null }

/** What the list shows, top to bottom: each section's heading before its first row, then the rows. */
export type Shown = { head: string | null } | { row: string }

export const startsRun = <T extends Sectioned>(xs: T[], i: number) => xs[i].group !== null && (i === 0 || xs[i - 1].group !== xs[i].group)

export function shownOf<T extends Sectioned>(xs: T[]): Shown[] {
  return xs.flatMap((x, i) => (startsRun(xs, i) ? [{ head: x.group }, { row: x.key }] : [{ row: x.key }]))
}

/**
 * Puts row `key` at `slot` in what the list shows without it. A row joins the section of the heading above it.
 * `pinLast` keeps the last row last, for the empty row new ingredients are typed into.
 */
export function dropRow<T extends Sectioned>(xs: T[], key: string, slot: number, pinLast = false): T[] {
  const moving = xs.find((x) => x.key === key)
  if (!moving || (pinLast && xs[xs.length - 1].key === key)) return xs
  const rest = shownOf(xs).filter((s) => !('row' in s && s.row === key))
  let at = Math.max(0, Math.min(slot, rest.length))
  if (pinLast) {
    const last = rest.findIndex((s) => 'row' in s && s.row === xs[xs.length - 1].key)
    at = Math.min(at, last)
  }
  if ('head' in (rest[0] ?? {})) at = Math.max(at, 1)
  const order = [...rest.slice(0, at), { row: key }, ...rest.slice(at)]
  let group: string | null = null
  for (const s of order.slice(0, at + 1)) if ('head' in s) group = s.head
  const byKey = new Map(xs.map((x) => [x.key, x]))
  const next = order.flatMap((s) => ('row' in s ? [s.row === key ? { ...moving, group } : byKey.get(s.row)!] : []))
  return sameOrder(next, xs) ? xs : next
}

/** One step up or down past the next row or heading; null when the row cannot go further. */
export function stepRow<T extends Sectioned>(xs: T[], key: string, dir: -1 | 1, pinLast = false): T[] | null {
  const at = shownOf(xs).findIndex((s) => 'row' in s && s.row === key)
  if (at < 0) return null
  const next = dropRow(xs, key, dir < 0 ? at - 1 : at + 1, pinLast)
  return next === xs ? null : next
}

function sameOrder<T extends Sectioned>(a: T[], b: T[]) {
  return a.length === b.length && a.every((x, i) => x.key === b[i].key && x.group === b[i].group)
}
