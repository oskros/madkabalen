import { combineMeasures, describeAmounts, formatQty, type Amount, type Item } from './grocery'
import { isStaple } from './staples'

export type ShoppingList = {
  id: string
  name: string
  by_store: boolean
  position: number
  is_default: boolean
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
  plan_day: number | null
  recipe_id: string | null
  cleared_at: string | null
  pending: boolean
  have_at: string | null
}

const units = ['kg', 'g', 'l', 'dl', 'cl', 'ml', 'stk', 'pk', 'pakke', 'pakker', 'pose', 'poser', 'dåse', 'dåser', 'ds', 'bundt', 'bdt', 'glas', 'flaske', 'flasker', 'bakke', 'bakker', 'rulle', 'ruller', 'net', 'kasse', 'kasser']
const unitPart = `(${units.join('|')})\\.?`
const num = '(\\d+(?:[.,]\\d+)?|½|¼|¾)'
const leading = new RegExp(`^${num}\\s*(?:x\\s+)?(?:${unitPart}\\s+)?(.+)$`, 'i')
const trailing = new RegExp(`^(.+?)\\s+(?:x\\s*)?${num}\\s*(?:${unitPart})?$`, 'i')

function toNumber(s: string): number {
  if (s === '½') return 0.5
  if (s === '¼') return 0.25
  if (s === '¾') return 0.75
  return Number(s.replace(',', '.'))
}

export function parseInput(text: string): { name: string; qty: number | null; unit: string | null } {
  const t = text.trim().replace(/\s+/g, ' ')
  const lead = t.match(leading)
  if (lead && lead[3]) return clean(lead[3], toNumber(lead[1]), lead[2] ?? null)
  const trail = t.match(trailing)
  if (trail) return clean(trail[1], toNumber(trail[2]), trail[3] ?? null)
  return { name: capitalise(t), qty: null, unit: null }
}

function clean(name: string, qty: number, unit: string | null) {
  if (!Number.isFinite(qty) || qty <= 0) return { name: capitalise(name), qty: null, unit: null }
  return { name: capitalise(name.trim()), qty, unit: unit ? unit.toLowerCase() : null }
}

function capitalise(s: string) {
  return s ? s[0].toLocaleUpperCase('da-DK') + s.slice(1) : s
}

const shopNames = /(indkøb|handle|netto|rema|føtex|lidl|bilka|meny|irma|coop|kvickly|aldi|brugsen|superbrugsen|365|lóvbjerg|løvbjerg|spar|dagligvare|supermarked|apotek|matas|normal)/i

export function guessByStore(name: string): boolean {
  return shopNames.test(name)
}

export type StoreGroup = { id: string; label: string; categories: string[] }

export const storeGroups: StoreGroup[] = [
  { id: 'produce', label: 'Frugt og grønt', categories: ['vegetable', 'fruit'] },
  { id: 'bread', label: 'Brød', categories: ['bread'] },
  { id: 'meat', label: 'Kød og fisk', categories: ['meat', 'fish'] },
  { id: 'chilled', label: 'Køl', categories: ['chilled'] },
  { id: 'cheese', label: 'Ost', categories: ['cheese'] },
  { id: 'dairy', label: 'Mejeri og æg', categories: ['dairy', 'egg'] },
  { id: 'frozen', label: 'Frost', categories: ['frozen'] },
  { id: 'pantry', label: 'Kolonial', categories: ['grain', 'legume', 'nut', 'preserved', 'spice', 'oil', 'other'] },
  { id: 'drinks', label: 'Drikkevarer', categories: ['drinks'] },
  { id: 'household', label: 'Husholdning', categories: ['household'] },
  { id: 'personal', label: 'Personlig pleje', categories: ['personal'] },
  { id: 'kids', label: 'Baby og børn', categories: ['kids'] },
  { id: 'tools', label: 'Byggemarked', categories: ['tools'] },
]

export function groupOf(category: string): StoreGroup {
  return storeGroups.find((g) => g.categories.includes(category)) ?? storeGroups.find((g) => g.id === 'pantry')!
}

export function orderGroups(order: Record<string, number>): StoreGroup[] {
  const preset = new Map(storeGroups.map((g, i) => [g.id, i]))
  return [...storeGroups].sort((a, b) => (order[a.id] ?? preset.get(a.id)!) - (order[b.id] ?? preset.get(b.id)!))
}

export type Row = {
  key: string
  name: string
  category: string
  parts: ListItem[]
  checked: boolean
  planOnly: boolean
}

export function amountOf(item: Pick<ListItem, 'qty' | 'unit' | 'amount_text'>): string {
  if (item.amount_text) return item.amount_text
  if (item.qty === null) return ''
  return `${formatQty(item.qty)}${item.unit ? ` ${item.unit}` : ''}`
}

export function totalOf(parts: ListItem[]): string {
  const counted = parts.filter((p) => !p.amount_text && p.qty !== null)
  const summed = counted.length > 1 ? describeAmounts(parts[0].key, sumAmounts(counted, parts[0].key)) : counted.map(amountOf).join('')
  return [summed, ...parts.filter((p) => p.amount_text).map(amountOf)].filter(Boolean).join(' + ')
}

export function buildRows(items: ListItem[], byStore: boolean): Row[] {
  if (!byStore) {
    return items
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ key: i.id, name: i.name, category: i.category, parts: [i], checked: i.checked_at !== null, planOnly: i.plan_id !== null }))
  }
  const rows = new Map<string, ListItem[]>()
  for (const i of items) {
    const k = `${i.checked_at ? 'x' : 'o'}|${i.key || i.name.toLowerCase()}`
    rows.set(k, [...(rows.get(k) ?? []), i])
  }
  return [...rows.values()].map((parts) => {
    parts.sort((a, b) => Number(a.plan_id !== null) - Number(b.plan_id !== null) || a.created_at.localeCompare(b.created_at))
    const lead = parts[0]
    return {
      key: `${lead.checked_at ? 'x' : 'o'}|${lead.key || lead.name}`,
      name: lead.name,
      category: lead.category,
      parts,
      checked: lead.checked_at !== null,
      planOnly: parts.every((p) => p.plan_id !== null),
    }
  })
}

export type Section = { id: string; label: string; rows: Row[] }

const askHave = (r: Row) => r.planOnly && r.category !== 'equipment' && isStaple(r)
const askTool = (r: Row) => r.planOnly && r.category === 'equipment'

export function sections(rows: Row[], order: Record<string, number>, askPantry = true): Section[] {
  const open = rows.filter((r) => !r.checked)
  const pantry = askPantry ? open.filter(askHave) : []
  const tools = askPantry ? open.filter(askTool) : []
  const rest = open.filter((r) => !pantry.includes(r) && !tools.includes(r))
  const out: Section[] = orderGroups(order)
    .map((g) => ({ id: g.id, label: g.label, rows: rest.filter((r) => groupOf(r.category).id === g.id).sort(byName) }))
    .filter((s) => s.rows.length > 0)
  if (pantry.length) out.push({ id: 'pantry-check', label: 'Har du nok af?', rows: pantry.sort(byName) })
  if (tools.length) out.push({ id: 'tools-check', label: 'Har du det i køkkenet?', rows: tools.sort(byName) })
  return out
}

function byName(a: Row, b: Row) {
  return a.name.localeCompare(b.name, 'da')
}

export function checkedRows(rows: Row[]): Row[] {
  return rows
    .filter((r) => r.checked)
    .sort((a, b) => (b.parts[0].checked_at ?? '').localeCompare(a.parts[0].checked_at ?? ''))
}

export const onList = (i: ListItem) => i.cleared_at === null && !i.pending && i.have_at === null
export const awaitingCheck = (i: ListItem) => i.cleared_at === null && i.pending

export function partLabel(p: ListItem, who: (userId: string | null) => string): string {
  if (p.plan_id === null) return who(p.added_by)
  return p.note ?? 'madplanen'
}

export function partsText(parts: ListItem[], label: (p: ListItem) => string): string {
  if (parts.length === 1) return label(parts[0])
  return parts.map((p) => {
    const amount = amountOf(p)
    return amount ? `${amount} (${label(p)})` : label(p)
  }).join(' + ')
}

export type PlanLine = {
  plan_id: string
  plan_day: number | null
  key: string
  name: string
  category: string
  qty: number | null
  unit: string | null
  amount_text: string | null
  note: string | null
}

// Recipes sometimes leave the exact kind open ("krydderurter efter eget valg"); the recipe's own words let the shopper choose.
const vague = new Set(['krydderurter', 'urter', 'grøntsager', 'blandede grøntsager', 'grønt', 'salat', 'frugt', 'bær', 'nødder', 'kerner', 'ost', 'svampe', 'kål', 'rodfrugter', 'fisk', 'kød', 'krydderier', 'dressing', 'topping', 'pynt'])

function andList(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} og ${words.at(-1)}`
}

export function dayLabel(days: number[], dishOf: Map<number, string>): string {
  if (days.length === 0) return ''
  const dishes = [...new Set(days.map((d) => dishOf.get(d)).filter((x): x is string => Boolean(x)))]
  return `dag ${andList(days.map(String))}${dishes.length ? `: ${dishes.join(', ')}` : ''}`
}

export function planLines(planId: string, items: Item[], dishOf: Map<number, string>): PlanLine[] {
  return items.map((i) => {
    const amounts = i.amounts.filter((a) => a.qty !== null)
    const text = describeAmounts(i.key, amounts)
    const single = amounts.length === 1 ? amounts[0] : null
    const plain = single && text === `${formatQty(single.qty!)}${single.unit ? ` ${single.unit}` : ''}`
    const words = vague.has(i.key) ? [...new Set(i.lines.map((l) => l.trim()))].join(' · ') : ''
    const note = [dayLabel(i.days, dishOf), words].filter(Boolean).join(' · ')
    return {
      plan_id: planId,
      plan_day: i.days[0] ?? null,
      key: i.key,
      name: capitalise(i.name.slice(0, 120)),
      category: i.category,
      qty: plain ? single.qty : null,
      unit: plain ? single.unit : null,
      amount_text: plain || !text ? null : text.slice(0, 60),
      note: note ? note.slice(0, 300) : null,
    }
  })
}

function sumAmounts(amounts: Amount[], name: string): Amount[] {
  const byUnit = new Map<string | null, number>()
  for (const a of amounts) if (a.qty !== null) byUnit.set(a.unit, (byUnit.get(a.unit) ?? 0) + a.qty)
  return combineMeasures([...byUnit].map(([unit, qty]) => ({ qty: Math.round(qty * 100) / 100, unit })), name)
}

export const startsAsHave = (l: { key: string; category: string }) => l.category === 'equipment' || isStaple(l)

export type Reconcile = {
  insert: (PlanLine & { have: boolean })[]
  update: { id: string; patch: Partial<ListItem> }[]
  remove: string[]
}

export function reconcile(planId: string, wanted: PlanLine[], existing: ListItem[]): Reconcile {
  const mine = existing.filter((i) => i.plan_id === planId && i.cleared_at === null)
  const have = new Map(mine.map((i) => [i.key, i]))
  const want = new Map(wanted.map((l) => [l.key, l]))
  const cleared = new Set(existing.filter((i) => i.plan_id === planId && i.cleared_at !== null).map((i) => i.key))
  const out: Reconcile = { insert: [], update: [], remove: [] }
  for (const [k, item] of have) {
    if (!want.has(k) && item.checked_at === null) out.remove.push(item.id)
  }
  for (const [k, line] of want) {
    const item = have.get(k)
    if (!item) {
      if (!cleared.has(k)) out.insert.push({ ...line, have: startsAsHave(line) })
      continue
    }
    if (item.checked_at !== null) continue
    if (item.qty !== line.qty || item.unit !== line.unit || item.amount_text !== line.amount_text || item.note !== line.note || item.plan_day !== line.plan_day) {
      out.update.push({ id: item.id, patch: { qty: line.qty, unit: line.unit, amount_text: line.amount_text, note: line.note, plan_day: line.plan_day } })
    }
  }
  return out
}

export function release(planId: string, existing: ListItem[]): string[] {
  return existing
    .filter((i) => i.plan_id === planId && i.pending && i.cleared_at === null && i.checked_at === null && i.have_at === null)
    .map((i) => i.id)
}
