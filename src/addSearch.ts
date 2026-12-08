import { SUBSTITUTES } from './grocery'
import { capitalise } from './text'
import { HOUR_MS } from './dates'

export type Past = {
  id: string
  list_id: string
  name: string
  key: string
  category: string
  qty: number | null
  unit: string | null
  family: string | null
  plan_id: string | null
  created_at: string
  checked_at: string | null
}

export type Known = {
  key: string
  name: string
  category: string
  family: string | null
  count: number
  last: string
  amounts: { qty: number; unit: string | null; count: number; last: string }[]
}

export type Hit = {
  id: string
  key: string
  name: string
  category: string
  qty: number | null
  unit: string | null
}

export type Entry = string | { name: string; recipes: number; family: string | null }

export const fold = (s: string) => s.normalize('NFC').toLocaleLowerCase('da-DK').trim().replace(/\s+/g, ' ')
export const keyOf = (i: { key: string; name: string }) => fold(i.key || i.name)

export function summarise(past: Past[]): Known[] {
  const byKey = new Map<string, Known>()
  for (const p of past) {
    const key = keyOf(p)
    if (!key) continue
    let k = byKey.get(key)
    if (!k) {
      k = { key, name: capitalise(p.name), category: p.category, family: p.family, count: 0, last: '', amounts: [] }
      byKey.set(key, k)
    }
    k.count++
    if (p.created_at > k.last) {
      k.last = p.created_at
      k.name = capitalise(p.name)
      k.category = p.category
    }
    k.family ??= p.family
    if (p.plan_id === null && p.qty !== null) {
      const a = k.amounts.find((x) => x.qty === p.qty && x.unit === p.unit)
      if (a) {
        a.count++
        if (p.created_at > a.last) a.last = p.created_at
      } else k.amounts.push({ qty: p.qty, unit: p.unit, count: 1, last: p.created_at })
    }
  }
  return [...byKey.values()]
}

export function tier(name: string, q: string): number {
  const n = fold(name)
  if (!q) return -1
  if (n.startsWith(q)) return 0
  if (n.split(/[\s-]+/).some((w) => w.startsWith(q))) return 1
  if (n.includes(q)) return 2
  return -1
}

export function amountVariants(k: Known, max = 2): Hit[] {
  return [...k.amounts]
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, max)
    .map((a) => ({ id: `${k.key}|${a.qty}|${a.unit ?? ''}`, key: k.key, name: k.name, category: k.category, qty: a.qty, unit: a.unit }))
}


export const asHit = (k: Pick<Known, 'key' | 'name' | 'category'>): Hit => ({ id: k.key, key: k.key, name: k.name, category: k.category, qty: null, unit: null })

export const knownName = (name: string, family: string | null = null): Known => ({ key: fold(name), name: capitalise(name), category: 'other', family, count: 0, last: '', amounts: [] })

export const hold = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() }

const entryOf = (c: Entry) => (typeof c === 'string' ? { name: c, recipes: 0, family: null } : c)
const fromEntry = (c: Entry): Known => {
  const e = entryOf(c)
  return knownName(e.name, e.family)
}

type Prepared = { list: Known[]; recipes: Map<string, number> }
const preparedCache = new WeakMap<Entry[], Prepared>()
function prepare(catalog: Entry[]): Prepared {
  let p = preparedCache.get(catalog)
  if (!p) {
    const byKey = new Map<string, Known>()
    const recipes = new Map<string, number>()
    for (const c of catalog) {
      const k = fromEntry(c)
      recipes.set(k.key, Math.max(recipes.get(k.key) ?? 0, entryOf(c).recipes))
      if (!byKey.has(k.key)) byKey.set(k.key, k)
    }
    p = { list: [...byKey.values()], recipes }
    preparedCache.set(catalog, p)
  }
  return p
}

export function rank(q: string, known: Known[], catalog: Entry[]): Known[] {
  const f = fold(q)
  if (!f) return []
  const { list, recipes } = prepare(catalog)
  const seen = new Set(known.map((k) => k.key))
  const out: { k: Known; t: number }[] = []
  const consider = (k: Known) => {
    const t = Math.min(...[tier(k.name, f), tier(k.key, f)].map((t) => (t < 0 ? 9 : t)))
    if (t < 9) out.push({ k, t })
  }
  known.forEach(consider)
  for (const k of list) if (!seen.has(k.key) && k.key.includes(f)) consider(k)
  const used = (k: Known) => recipes.get(k.key) ?? 0
  return out
    .sort((a, b) => a.t - b.t || b.k.count - a.k.count || b.k.last.localeCompare(a.k.last) || used(b.k) - used(a.k) || (a.k.key < b.k.key ? -1 : a.k.key > b.k.key ? 1 : 0))
    .map((x) => x.k)
}

export function matches(q: string, known: Known[], catalog: Entry[], typedQty: boolean, max = 8): { hits: Hit[]; best: Known | null } {
  const ranked = rank(q, known, catalog)
  const hits: Hit[] = []
  ranked.forEach((k, i) => {
    hits.push(asHit(k))
    if (!typedQty && i < 2) hits.push(...amountVariants(k))
  })
  return { hits: hits.slice(0, max), best: ranked[0] ?? null }
}

// A trip: items ticked off on the same list within this long of each other were bought on one shopping run.
const TRIP_MS = HOUR_MS

export function historyFor(past: Past[], items: Past[], listIds: ReadonlySet<string>): Past[] {
  const ids = new Set(past.map((p) => p.id))
  return [...past, ...items.filter((i) => !ids.has(i.id))].filter((p) => listIds.has(p.list_id))
}

export function boughtWith(key: string, past: Past[]): Map<string, number> {
  const ticks = past.filter((p) => p.checked_at !== null)
  const mine = ticks.filter((p) => keyOf(p) === key)
  const out = new Map<string, number>()
  for (const m of mine) {
    const at = Date.parse(m.checked_at!)
    const trip = new Set(ticks.filter((p) => p.list_id === m.list_id && Math.abs(Date.parse(p.checked_at!) - at) <= TRIP_MS).map(keyOf))
    trip.delete(key)
    for (const k of trip) out.set(k, (out.get(k) ?? 0) + 1)
  }
  return out
}

export function related(best: Known, known: Known[], catalog: Entry[], past: Past[], exclude: Set<string>, max = 5): Hit[] {
  const all = new Map<string, Known>()
  for (const k of known) all.set(k.key, k)
  for (const k of prepare(catalog).list) if (!all.has(k.key)) all.set(k.key, k)
  const pick = (key: string): Known => all.get(key) ?? { key, name: capitalise(key), category: 'other', family: null, count: 0, last: '', amounts: [] }
  const byUse = (a: Known, b: Known) => b.count - a.count || a.name.localeCompare(b.name, 'da')

  const kin: Known[] = []
  if (best.family) kin.push(...[...all.values()].filter((k) => k.family === best.family).sort(byUse))
  const group = SUBSTITUTES.find((g) => g.members.includes(best.key) || g.key === best.key)
  const head = group?.key
  if (group) kin.push(...group.members.map(pick))
  if (head) kin.push(...[...all.values()].filter((k) => k.key !== head && (k.key.endsWith(` ${head}`) || k.key.endsWith(head))).sort(byUse))
  const together = [...boughtWith(best.key, past)].sort((a, b) => b[1] - a[1]).map(([k]) => pick(k))

  const out: Hit[] = []
  const taken = new Set([best.key, ...exclude])
  for (const k of [...kin, ...together]) {
    if (out.length >= max) break
    if (taken.has(k.key)) continue
    taken.add(k.key)
    out.push(asHit(k))
  }
  return out
}
