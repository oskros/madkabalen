import { factsOf, substituteMembers } from './shopFacts'
import { listKeyOf } from '../supabase/functions/_shared/listKey'
import { HOUR_MS } from './dates'
import { itemName } from './text'
import { parseInput, UNFILED } from './shoppingLists'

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

/** Supermarket goods that are not recipe ingredients, and drinks. `uses` ranks them on the scale of ingredient recipe counts. */
export type ShopItem = { name: string; category: string; uses: number; aliases: string[] }

export const fold = (s: string) => s.normalize('NFC').toLocaleLowerCase('da-DK').trim().replace(/\s+/g, ' ')
export const keyOf = (i: { key: string; name: string }) => fold(i.key || i.name)

export function summarise(past: Past[]): Known[] {
  const byKey = new Map<string, Known>()
  for (const p of past) {
    const key = keyOf(p)
    if (!key) continue
    let k = byKey.get(key)
    if (!k) {
      k = { key, name: p.name, category: p.category, family: p.family, count: 0, last: '', amounts: [] }
      byKey.set(key, k)
    }
    k.count++
    if (p.created_at > k.last) {
      k.last = p.created_at
      k.name = p.name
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

export const knownName = (name: string, family: string | null = null): Known => ({ key: fold(name), name, category: 'other', family, count: 0, last: '', amounts: [] })

const shopIndexCache = new WeakMap<ShopItem[], Map<string, ShopItem>>()
function shopIndex(shop: ShopItem[]): Map<string, ShopItem> {
  let index = shopIndexCache.get(shop)
  if (!index) {
    index = new Map()
    for (const s of shop) for (const w of [s.name, ...s.aliases]) index.set(fold(w), s)
    shopIndexCache.set(shop, index)
  }
  return index
}

/** The shop item a typed name is, by its name or one of its aliases ("WC-papir", "bleer str 4"). */
export const shopItemOf = (text: string, shop: ShopItem[]): ShopItem | null => shopIndex(shop).get(fold(text)) ?? null

/** A whole name that is a shop alias keeps its number: in "bleer str 4" the 4 is a size, not four packs. */
export function readTyped(text: string, shop: ShopItem[], amounts: boolean): { name: string; qty: number | null; unit: string | null } {
  const read = amounts && !shopItemOf(text, shop) ? parseInput(text) : { name: text.trim().replace(/\s+/g, ' '), qty: null, unit: null }
  return { ...read, name: itemName(read.name) }
}

/** Categories a household chose by hand, by list key; `mine` holds a person's choices for their private lists. */
export type Learned = { household: Record<string, string>; mine: Record<string, string> }

const UNDECIDED = new Set(['other', UNFILED])

/**
 * Where a new line goes: the household's own earlier choice, then the shop catalogue, then where the same thing went
 * before, then the picked suggestion. `other` lets the database decide from the ingredient catalogue.
 */
export function placeOf(name: string, picked: { key: string; category: string } | undefined, shop: ShopItem[], learned: Learned, isPrivate: boolean, history: { key: string; category: string }[]): { key: string; category: string } {
  const item = picked ? shop.find((s) => s.name === picked.key) ?? null : shopItemOf(name, shop)
  const key = picked?.key ?? item?.name ?? ''
  const look = key || fold(name)
  const chosen = (isPrivate ? learned.mine[look] : undefined) ?? learned.household[look]
  const before = history.find((h) => h.key === look)?.category
  const category = [chosen, item?.category, before, picked?.category].find((c) => c && !UNDECIDED.has(c)) ?? 'other'
  return { key, category }
}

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

export function rank(q: string, known: Known[], catalog: Entry[], shop: ShopItem[] = []): Known[] {
  const f = fold(q)
  if (!f) return []
  const { list, recipes } = prepare(catalog)
  const goods = new Map(shop.map((s) => [s.name, s]))
  const seen = new Set(known.map((k) => k.key))
  const out: { k: Known; t: number }[] = []
  const best = (words: string[]) => Math.min(9, ...words.map((w) => tier(w, f)).filter((t) => t >= 0))
  const consider = (k: Known, aliases: string[] = []) => {
    const t = Math.min(best([k.name, k.key]), best(aliases) + 1)
    if (t < 9) out.push({ k, t })
  }
  known.forEach((k) => consider(k, goods.get(k.key)?.aliases))
  for (const s of shop) {
    if (seen.has(s.name)) continue
    seen.add(s.name)
    consider({ ...knownName(s.name), category: s.category }, s.aliases)
  }
  for (const k of list) if (!seen.has(k.key) && k.key.includes(f)) consider(k)
  const used = (k: Known) => goods.get(k.key)?.uses ?? recipes.get(k.key) ?? 0
  return out
    .sort((a, b) => a.t - b.t || b.k.count - a.k.count || b.k.last.localeCompare(a.k.last) || used(b.k) - used(a.k) || (a.k.key < b.k.key ? -1 : a.k.key > b.k.key ? 1 : 0))
    .map((x) => x.k)
}

export function matches(q: string, known: Known[], catalog: Entry[], typedQty: boolean, max = 8, shop: ShopItem[] = []): { hits: Hit[]; best: Known | null } {
  const ranked = rank(q, known, catalog, shop)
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

export type Pop = 'in' | 'out'
export type Typed = { text: string; name: string; qty: number | null; unit: string | null }
export type Shown = { typed: Typed | null; hits: Hit[]; related: Hit[]; often: boolean }
export type Field = { text: string; held: Shown | null }

export const typeText = (text: string): Field => ({ text, held: null })
/** A tap clears the field and holds the rows in place; the typed text stays as a row only once it is on the list itself. */
export function tapped(f: Field, live: Shown, keepTyped: boolean): Field {
  const held = f.held ?? live
  return { text: '', held: keepTyped ? held : { ...held, typed: null } }
}
export const shownOf = (f: Field, live: Shown): Shown => f.held ?? live

export const TYPED_ID = 'typed'
/** The typed text with the item name spelled as it will be saved, amounts left as typed. */
export function savedSpelling(t: Typed): string {
  const at = t.text.toLocaleLowerCase('da-DK').indexOf(t.name.toLocaleLowerCase('da-DK'))
  return at < 0 ? t.text : t.text.slice(0, at) + t.name + t.text.slice(at + t.name.length)
}

export const typedHit = (t: Typed): Hit => ({ id: TYPED_ID, key: fold(t.name), name: t.name, category: 'other', qty: t.qty, unit: t.unit })

/** The suggestion that is the typed text itself. */
export const exactHit = (t: Typed, hits: Hit[]): Hit | null => hits.find((h) => h.qty === null && fold(h.name) === fold(t.name)) ?? null

export const addedCount = (mine: ReadonlySet<string>, open: ReadonlySet<string>) => [...mine].filter((id) => open.has(id)).length

export function related(best: Known, known: Known[], catalog: Entry[], past: Past[], exclude: Set<string>, max = 5): Hit[] {
  const all = new Map<string, Known>()
  for (const k of known) all.set(k.key, k)
  for (const k of prepare(catalog).list) if (!all.has(k.key)) all.set(k.key, k)
  const pick = (key: string): Known => all.get(key) ?? { key, name: key, category: 'other', family: null, count: 0, last: '', amounts: [] }
  const byUse = (a: Known, b: Known) => b.count - a.count || a.name.localeCompare(b.name, 'da')

  const kin: Known[] = []
  if (best.family) kin.push(...[...all.values()].filter((k) => k.family === best.family).sort(byUse))
  const members = substituteMembers(best.key)
  const head = members.length ? listKeyOf(best.key, factsOf(best.key)) : undefined
  kin.push(...members.map(pick))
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
