import { addAmount, combineMeasures, describeAmounts, formatQty, haveStep, parseNumber, roundQty, type Amount, type Item, type Use } from './grocery'
import { FROZEN_SUFFIX, isFrozenName } from './frozen'
import { isOptionalLine } from './optional'
import { factsOf, type ShopFacts } from './shopFacts'
import { count, formatAmount, listText } from './text'
import { dateLabel, dayHeading, shortDate, today as todayIn } from './dates'
import { UNITS } from '../supabase/functions/chat/context'
import { AMOUNT_TEXT_MAX, ITEM_NAME_MAX, NAME_MAX } from './limits'
import { ALL_LISTS } from './route'

export type ShoppingList = {
  id: string
  name: string
  kind: ListKind
  group_by: GroupBy
  position: number
  is_default: boolean
  private: boolean
  created_by?: string | null
  deleted_at: string | null
}

export type ListItem = {
  id: string
  list_id: string
  name: string
  qty: number | null
  unit: string | null
  amount_text: string | null
  note: string | null
  key: string
  category: string
  position: number
  checked_at: string | null
  checked_by: string | null
  added_by: string | null
  created_at: string
  plan_id: string | null
  plan_date: string | null
  recipe_id: string | null
  cleared_at: string | null
  pending: boolean
  have_at: string | null
  /** How much of the line the household already has, in its unit: it buys the rest. */
  have_qty?: number | null
  family: string | null
  merged_into_key: string | null
  merged_into_name: string | null
  kept_apart: boolean
  /** The festmenu the line is bought for. */
  menu_id?: string | null
  /** Bought on this day, the festmenu's date, as it does not keep. */
  buy_on?: string | null
}

const UNIT_PART = `(${UNITS.join('|')})\\.?`
const NUM = '(\\d+(?:[.,]\\d+)?|½|¼|¾)'
const LEADING = new RegExp(`^${NUM}\\s*(?:x\\s+)?(?:${UNIT_PART}\\s+)?(.+)$`, 'i')
const TRAILING = new RegExp(`^(.+?)\\s+(?:x\\s*)?${NUM}\\s*(?:${UNIT_PART})?$`, 'i')

export function parseInput(text: string): { name: string; qty: number | null; unit: string | null } {
  const t = text.trim().replace(/\s+/g, ' ')
  const lead = t.match(LEADING)
  if (lead && lead[3]) return clean(lead[3], parseNumber(lead[1]), lead[2] ?? null)
  const trail = t.match(TRAILING)
  if (trail) return clean(trail[1], parseNumber(trail[2]), trail[3] ?? null)
  return { name: t, qty: null, unit: null }
}

function clean(name: string, qty: number | null, unit: string | null) {
  if (qty === null || qty <= 0) return { name, qty: null, unit: null }
  return { name: name.trim(), qty, unit: unit ? unit.toLowerCase() : null }
}

export type ListKind = 'dagligvarer' | 'gaver' | 'apotek' | 'byggemarked' | 'toj' | 'fest' | 'rejse' | 'husprojekter' | 'haveprojekter' | 'andet'
export type GroupBy = 'varegruppe' | 'opskrift' | 'ingen'

export const LIST_KINDS: { key: ListKind; label: string }[] = [
  { key: 'dagligvarer', label: 'Dagligvarer' },
  { key: 'gaver', label: 'Gaver' },
  { key: 'apotek', label: 'Apotek' },
  { key: 'byggemarked', label: 'Byggemarked' },
  { key: 'toj', label: 'Tøj' },
  { key: 'fest', label: 'Fest' },
  { key: 'rejse', label: 'Rejse' },
  { key: 'husprojekter', label: 'Husprojekter' },
  { key: 'haveprojekter', label: 'Haveprojekter' },
  { key: 'andet', label: 'Andet' },
]

export const GROUP_BY_LABELS: Record<GroupBy, string> = { varegruppe: 'Varegruppe', opskrift: 'Opskrift', ingen: 'Ingen' }

export const defaultGroupBy = (kind: ListKind): GroupBy => (kind === 'dagligvarer' ? 'varegruppe' : 'ingen')

// Only groceries draw on the recipe ingredient catalogue; projects are bought by the job, not by the gram.
export function kindRules(kind: ListKind): { grocery: boolean; amounts: boolean } {
  return { grocery: kind === 'dagligvarer', amounts: kind !== 'husprojekter' && kind !== 'haveprojekter' }
}

export function listKind(list: Pick<ShoppingList, 'kind' | 'is_default'>): ListKind {
  return list.is_default ? 'dagligvarer' : (list.kind ?? 'andet')
}

// A list learns what to suggest from every list of its kind, so a new gift list knows past gifts but not groceries.
export function sameKindLists(lists: ShoppingList[], kind: ListKind): Set<string> {
  return new Set(lists.filter((l) => listKind(l) === kind).map((l) => l.id))
}

// Dinners only reach the meal-plan list, so grouping by dinner means nothing anywhere else.
export function groupOptions(list: Pick<ShoppingList, 'is_default'>): GroupBy[] {
  return list.is_default ? ['varegruppe', 'opskrift', 'ingen'] : ['varegruppe', 'ingen']
}

export function listGrouping(list: Pick<ShoppingList, 'group_by' | 'is_default'>): GroupBy {
  const g = list.group_by ?? 'varegruppe'
  return groupOptions(list).includes(g) ? g : 'varegruppe'
}

/** A store zone, as Danish supermarkets lay them out. `categories` are its fine categories in shelf order; `pick` is the one an item gets when moved here by hand. */
export type StoreGroup = { id: string; label: string; categories: string[]; pick: string; tone?: Tone }
export type Tone = 'produce' | 'bread' | 'meat' | 'dairy' | 'pantry' | 'frost' | 'drinks' | 'house' | 'staple'

export const UNFILED = 'unfiled'

export const STORE_GROUPS: StoreGroup[] = [
  { id: 'produce', label: 'Frugt og grønt', categories: ['vegetable', 'fruit'], pick: 'vegetable', tone: 'produce' },
  { id: 'bread', label: 'Brød', categories: ['bread'], pick: 'bread', tone: 'bread' },
  { id: 'pantry', label: 'Kolonial', categories: ['grain', 'legume', 'preserved', 'oil', 'spice', 'nut', 'other'], pick: 'grain', tone: 'pantry' },
  { id: 'meat', label: 'Kød og fisk', categories: ['meat', 'fish'], pick: 'meat', tone: 'meat' },
  { id: 'chilled', label: 'Køl', categories: ['dairy', 'egg', 'cheese', 'chilled'], pick: 'dairy', tone: 'dairy' },
  { id: 'frozen', label: 'Frost', categories: ['frozen'], pick: 'frozen', tone: 'frost' },
  { id: 'drinks', label: 'Drikkevarer', categories: ['drinks'], pick: 'drinks', tone: 'drinks' },
  { id: 'household', label: 'Husholdning og pleje', categories: ['household', 'equipment', 'personal', 'kids'], pick: 'household', tone: 'house' },
  { id: UNFILED, label: 'Andet', categories: [UNFILED], pick: UNFILED, tone: 'staple' },
]

// A supermarket has no hardware aisle, so on grocery lists tools sit with household goods; other lists keep them apart.
export const TOOLS: StoreGroup = { id: 'tools', label: 'Byggemarked', categories: ['tools'], pick: 'tools' }

const zone = (id: string) => STORE_GROUPS.find((g) => g.id === id)!

export function groupOf(category: string, grocery = true): StoreGroup {
  if (category === 'tools') return grocery ? zone('household') : TOOLS
  return STORE_GROUPS.find((g) => g.categories.includes(category)) ?? zone('pantry')
}

/** Where a category sits inside its zone; tools come after the household goods. */
export function shelfOf(category: string): number {
  const cats = groupOf(category).categories
  const at = cats.indexOf(category)
  return at < 0 ? cats.length : at
}

/** A household's own zone order, zone id to rank. A zone it does not rank keeps its default place, and Andet stays last. */
export type StoreOrder = Record<string, number>

export function cleanOrder(raw: unknown): StoreOrder {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)))
}

export function zoneOrder(order: StoreOrder = {}, grocery = true): StoreGroup[] {
  const ranks = cleanOrder(order)
  const zones = STORE_GROUPS.filter((g) => g.id !== UNFILED)
    .map((g, i) => ({ g, i, at: ranks[g.id] ?? i, own: g.id in ranks ? 0 : 1 }))
    .sort((a, b) => a.at - b.at || a.own - b.own || a.i - b.i)
    .map((x) => x.g)
  return [...zones, ...(grocery ? [] : [TOOLS]), zone(UNFILED)]
}

/** The zones a household arranges, in its order: everything but Andet and Byggemarked. */
export const movableZones = (order: StoreOrder = {}) => zoneOrder(order).filter((g) => g.id !== UNFILED)

export const orderOf = (zones: StoreGroup[]): StoreOrder => Object.fromEntries(zones.filter((g) => g.id !== UNFILED).map((g, i) => [g.id, i]))

export const isDefaultOrder = (order: StoreOrder = {}) => movableZones(order).every((g, i) => g.id === STORE_GROUPS[i].id)

export const groupChoices = (grocery = true, order: StoreOrder = {}) => zoneOrder(order, grocery).filter((g) => g.id !== UNFILED)

/** The category an item gets when moved to a zone: its own when it already belongs there. */
export const movedCategory = (category: string, to: StoreGroup, grocery = true) => (groupOf(category, grocery).id === to.id ? category : to.pick)

export type Row = {
  key: string
  name: string
  category: string
  parts: ListItem[]
  checked: boolean
  planOnly: boolean
  family: string | null
  merged: boolean
  keptApart: boolean
}

export function amountOf(item: Pick<ListItem, 'qty' | 'unit' | 'amount_text'>): string {
  if (item.amount_text) return item.amount_text
  return formatAmount(item.qty, item.unit)
}

export const OPTIONAL_AMOUNT = 'evt.'

export const isOptionalRow = (row: Row) => row.parts.every((p) => p.amount_text === OPTIONAL_AMOUNT)

export function totalOf(parts: ListItem[]): string {
  const counted = parts.filter((p) => !p.amount_text && p.qty !== null)
  const amounts = counted.map((p) => ({ qty: p.qty, unit: p.unit }))
  const facts = factsOf(parts[0].key)
  const summed = counted.length > 1 ? describeAmounts(sumAmounts(amounts, facts), facts) : counted.map(amountOf).join('')
  return [summed, ...parts.filter((p) => p.amount_text && p.amount_text !== OPTIONAL_AMOUNT).map(amountOf)].filter(Boolean).join(' + ')
}

export function buildRows(items: ListItem[], byStore: boolean): Row[] {
  if (!byStore) {
    return items
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ key: i.id, name: i.name, category: i.category, parts: [i], checked: i.checked_at !== null, planOnly: i.plan_id !== null, family: null, merged: false, keptApart: false }))
  }
  const rows = new Map<string, ListItem[]>()
  for (const i of items) {
    const k = `${i.checked_at ? 'x' : 'o'}|${buyKey(i)}`
    rows.set(k, [...(rows.get(k) ?? []), i])
  }
  return [...rows].map(([key, parts]) => {
    parts.sort((a, b) => Number(a.merged_into_key !== null) - Number(b.merged_into_key !== null) || Number(a.plan_id !== null) - Number(b.plan_id !== null) || a.created_at.localeCompare(b.created_at))
    const lead = parts[0]
    return {
      key,
      name: lead.merged_into_name ?? lead.name,
      category: lead.category,
      parts,
      checked: lead.checked_at !== null,
      planOnly: parts.every((p) => p.plan_id !== null),
      family: parts.find((p) => p.family)?.family ?? null,
      merged: parts.some((p) => p.merged_into_key !== null),
      keptApart: parts.some((p) => p.kept_apart),
    }
  })
}

const buyKey = (i: ListItem) => i.merged_into_key ?? (i.key || i.name.toLowerCase())

const familyLabel = (family: string) => factsOf(family)?.plural ?? family

export type Block = { kind: 'row'; row: Row } | { kind: 'family'; family: string; label: string; rows: Row[] }

export function blocks(rows: Row[]): Block[] {
  const byFamily = new Map<string, Row[]>()
  const grouped = (r: Row) => r.family !== null && (r.merged || !r.keptApart)
  for (const r of rows) if (grouped(r)) byFamily.set(r.family!, [...(byFamily.get(r.family!) ?? []), r])
  const out: Block[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    const kin = grouped(r) ? byFamily.get(r.family!)! : []
    if (!r.family || !grouped(r) || (kin.length < 2 && !r.merged)) {
      out.push({ kind: 'row', row: r })
    } else if (!seen.has(r.family)) {
      seen.add(r.family)
      out.push({ kind: 'family', family: r.family, label: familyLabel(r.family), rows: [...kin].sort(byName) })
    }
  }
  const name = (b: Block) => (b.kind === 'row' ? b.row.name : b.label)
  const shelf = (b: Block) => (b.kind === 'row' ? shelfOf(b.row.category) : Math.min(...b.rows.map((r) => shelfOf(r.category))))
  return out.sort((a, b) => shelf(a) - shelf(b) || name(a).localeCompare(name(b), 'da'))
}

export type Patch = { id: string; patch: Partial<ListItem> }

export function mergePatches(rows: Row[], target: Row): Patch[] {
  const key = buyKey(target.parts[0])
  return rows
    .filter((r) => r !== target && !r.checked)
    .flatMap((r) => r.parts)
    .filter((p) => buyKey(p) !== key)
    .map((p) => ({ id: p.id, patch: { merged_into_key: key, merged_into_name: target.name } }))
}

export function splitPatches(rows: Row[]): Patch[] {
  return rows
    .filter((r) => !r.checked)
    .flatMap((r) => r.parts)
    .filter((p) => p.merged_into_key !== null)
    .map((p) => ({ id: p.id, patch: { merged_into_key: null, merged_into_name: null } }))
}

export function keepApartPatches(rows: Row[]): Patch[] {
  return rows
    .filter((r) => !r.checked && !r.merged)
    .flatMap((r) => r.parts)
    .filter((p) => !p.kept_apart)
    .map((p) => ({ id: p.id, patch: { kept_apart: true } }))
}

/** The patches that put each patched line back as it was before `patches`. */
export function revertPatches(parts: ListItem[], patches: Patch[]): Patch[] {
  const byId = new Map(parts.map((p) => [p.id, p]))
  return patches.flatMap(({ id, patch }) => {
    const before = byId.get(id)
    if (!before) return []
    const keys = Object.keys(patch) as (keyof ListItem)[]
    return [{ id, patch: Object.fromEntries(keys.map((k) => [k, before[k]])) as Partial<ListItem> }]
  })
}

const pieces = (unit: string | null) => unit === null || unit === 'stk'

/** The amount at home of a plan row counted in one unit, which the household can give instead of a plain yes or no. */
export type HaveAmount = { need: number; have: number; unit: string | null; step: number }

const round2 = (n: number) => Math.round(n * 100) / 100
const partHave = (p: ListItem) => p.have_qty ?? (p.have_at !== null && p.qty !== null ? p.qty : 0)

export function haveAmountOf(row: Row): HaveAmount | null {
  if (row.checked || row.merged || !row.planOnly) return null
  const unit = row.parts[0].unit
  if (row.parts.some((p) => p.qty === null || p.amount_text !== null || p.unit !== unit)) return null
  const need = round2(row.parts.reduce((n, p) => n + p.qty!, 0))
  return { need, have: Math.min(need, round2(row.parts.reduce((n, p) => n + partHave(p), 0))), unit, step: haveStep(need, unit) }
}

/** What is left to buy of a row the household has some of, and what it has; null when it has none or all. */
export function haveLeft(row: Row): { buy: string; have: string } | null {
  const a = haveAmountOf(row)
  if (!a || a.have <= 0 || a.have >= a.need) return null
  return { buy: formatAmount(round2(a.need - a.have), a.unit), have: formatQty(a.have) }
}

/** The amount at home spread over a row's lines, the first dinner's first; a line with all it needs is had. */
export function havePatches(row: Row, have: number, at: string): Patch[] {
  let rest = have
  const parts = [...row.parts].sort((a, b) => (a.plan_date ?? '').localeCompare(b.plan_date ?? '') || a.created_at.localeCompare(b.created_at))
  return parts.map((p) => {
    const share = round2(Math.min(rest, p.qty ?? 0))
    rest = round2(rest - share)
    return { id: p.id, patch: { have_qty: share > 0 ? share : null, have_at: share > 0 && share >= (p.qty ?? 0) ? (p.have_at ?? at) : null } }
  })
}

/** A line's amount at home after the plan changes its amount: had while it covers the amount, forgotten with a new unit. */
export function haveAfter(item: Pick<ListItem, 'have_qty' | 'have_at' | 'unit'>, qty: number | null, unit: string | null, at: string): Partial<ListItem> {
  if (item.have_qty == null) return {}
  if (qty === null || unit !== item.unit) return { have_qty: null, have_at: null }
  return { have_at: item.have_qty >= qty ? (item.have_at ?? at) : null }
}

function amountsOf(p: ListItem): Amount[] | null {
  if (!p.amount_text) return p.qty === null ? [] : [{ qty: p.qty, unit: p.unit }]
  const out: Amount[] = []
  for (const seg of p.amount_text.split(' + ')) {
    const m = seg.trim().match(/^(\d+(?:,\d+)?)?([½¼¾])?(?:\s+(g|kg|stk))?$/)
    if (!m || (!m[1] && !m[2])) return null
    out.push({ qty: (m[1] ? parseNumber(m[1])! : 0) + (m[2] ? parseNumber(m[2])! : 0), unit: m[3] ?? null })
  }
  return out
}

// Varieties counted in pieces and in grams add up by what one piece weighs when bought as one kind.
function grams(key: string, a: Amount): number | null {
  if (a.qty === null) return null
  if (a.unit === 'g') return a.qty
  if (a.unit === 'kg') return a.qty * 1000
  const each = factsOf(key)?.piece_g
  if (pieces(a.unit) && each) return a.qty * each
  return null
}

export function rowTotal(row: Row): string {
  const plain = totalOf(row.parts)
  if (!row.merged) return plain
  const target = buyKey(row.parts[0])
  const parts = row.parts.map((p) => ({ key: p.key, amounts: amountsOf(p), text: p.amount_text !== null }))
  if (parts.some((p) => p.amounts === null)) return plain
  const all = parts.flatMap((p) => p.amounts!.map((a) => ({ key: p.key, a })))
  const units = new Set(all.map(({ a }) => (pieces(a.unit) ? 'stk' : a.unit === 'kg' ? 'g' : a.unit)))
  const foreign = all.some(({ key }) => key !== target)
  const summable = units.size < 2 && !units.has('stk') && !parts.some((p) => p.text)
  if (!foreign || summable || all.some(({ key, a }) => grams(key, a) === null)) return plain
  const total = all.reduce((n, { key, a }) => n + grams(key, a)!, 0)
  const each = factsOf(target)?.piece_g
  if (each && all.some(({ key, a }) => key === target && pieces(a.unit))) return `ca. ${Math.ceil(total / each - 0.05)} stk`
  return total >= 1000 ? `ca. ${formatQty(Math.round(total / 100) / 10)} kg` : `ca. ${roundQty(total, 'g')} g`
}

/** `recipe`: the card holds what one recipe's sheet put on the list. */
export type Section = { id: string; label: string; rows: Row[]; tone?: Tone; subs?: Map<string, string>; day?: string; recipe?: string }

// Outside groceries the default category means nobody filed it, so it is not a pantry staple either.
export const zoneOf = (category: string, grocery = true) => groupOf(!grocery && category === 'other' ? UNFILED : category, grocery)

export function sections(rows: Row[], grocery = true, order: StoreOrder = {}): Section[] {
  const open = rows.filter((r) => !r.checked)
  return zoneOrder(order, grocery)
    .map((g) => ({ id: g.id, label: g.label, tone: g.tone, rows: open.filter((r) => zoneOf(r.category, grocery).id === g.id).sort(byShelf) }))
    .filter((s) => s.rows.length > 0)
}

function byName(a: Row, b: Row) {
  return a.name.localeCompare(b.name, 'da')
}

const byShelf = (a: Row, b: Row) => shelfOf(a.category) - shelfOf(b.category) || byName(a, b)

const DINNER_TOKEN = '(?:man|tir|ons|tor|fre|lør|søn) \\d{1,2}\\.'
const DINNER_LIST = `${DINNER_TOKEN}(?:(?:, | og )${DINNER_TOKEN})*`
const DAY_NOTE = new RegExp(`^(${DINNER_LIST}): (.+?)(?: · |$)`)
const tokensOf = (head: string) => head.match(new RegExp(DINNER_TOKEN, 'g')) ?? []
const noteDinners = (note: string | null) => tokensOf(note?.match(new RegExp(`^(${DINNER_LIST})(?=:| · |$)`))?.[1] ?? '')

// The card already names its own dinner, so a row only mentions the other dinners that need the same thing.
function otherDinners(row: Row, planId: string, token: string, dish: Map<string, string>): string | undefined {
  if (row.parts.some((p) => p.plan_id === null)) return undefined
  const tokens = [...new Set(row.parts.filter((p) => p.plan_id === planId).flatMap((p) => noteDinners(p.note)))].filter((t) => t !== token)
  if (tokens.length === 0) return ''
  const names = [...new Set(tokens.map((t) => dish.get(`${planId}|${t}`)).filter((x): x is string => Boolean(x)))]
  return `også ${listText(tokens)}${names.length ? `: ${names.join(', ')}` : ''}`
}

function dinnerOf(row: Row, planRank: Map<string, number>): ListItem | null {
  const planned = row.parts.filter((p) => p.plan_id !== null && p.plan_date !== null)
  return planned.sort((a, b) => a.plan_date!.localeCompare(b.plan_date!) || planRank.get(a.plan_id!)! - planRank.get(b.plan_id!)!)[0] ?? null
}

// One card per dinner; an ingredient several dinners share is bought for the first of them.
export function dinnerSections(rows: Row[], listItems: ListItem[] = [], order: StoreOrder = {}): Section[] {
  const open = rows.filter((r) => !r.checked)
  const parts = open.flatMap((r) => r.parts).filter((p) => p.plan_id !== null)
  const firstSeen = new Map<string, string>()
  for (const p of parts) if (!firstSeen.has(p.plan_id!) || p.created_at < firstSeen.get(p.plan_id!)!) firstSeen.set(p.plan_id!, p.created_at)
  const planRank = new Map([...firstSeen].sort((a, b) => a[1].localeCompare(b[1])).map(([id], i) => [id, i]))
  const dish = new Map<string, string>()
  for (const p of [...parts, ...listItems]) {
    const m = p.plan_id !== null ? p.note?.match(DAY_NOTE) : null
    if (!m) continue
    const tokens = tokensOf(m[1])
    const names = tokens.length === 1 ? [m[2]] : m[2].split(', ')
    if (names.length === tokens.length) tokens.forEach((t, i) => dish.set(`${p.plan_id}|${t}`, names[i]))
  }
  const cards = new Map<string, { date: string; rank: number; label: string; rows: Row[]; subs: Map<string, string> }>()
  const recipes = new Map<string, { at: string; label: string; rows: Row[]; subs: Map<string, string> }>()
  const rest: Row[] = []
  for (const r of open) {
    const d = dinnerOf(r, planRank)
    const own = d ? undefined : r.parts.find(fromRecipe)
    if (own) {
      const card = recipes.get(own.recipe_id!) ?? { at: own.created_at, label: dishOfNote(own.note), rows: [], subs: new Map<string, string>() }
      card.rows.push(r)
      if (card.at > own.created_at) card.at = own.created_at
      if (r.parts.every((p) => fromRecipe(p) && p.recipe_id === own.recipe_id)) card.subs.set(r.key, [...new Set(r.parts.map((p) => wordsOfNote(p.note)).filter(Boolean))].join(' · '))
      recipes.set(own.recipe_id!, card)
      continue
    }
    if (!d) {
      rest.push(r)
      continue
    }
    const id = `${d.plan_id}|${d.plan_date}`
    const token = shortDate(d.plan_date!)
    const name = dish.get(`${d.plan_id}|${token}`)
    const card = cards.get(id) ?? { date: d.plan_date!, rank: planRank.get(d.plan_id!)!, label: `${dayHeading(d.plan_date!)}${name ? `: ${name}` : ''}`, rows: [], subs: new Map<string, string>() }
    card.rows.push(r)
    const sub = otherDinners(r, d.plan_id!, token, dish)
    if (sub !== undefined) card.subs.set(r.key, sub)
    cards.set(id, card)
  }
  const aisle = new Map(zoneOrder(order).map((g, i) => [g.id, i]))
  const byAisle = (a: Row, b: Row) => aisle.get(groupOf(a.category).id)! - aisle.get(groupOf(b.category).id)! || byShelf(a, b)
  const out: Section[] = [...cards].sort((a, b) => a[1].date.localeCompare(b[1].date) || a[1].rank - b[1].rank).map(([id, c]) => ({ id, label: c.label, rows: c.rows.sort(byAisle), subs: c.subs }))
  for (const [recipe, c] of [...recipes].sort((a, b) => a[1].at.localeCompare(b[1].at))) out.push({ id: `opskrift-${recipe}`, label: c.label, rows: c.rows.sort(byAisle), subs: c.subs, recipe })
  if (rest.length) out.push({ id: 'other', label: 'Andet', rows: rest.sort(byAisle) })
  return out
}

export const BUY_ON_DAY = 'paa-dagen'

/** `day`: the date a section's lines are bought on. */
export function openSections(rows: Row[], grouping: GroupBy, grocery: boolean, listItems: ListItem[] = [], order: StoreOrder = {}, today = todayIn()): Section[] {
  // A festmenu's fish, herbs and produce that do not keep are bought on the day: last until then, first on the day.
  const dayOf = (r: Row) => (r.checked ? null : r.parts.find((p) => p.buy_on)?.buy_on ?? null)
  const days = [...new Set(rows.map(dayOf).filter((d): d is string => d !== null))].sort()
  const onDay: Section[] = days.map((day) => ({ id: `${BUY_ON_DAY}-${day}`, label: `Køb ${dateLabel(day)}`, day, rows: rows.filter((r) => dayOf(r) === day).sort(byShelf) }))
  const rest = days.length ? rows.filter((r) => dayOf(r) === null) : rows
  const place = (main: Section[]) => [...onDay.filter((s) => s.day! <= today), ...main, ...onDay.filter((s) => s.day! > today)]
  if (grouping === 'opskrift') return place(dinnerSections(rest, listItems, order))
  if (grouping === 'varegruppe') return place(sections(rest, grocery, order))
  return place([{ id: 'all', label: '', rows: rest.filter((r) => !r.checked) }].filter((s) => s.rows.length > 0))
}

export function checkedRows(rows: Row[]): Row[] {
  return rows
    .filter((r) => r.checked)
    .sort((a, b) => (b.parts[0].checked_at ?? '').localeCompare(a.parts[0].checked_at ?? ''))
}

export const onList = (i: ListItem) => i.cleared_at === null && !i.pending && i.have_at === null
export const isPending = (i: ListItem) => i.cleared_at === null && i.pending

export const isHad = (r: Row) => r.parts.every((p) => p.have_at !== null)

/** What goes on the list if the review ended now: every row the household has not ticked as had. Staples and kitchen tools arrive ticked, so they count only once unticked. */
export const toListCount = (rows: Row[]): number => rows.filter((r) => !isHad(r)).length

/** The new lines a plan has put on the list that wait for the review and would go on the list, counted as the list shows them. */
export const planPendingCount = (items: ListItem[], planId: string): number => toListCount(buildRows(items.filter((i) => i.plan_id === planId && isPending(i)), true))

export function partLabel(p: ListItem, who: (userId: string | null) => string): string {
  if (p.plan_id === null) return fromRecipe(p) && p.note ? dishOfNote(p.note) : who(p.added_by)
  return p.note ?? 'madplanen'
}

export function partsText(parts: ListItem[], label: (p: ListItem) => string): string {
  const other = (p: ListItem) => p.merged_into_key !== null && p.merged_into_key !== p.key
  if (parts.length === 1 && !other(parts[0])) return label(parts[0])
  return parts.map((p) => {
    const amount = [amountOf(p), other(p) ? p.name : ''].filter(Boolean).join(' ')
    return amount ? `${amount} (${label(p)})` : label(p)
  }).join(' + ')
}

export type PlanLine = {
  plan_id: string
  plan_date: string | null
  recipe_id: string | null
  key: string
  name: string
  category: string
  qty: number | null
  unit: string | null
  amount_text: string | null
  note: string | null
}

function dayLabel(days: number[], dishOf: Map<number, string>, dateOf: Map<number, string>): string {
  const dated = [...days].sort((a, b) => a - b).filter((d) => dateOf.has(d))
  if (dated.length === 0) return ''
  const dishes = [...new Set(dated.map((d) => dishOf.get(d)).filter((x): x is string => Boolean(x)))]
  return `${listText(dated.map((d) => shortDate(dateOf.get(d)!)))}${dishes.length ? `: ${dishes.join(', ')}` : ''}`
}

// A line several dinners share is bought for the next of them still to come, so a bought line never looks eaten;
// when every one of them is past, it belongs to the last. On one day the main dish comes before the side.
function dinnerFor(uses: Use[], dateOf: Map<number, string>, today: string): Use | undefined {
  const dated = uses.filter((u) => dateOf.has(u.day))
  const ahead = dated.find((u) => dateOf.get(u.day)! >= today)
  if (ahead) return ahead
  const last = dated[dated.length - 1]
  return last ? dated.find((u) => u.day === last.day) : uses[0]
}

/** `days` in the items, `dishOf` and `dateOf` are keyed by the dinner's day number. */
/** `frozen` holds fish to buy frozen, marked on its line and filed under Frost. */
/** The name and amount of a list line for an item, as both a plan and a festmenu write it. */
function lineFields(i: Item, frozen: Set<string>) {
  const suffix = frozen.has(i.key) ? FROZEN_SUFFIX : ''
  const name = `${i.name.slice(0, ITEM_NAME_MAX - suffix.length)}${suffix}`
  const amounts = i.amounts.filter((a) => a.qty !== null)
  const text = describeAmounts(amounts, i.facts)
  const single = amounts.length === 1 ? amounts[0] : null
  const plain = single && text === formatAmount(single.qty, single.unit)
  // Recipes sometimes leave the exact kind open ("krydderurter efter eget valg"); the recipe's own words let the shopper choose.
  const words = i.facts?.vague ? [...new Set(i.lines.map((l) => l.trim()))].join(' · ') : ''
  const optional = !text && i.lines.length > 0 && i.lines.every(isOptionalLine)
  return {
    key: i.key,
    name,
    category: frozen.has(i.key) ? 'frozen' : i.category,
    qty: plain ? single.qty : null,
    unit: plain ? single.unit : null,
    amount_text: optional ? OPTIONAL_AMOUNT : plain || !text ? null : text.slice(0, AMOUNT_TEXT_MAX),
    words,
  }
}

/** `days` in the items, `dishOf` and `dateOf` are keyed by the dinner's day number. */
/** `frozen` holds fish to buy frozen, marked on its line and filed under Frost. */
export function planLines(planId: string, items: Item[], dishOf: Map<number, string>, dateOf: Map<number, string>, today: string, frozen: Set<string> = new Set()): PlanLine[] {
  return items.map((i) => {
    const dinner = dinnerFor(i.uses, dateOf, today)
    const { words, ...fields } = lineFields(i, frozen)
    const note = [dayLabel(i.days, dishOf, dateOf), words].filter(Boolean).join(' · ')
    return {
      plan_id: planId,
      plan_date: dinner ? dateOf.get(dinner.day) ?? null : null,
      recipe_id: dinner?.recipe ?? null,
      ...fields,
      note: note ? note.slice(0, 300) : null,
    }
  })
}

/** A line put on a list from a recipe's own sheet: no plan or festmenu owns it, only its recipe marks it. */
export const fromRecipe = (i: Pick<ListItem, 'plan_id' | 'recipe_id' | 'menu_id'>) => i.plan_id === null && !i.menu_id && i.recipe_id !== null

const NOTE_PARTS = ' · '
const dishOfNote = (note: string | null) => note?.split(NOTE_PARTS)[0] ?? ''
const wordsOfNote = (note: string | null) => note?.split(NOTE_PARTS).slice(1).join(NOTE_PARTS) ?? ''

export type RecipeLine = Omit<PlanLine, 'plan_id' | 'recipe_id'> & { plan_id: null; recipe_id: string }

/** A recipe's lines for a list, each named after the dish as a plan's line names its dinner. */
export function recipeLines(recipeId: string, dish: string, items: Item[], frozen: Set<string> = new Set()): RecipeLine[] {
  return items.map((i) => {
    const { words, ...fields } = lineFields(i, frozen)
    return { plan_id: null, plan_date: null, recipe_id: recipeId, ...fields, note: [dish, words].filter(Boolean).join(NOTE_PARTS).slice(0, 300) }
  })
}

/** The list rows for a recipe's lines. Staples and kitchen tools arrive as had, as a plan's do, so they stay off the list until unticked. */
export function recipeRows(lines: RecipeLine[], listId: string, me: string | null, staples: Set<string>, at: string, newId: () => string): ListItem[] {
  const base = Date.parse(at) / 1000
  return lines.map((l, n) => ({
    ...l, id: newId(), list_id: listId, position: base + n / 1000, checked_at: null, checked_by: null, added_by: me, created_at: at,
    cleared_at: null, pending: false, have_at: startsAsHave(l, staples) ? at : null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false,
  }))
}

const FOOD_KINDS = new Set<ListKind>(['dagligvarer', 'fest', 'rejse', 'andet'])

/** The lists a recipe can go on: those food is bought for, in the household's order. */
export const foodLists = (lists: ShoppingList[]) => lists.filter((l) => FOOD_KINDS.has(listKind(l)))

export type OnList = { from: 'plan' | 'recipe' | 'menu' | null; added: ListItem[] }

/** Whether a recipe's lines already wait on a list, put there by a plan, a festmenu or the recipe's sheet. Bought lines and those marked had do not count. `added`: the lines its sheet put there that are not bought, which a removal takes off. */
export function recipeOnList(items: ListItem[], listId: string, recipeId: string): OnList {
  const mine = items.filter((i) => i.list_id === listId && i.recipe_id === recipeId && !i.cleared_at && !i.checked_at)
  const waiting = mine.filter((i) => i.pending || !i.have_at)
  const from = waiting.some((i) => i.plan_id !== null) ? 'plan' : waiting.some(fromRecipe) ? 'recipe' : waiting.some((i) => i.menu_id) ? 'menu' : null
  return { from, added: mine.filter(fromRecipe) }
}

export type MenuLine = Omit<PlanLine, 'plan_id'> & { plan_id: null; menu_id: string; buy_on: string | null }

/** A festmenu's lines: each names the dishes that need it, and what does not keep is bought on `date`. */
export function menuLines(menuId: string, date: string, items: Item[], dishOf: Map<string, string>, fresh: Set<string>): MenuLine[] {
  return items.map((i) => {
    const { words, ...fields } = lineFields(i, new Set())
    const dishes = [...new Set(i.uses.map((u) => dishOf.get(u.recipe)).filter((x): x is string => Boolean(x)))]
    const note = [dishes.join(', '), words].filter(Boolean).join(' · ')
    return {
      plan_id: null,
      plan_date: null,
      menu_id: menuId,
      recipe_id: i.uses[0]?.recipe ?? null,
      ...fields,
      note: note ? note.slice(0, 300) : null,
      buy_on: fresh.has(i.key) ? date : null,
    }
  })
}

function sumAmounts(amounts: Amount[], facts: ShopFacts | null): Amount[] {
  const summed: Amount[] = []
  for (const a of amounts) if (a.qty !== null) addAmount(summed, a, facts)
  return combineMeasures(summed.map((a) => ({ ...a, qty: Math.round(a.qty! * 100) / 100 })), facts)
}

// Basics nearly every kitchen keeps start as had, like the kitchen tools; unticking puts one on the list.
const startsAsHave = (l: { key: string; category: string }, staples: Set<string>) => l.category === 'equipment' || staples.has(l.key)

export type Reconcile<L extends PlanLine | MenuLine = PlanLine> = {
  insert: (L & { have: boolean })[]
  update: { id: string; patch: Partial<ListItem> }[]
  remove: string[]
}

/** `staples` holds the keys of the plan's pantry staples. `added` holds what the sheets of the plan's recipes put on its list: the plan takes such a line over instead of adding its own beside it. */
export function reconcile(planId: string, wanted: PlanLine[], existing: ListItem[], staples: Set<string> = new Set(), added: ListItem[] = []): Reconcile {
  return reconcileOwned((i) => i.plan_id === planId, wanted, existing, staples, { items: added, owner: { plan_id: planId } })
}

export function reconcileMenu(menuId: string, wanted: MenuLine[], existing: ListItem[], staples: Set<string> = new Set()): Reconcile<MenuLine> {
  return reconcileOwned((i) => i.menu_id === menuId, wanted, existing, staples)
}

function reconcileOwned<L extends PlanLine | MenuLine>(owned: (i: ListItem) => boolean, wanted: L[], existing: ListItem[], staples: Set<string>, adopt?: { items: ListItem[]; owner: Partial<ListItem> }): Reconcile<L> {
  const spare = (adopt?.items ?? []).filter((i) => fromRecipe(i) && i.cleared_at === null && !i.pending)
  const mine = existing.filter((i) => owned(i) && i.cleared_at === null)
  const have = new Map(mine.map((i) => [i.key, i]))
  const want = new Map(wanted.map((l) => [l.key, l]))
  const cleared = new Set(existing.filter((i) => owned(i) && i.cleared_at !== null).map((i) => i.key))
  const out: Reconcile<L> = { insert: [], update: [], remove: [] }
  for (const [k, item] of have) {
    if (want.has(k)) continue
    // Bought for a dinner that has left the plan: it stays bought, but no longer names that dinner.
    if (item.checked_at === null) out.remove.push(item.id)
    else if (item.plan_date !== null || item.recipe_id !== null || item.note !== null) out.update.push({ id: item.id, patch: { plan_date: null, recipe_id: null, note: null } })
  }
  for (const [k, line] of want) {
    const item = have.get(k)
    if (!item) {
      if (cleared.has(k)) continue
      const at = spare.findIndex((i) => i.key === k)
      if (at < 0) {
        out.insert.push({ ...line, have: startsAsHave(line, staples) })
        continue
      }
      const [taken] = spare.splice(at, 1)
      const bought = taken.checked_at !== null
      out.update.push({ id: taken.id, patch: { ...adopt!.owner, plan_date: line.plan_date, recipe_id: line.recipe_id, note: line.note, ...(!bought && { qty: line.qty, unit: line.unit, amount_text: line.amount_text, name: line.name }) } })
      continue
    }
    const patch: Partial<ListItem> = {}
    if (item.plan_date !== line.plan_date || item.recipe_id !== line.recipe_id || item.note !== line.note) {
      Object.assign(patch, { plan_date: line.plan_date, recipe_id: line.recipe_id, note: line.note })
    }
    if ('buy_on' in line && (item.buy_on ?? null) !== line.buy_on) patch.buy_on = line.buy_on
    // What was bought keeps its amount and name; only the dinner it is for follows the plan.
    if (item.checked_at === null) {
      if (item.qty !== line.qty || item.unit !== line.unit || item.amount_text !== line.amount_text) {
        Object.assign(patch, { qty: line.qty, unit: line.unit, amount_text: line.amount_text }, haveAfter(item, line.qty, line.unit, new Date().toISOString()))
      }
      if (item.name !== line.name) patch.name = line.name
      if (isFrozenName(item.name) !== isFrozenName(line.name)) patch.category = line.category
    }
    if (Object.keys(patch).length) out.update.push({ id: item.id, patch })
  }
  return out
}

/** An unlocked plan takes back what still waits for review. What was marked had or bought stays, no longer waiting, so it is not announced as new. */
export function releasePending(planId: string, existing: ListItem[]): { remove: string[]; keep: string[] } {
  const waiting = existing.filter((i) => i.plan_id === planId && i.pending && i.cleared_at === null)
  const untouched = (i: ListItem) => i.checked_at === null && i.have_at === null && i.have_qty == null
  return { remove: waiting.filter(untouched).map((i) => i.id), keep: waiting.filter((i) => !untouched(i)).map((i) => i.id) }
}

export type ListView = { kind: 'loading' } | { kind: 'overview' } | { kind: 'missing' } | { kind: 'list'; list: ShoppingList }

export function listView(lists: ShoppingList[], param: string | undefined, loaded: boolean, planList: string, autoOpen = true): ListView {
  if (param === planList) {
    const list = lists.find((l) => l.is_default) ?? lists[0]
    return list ? { kind: 'list', list } : { kind: loaded ? 'overview' : 'loading' }
  }
  if (param === ALL_LISTS) return { kind: lists.length === 0 && !loaded ? 'loading' : 'overview' }
  const asked = param ? lists.find((l) => l.id === param) : undefined
  if (asked) return { kind: 'list', list: asked }
  if (param) return { kind: loaded ? 'missing' : 'loading' }
  if (autoOpen && lists.length === 1) return { kind: 'list', list: lists[0] }
  return { kind: lists.length === 0 && !loaded ? 'loading' : 'overview' }
}

export function newList(name: string, kind: ListKind, groupBy: GroupBy, isPrivate: boolean, me: string | null, id: string, now: number): ShoppingList {
  const row: ShoppingList = { id, name: name.trim().slice(0, NAME_MAX), kind, group_by: groupBy, position: now / 1000, is_default: false, private: isPrivate, deleted_at: null }
  return me ? { ...row, created_by: me } : row
}

export function canChangePrivacy(list: ShoppingList, me: string | null): boolean {
  return !list.is_default && !!me && list.created_by === me
}

export type ListSummary = { left: number; notes: string[]; preview: string[]; more: number; span: [string, string] | null }

/** What the overview card says about a list: what is left, what the plan added (unless the plan notice above already says it), the plan dates it shops for, and the first things missing in list order. */
export function listSummary(items: ListItem[], list: ShoppingList, max = 5, order: StoreOrder = {}, planNote = true): ListSummary {
  const mine = items.filter((i) => i.list_id === list.id)
  const grouping = listGrouping(list)
  const rows = buildRows(mine.filter(onList), grouping !== 'ingen')
  const open = openSections(rows, grouping, kindRules(listKind(list)).grocery, mine, order).flatMap((s) => s.rows)
  const waiting = buildRows(mine.filter(isPending), true)
  const pending = toListCount(waiting)
  const fromPlan = pending ? `${count(pending, 'ny', 'nye')} fra madplanen` : waiting.length ? 'Varer fra madplanen' : null
  const notes = fromPlan && planNote ? [fromPlan] : []
  if (!open.length && !fromPlan) notes.push(rows.length ? 'Alt købt' : 'Ingen varer')
  const shown = open.length > max ? max - 1 : open.length
  const dates = mine.filter((i) => i.cleared_at === null && i.plan_date !== null).map((i) => i.plan_date!).sort()
  return { left: open.length, notes, preview: open.slice(0, shown).map((r) => r.name), more: open.length - shown, span: dates.length ? [dates[0], dates[dates.length - 1]] : null }
}

export type Avatar = { initial: string; name: string }

/** Who added a row, shown as an initial: only on shared lists, only for a line another member typed in. */
export function rowAvatar(row: Row, list: Pick<ShoppingList, 'private'>, me: string | null, names: Record<string, string>): Avatar | null {
  if (list.private || row.parts.length !== 1) return null
  const by = row.parts[0].added_by
  if (row.parts[0].plan_id !== null || !by || by === me) return null
  const name = names[by]
  return name ? { initial: name.trim().charAt(0).toLocaleUpperCase('da-DK'), name } : { initial: '?', name: 'en anden' }
}

/** Shared lists in a household with more than one member keep a column free for the avatars, so they line up. */
export function hasAvatarSlot(list: Pick<ShoppingList, 'private'>, me: string | null, names: Record<string, string>): boolean {
  return !list.private && Object.keys(names).some((id) => id !== me)
}
