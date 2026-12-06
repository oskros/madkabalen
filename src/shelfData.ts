import type { ShelfLife } from './shelf'

export type Confidence = 'high' | 'medium' | 'low'
export type ShelfEntry = ShelfLife & { confidence: Confidence | null }

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') field += text[++i]
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((f) => f !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f !== '')) rows.push(row)
  const [header, ...body] = rows
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

const num = (s: string) => (s === '' ? null : Number(s))

/** The research tables as the `shelf_life(name, category)` SQL function reads them: the ingredient's own row, else its category's, else long-life. */
export function shelfTable(shelfCsv: string, categoryCsv: string): (name: string, category: string) => ShelfEntry | null {
  const own = new Map(parseCsv(shelfCsv).map((r): [string, ShelfEntry] => [r.name, {
    keeps_days: Number(r.keeps_days),
    ripens: r.ripens === 'true',
    ripe_keeps_days: num(r.ripe_keeps_days),
    unripe_keeps_days: num(r.unripe_keeps_days),
    confidence: r.confidence as Confidence,
  }]))
  const byCategory = new Map(parseCsv(categoryCsv).map((r) => [r.category, Number(r.keeps_days)]))
  return (name, category) => {
    const row = own.get(name)
    if (row) return row
    const days = byCategory.get(category)
    return days === undefined ? null : { keeps_days: days, ripens: false, ripe_keeps_days: null, unripe_keeps_days: null, confidence: null }
  }
}
