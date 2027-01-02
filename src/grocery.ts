import { afterLead, NO_LEAD_WORDS, type LeadWords } from '../supabase/functions/_shared/leadWords'
import { listKeyOf, type CitrusPart, type Facts, type ShopFacts } from '../supabase/functions/_shared/listKey'
import { countWordUnit } from '../supabase/functions/_shared/kcalLines'
import { pieceCount, type Piece } from '../supabase/functions/_shared/staples'

export type Line = {
  recipe_id: string
  ingredient_index: number
  raw: string
  name: string | null
  category: string
  parsed_item: string | null
  parsed_quantity: number | null
  parsed_unit: string | null
  quantity_basis: string | null
  recipe_servings: string | null
  list_name?: string | null
  /** Another ingredient the same recipe line names ("salt og peber"): listed without an amount. */
  extra?: boolean
  /** How the line's ingredient is bought. */
  shop?: ShopFacts | null
  /** How the ingredient it is bought as (`shop.buy_as`) is bought. */
  buy?: ShopFacts | null
  /** The dinner's staple ("+ ris"), listed with its main: an amount per person, whatever the main's servings. */
  staple?: boolean
  /** The share of another recipe the dish uses, for the lines that recipe brings (½ pizzadej); 1 for the dish's own lines. */
  scale?: number | null
  /** The line's weight for its recipe's own servings (recipe_line_grams), before `scale`. */
  grams?: number | null
  /** The recipe wants the line's meat or fish frozen and thawed. */
  thaw?: boolean
  /** The recipe asks for the line's fish in a form bought chilled: smoked, cured, tinned, in brine, whole, with skin or fresh. */
  chilled?: boolean
  /** The line's dish eats its fish raw or cured raw. */
  raw_dish?: boolean
  /** A staple's vegetable or potato, bought in whole pieces (or halves) for the household. */
  piece?: Piece | null
}

export type Parsed = { qty: number | null; unit: string | null; item: string }

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }

/** Unit words as recipes write them, to the unit they mean. */
export const UNIT_WORDS: Record<string, string> = {
  g: 'g', gr: 'g', gram: 'g', kg: 'kg', ml: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  stk: 'stk', 'stk.': 'stk', spsk: 'spsk', 'spsk.': 'spsk', tsk: 'tsk', 'tsk.': 'tsk',
  fed: 'fed', bundt: 'bundt', bdt: 'bundt', 'bdt.': 'bundt', dåse: 'dåse', dåser: 'dåse', ds: 'dåse', 'ds.': 'dåse',
  pakke: 'pakke', pakker: 'pakke', pk: 'pakke', 'pk.': 'pakke', håndfuld: 'håndfuld', håndfulde: 'håndfuld',
  skive: 'skive', skiver: 'skive', stilk: 'stilk', stilke: 'stilk', strimmel: 'strimmel', strimler: 'strimmel', knivspids: 'knivspids', knivspidser: 'knivspids',
  knsp: 'knivspids', nip: 'nip', nævefuld: 'håndfuld', nævefulde: 'håndfuld', deciliter: 'dl',
  spiseskefuld: 'spsk', spiseskefulde: 'spsk', teskefuld: 'tsk', teskefulde: 'tsk',
  potte: 'potte', potter: 'potte', bakke: 'bakke', bakker: 'bakke', pose: 'pose', poser: 'pose', glas: 'glas',
  flaske: 'flaske', flasker: 'flaske', tube: 'tube', tuber: 'tube',
}

export function parseNumber(s: string): number | null {
  const t = s.trim()
  if (FRACTIONS[t] !== undefined) return FRACTIONS[t]
  const mixed = t.match(/^(\d+)\s*([½¼¾⅓⅔])$/)
  if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]]
  const frac = t.match(/^(\d+)\/(\d+)$/)
  if (frac) return Number(frac[1]) / Number(frac[2])
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

const APPROXIMATELY = /^(?:ca\.?|cirka|omkring|godt|knap)\s+(?=[\d½¼¾⅓⅔])/i
const SPOON_SIZE = /^(?:strøgen|strøget|strøgne|toppet|toppede|topfyldt|topfyldte|knap|knappe|godt|gode|rundet)\s+/i

let modifierWords: ReadonlySet<string> = new Set()

/** The words that may stand between an amount and its unit ("2 store håndfulde"): line_modifier_words. */
export function setModifierWords(words: Iterable<string>) {
  modifierWords = new Set([...words].map((w) => w.toLowerCase()))
}

function unitAt(text: string): { unit: string; rest: string } | null {
  const word = text.match(/^([a-zæøå]+)\s*\.?(?:\s*,\s*|\s+)(.*)$/i)
  const unit = word && UNIT_WORDS[word[1].toLowerCase()]
  return unit ? { unit, rest: word[2] } : null
}

/** The unit right after the amount, or after modifier words, which then stay with the amount ("2 store håndfulde"). */
function takeUnit(rest: string): { unit: string | null; rest: string; mods: string } {
  rest = rest.replace(SPOON_SIZE, '')
  const direct = unitAt(rest)
  if (direct) return { ...direct, mods: '' }
  const mods: string[] = []
  let after = rest
  for (let cut = after.indexOf(' '); cut > 0 && modifierWords.has(after.slice(0, cut).toLowerCase()); cut = after.indexOf(' ')) {
    mods.push(after.slice(0, cut))
    after = after.slice(cut + 1)
  }
  const unit = mods.length ? unitAt(after) : null
  return unit ? { ...unit, mods: mods.join(' ') } : { unit: null, rest, mods: '' }
}

/** Amount, unit and item of a line, the amount read past a leading bullet, dash or lead word ("evt. 2 fed hvidløg"). */
export function parseLine(raw: string, leads: LeadWords = NO_LEAD_WORDS): Parsed {
  const text = afterLead(raw.trim().replace(/\s+/g, ' '), leads)
  const m = text.match(/^((?:\d+\/\d+|\d+(?:[.,]\d+)?)(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\s*-\s*((?:\d+(?:[.,]\d+)?)))?\s*(.*)$/)
  if (!m) return { qty: null, unit: null, item: text }
  const n = parseNumber(m[2] ?? m[1])
  const { unit, rest } = takeUnit(m[3])
  return { qty: n ? n : null, unit, item: rest.trim() }
}

const SHOWN_AMOUNT = /^((?:\d+\/\d+|\d+(?:[.,]\d+)?)(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\s*-\s*(\d+(?:[.,]\d+)?))?(?=\s)/

function readAmount(raw: string) {
  const text = raw.trim().replace(/\s+/g, ' ').replace(APPROXIMATELY, '')
  const m = text.match(SHOWN_AMOUNT)
  if (!m) return { text, m: null, unit: null, rest: text, mods: '' }
  return { text, m, ...takeUnit(text.slice(m[0].length).trim()) }
}

export function splitAmount(raw: string): { amount: string; item: string } {
  const { m, unit, rest, mods } = readAmount(raw)
  if (!m) return { amount: '', item: rest }
  const amount = m[0].replace(/(\d)\.(\d)/g, '$1,$2')
  return { amount: unit ? [amount, mods, unitFor(parseNumber(m[2] ?? m[1]) ?? 1, unit)].filter(Boolean).join(' ') : amount, item: rest }
}

// A pinch stays a pinch for any number of people.
const UNSCALED_UNITS = new Set(['knivspids', 'nip'])
// A handful differs from hand to hand, so a scaled amount shows its weight.
const WEIGHED_UNITS = new Set(['håndfuld'])
const THOUSANDS = /^\d{1,3}\.\d{3}$/

/**
 * A line's amount for `factor` times the recipe, rounded as the shopping list rounds; null when the line has no amount
 * that scales.
 */
export function scaleAmount(raw: string, factor: number): { amount: string; item: string } | null {
  const { m, unit, rest, mods } = readAmount(raw)
  if (!m || (unit && UNSCALED_UNITS.has(unit)) || THOUSANDS.test(m[1]) || (m[2] && THOUSANDS.test(m[2]))) return null
  const from = [m[1], m[2]].filter((x): x is string => !!x).map(parseNumber)
  if (from.some((q) => !q)) return null
  const scaled = from.map((q) => roundQty(q! * factor, unit))
  if (scaled.some((q) => q <= 0)) return null
  const shown = scaled[1] !== undefined && scaled[1] !== scaled[0] ? scaled : [scaled[0]]
  const amount = shown.map(formatQty).join('-')
  const last = shown[shown.length - 1]
  return { amount: unit ? [amount, mods, unitFor(last, unit)].filter(Boolean).join(' ') : amount, item: rest }
}

export function sentenceCase(heading: string): string {
  const text = heading.trim()
  const shouted = text === text.toUpperCase() ? text.toLowerCase() : text
  return shouted.charAt(0).toUpperCase() + shouted.slice(1)
}

export function childPortion(age: number): number {
  return age <= 2 ? 0.25 : age <= 6 ? 0.5 : age <= 11 ? 0.75 : 1
}

export function portions(adults: number, childAges: number[]): number {
  return adults + childAges.reduce((n, a) => n + childPortion(a), 0)
}

export function recipeServings(s: string | null): number {
  const n = Number(s?.match(/\d+/)?.[0] ?? 0)
  return n > 0 ? n : 4
}

function servingVariants(lines: { raw: string }[], leads: LeadWords): number[][] {
  const groups = new Map<string, number[]>()
  lines.forEach((l, i) => {
    const p = parseLine(l.raw, leads)
    if (p.qty === null) return
    const key = `${p.item.toLowerCase()}|${p.unit ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), i])
  })
  return [...groups.values()].filter((idx) => {
    if (idx.length < 3) return false
    const qtys = idx.map((i) => parseLine(lines[i].raw, leads).qty!)
    return qtys.every((q, i) => i === 0 || q > qtys[i - 1])
  })
}

export function pickServingVariants<T extends { raw: string }>(lines: T[], servings: number, leads: LeadWords = NO_LEAD_WORDS): T[] {
  const drop = new Set<number>()
  for (const idx of servingVariants(lines, leads)) {
    const keep = idx[Math.min(Math.max(1, Math.ceil(servings)), idx.length) - 1]
    for (const i of idx) if (i !== keep) drop.add(i)
  }
  return lines.filter((_, i) => !drop.has(i))
}

/** How many head counts a recipe with one line per head count covers; 0 for an ordinary recipe. */
export function variantCount(lines: { raw: string }[], leads: LeadWords = NO_LEAD_WORDS): number {
  return Math.max(0, ...servingVariants(lines, leads).map((idx) => idx.length))
}

export function isVariantRecipe(lines: { raw: string }[], leads: LeadWords = NO_LEAD_WORDS): boolean {
  return variantCount(lines, leads) > 0
}

// Shares are stored to four decimals (⅔ as 0.6667), so an amount a hair over a step is that step.
const CEIL_SLACK = 1e-3

function ceilTo(v: number, step: number) {
  return Math.ceil(v / step - CEIL_SLACK) * step
}

export function roundQty(qty: number, unit: string | null): number {
  if (unit === 'g' || unit === 'ml') {
    if (qty < 10) return Math.round(qty * 10) / 10
    if (qty < 50) return ceilTo(qty, 5)
    if (qty < 200) return ceilTo(qty, 25)
    return ceilTo(qty, 50)
  }
  if (unit === 'kg' || unit === 'l') return ceilTo(qty, 0.25)
  if (unit !== null && HALF_UNITS.has(unit)) return ceilTo(qty, 0.5)
  return ceilTo(qty, 1)
}

const HALF_UNITS = new Set(['spsk', 'tsk', 'dl', 'bundt', 'håndfuld', 'stilk', 'cl'])

/** The step a household counts what it has at home in: grams by 10, 50 or 100, kilos and litres by the quarter, halves where amounts are rounded to halves, and pieces whole unless the plan asks for a half. */
export function haveStep(need: number, unit: string | null): number {
  if (unit === 'g' || unit === 'ml') return need <= 100 ? 10 : need < 1000 ? 50 : 100
  if (unit === 'kg' || unit === 'l') return 0.25
  if (unit !== null && HALF_UNITS.has(unit)) return 0.5
  return Number.isInteger(need) ? 1 : 0.5
}

export function formatQty(qty: number): string {
  const whole = Math.floor(qty)
  const rest = Math.round((qty - whole) * 100) / 100
  const frac = rest === 0.5 ? '½' : rest === 0.25 ? '¼' : rest === 0.75 ? '¾' : null
  if (frac) return whole ? `${whole}${frac}` : frac
  return String(Math.round(qty * 10) / 10).replace('.', ',')
}

export type Amount = { qty: number | null; unit: string | null }

/** A dinner day and the recipe on it that needs the item. */
export type Use = { day: number; recipe: string }
export type Item = { key: string; name: string; category: string; amounts: Amount[]; days: number[]; uses: Use[]; lines: string[]; facts: ShopFacts | null }

function addUse(x: { days: number[]; uses: Use[] }, day: number | undefined, recipe: string) {
  if (!day) return
  if (!x.days.includes(day)) x.days.push(day)
  if (!x.uses.some((u) => u.day === day && u.recipe === recipe)) x.uses.push({ day, recipe })
}

// Recipe articles mix cooking time, servings, nutrition and tips into the ingredient list.
export const isMetaLine = (raw: string) => /^(tid|antal( personer)?|energi pr\.[^:]*|fordelt på|tip|prøv også)\s*:/i.test(raw.trim())
const JUNK = /^(læs mere|se også|se opskrift|tip\b)|https?:|www\.|:\s*$/i

const MEASURES: Record<string, [string, number]> = { g: ['g', 1], kg: ['g', 1000], ml: ['dl', 0.01], cl: ['dl', 0.1], dl: ['dl', 1], l: ['dl', 10] }
const SPOONS_IN_DL: Record<string, number> = { spsk: 0.15, tsk: 0.05 }
const SPOONS_IN_TBSP: Record<string, number> = { spsk: 1, tsk: 1 / 3 }

// Spoonfuls of something bought in packs come out of a pack already on the list.
const PACK_UNITS = new Set(['dåse', 'pakke', 'glas', 'bundt', 'tube', 'pose', 'flaske', 'bakke'])

const GRAMS: Record<string, number> = { g: 1, kg: 1000 }
const DL: Record<string, number> = { ml: 0.01, cl: 0.1, dl: 1, l: 10, spsk: 0.15, tsk: 0.05 }
const measureOf = (unit: string | null) => (unit === null || unit === 'stk' ? 'stk' : GRAMS[unit] ? 'g' : DL[unit] ? 'dl' : unit)

function grams(a: Amount, unitG: Record<string, number>): number | null {
  if (GRAMS[a.unit!]) return a.qty! * GRAMS[a.unit!]
  if (DL[a.unit!]) return unitG.dl ? a.qty! * DL[a.unit!] * unitG.dl : null
  const each = a.unit === null ? unitG.antal ?? unitG.stk : unitG[a.unit]
  return each ? a.qty! * each : null
}

function inUnit(a: Amount, unit: string, unitG: Record<string, number>): number | null {
  const measure = a.unit === null && unitG.antal ? 'antal' : measureOf(a.unit)
  if (measure === unit) return a.qty! * (GRAMS[a.unit!] ?? DL[a.unit!] ?? 1)
  const g = grams(a, unitG)
  const per = unit === 'g' ? 1 : unitG[unit]
  return g !== null && per ? g / per : null
}

/** Amounts measured in different ways, as one amount in the unit the ingredient is bought in, where its weights are known. */
function toBuyUnit(amounts: Amount[], facts: Facts): Amount[] {
  const unit = facts?.buy_unit
  if (!unit) return amounts
  const unitG = facts.unit_g ?? {}
  const margin = facts.pack_margin
  const whole = margin != null
  const bareCount = unitG.antal !== undefined && amounts.some((a) => a.qty !== null && a.unit === null)
  if (!whole && !bareCount && new Set(amounts.filter((a) => a.qty !== null).map((a) => measureOf(a.unit))).size < 2) return amounts
  let total = 0
  let converted = 0
  const rest: Amount[] = []
  for (const a of amounts) {
    const q = a.qty === null ? null : inUnit(a, unit, unitG)
    if (q === null) rest.push(a)
    else {
      total += q
      converted++
    }
  }
  if (converted === 0 || (!whole && !bareCount && converted < 2)) return amounts
  if (!whole && rest.some((a) => a.unit && PACK_UNITS.has(a.unit))) return amounts
  if (whole) return [{ qty: Math.max(1, Math.ceil(total - margin - 1e-9)), unit }, ...rest]
  if (unit === 'stk' || unit === 'fed') return [{ qty: Math.ceil(total - 1e-9), unit }, ...rest]
  if (unit === 'g') return [total >= 1000 ? { qty: total / 1000, unit: 'kg' } : { qty: total, unit: 'g' }, ...rest]
  if (unit === 'dl') return [total >= 10 ? { qty: total / 10, unit: 'l' } : { qty: total, unit: 'dl' }, ...rest]
  return amounts
}

// Spoonfuls short of a whole pack fit in the leftovers of the packs already bought.
function foldSpoons(amounts: Amount[], facts: Facts): Amount[] {
  const isSpoon = (a: Amount) => a.qty !== null && a.unit !== null && SPOONS_IN_TBSP[a.unit] !== undefined
  const spoonAmounts = amounts.filter(isSpoon)
  if (spoonAmounts.length === 0) return amounts
  const tbsp = spoonAmounts.reduce((n, a) => n + a.qty! * SPOONS_IN_TBSP[a.unit!], 0)
  const rest = amounts.filter((a) => !isSpoon(a))
  const packs = new Set(rest.filter((a) => a.qty !== null && a.unit && PACK_UNITS.has(a.unit)).map((a) => a.unit))
  if (packs.size === 1) {
    const perPack = facts?.tbsp_per_pack
    const extra = perPack ? Math.floor(tbsp / perPack + 1e-9) : 0
    let added = false
    return rest.map((a) => {
      if (added || a.qty === null || !a.unit || !packs.has(a.unit)) return a
      added = true
      return { ...a, qty: a.qty + extra }
    })
  }
  if (spoonAmounts.length < 2) return amounts
  return [...rest, tbsp >= 1 - 1e-9 ? { qty: tbsp, unit: 'spsk' } : { qty: tbsp * 3, unit: 'tsk' }]
}

export function combineMeasures(amounts: Amount[], facts: Facts = null): Amount[] {
  return foldSpoons(combineMetric(toBuyUnit(amounts, facts)), facts)
}

function combineMetric(amounts: Amount[]): Amount[] {
  const metricVolume = amounts.some((a) => a.qty !== null && a.unit && MEASURES[a.unit]?.[0] === 'dl')
  const base = (a: Amount): [string, number] | undefined => {
    if (a.qty === null || !a.unit) return undefined
    if (MEASURES[a.unit]) return MEASURES[a.unit]
    return metricVolume && SPOONS_IN_DL[a.unit] ? ['dl', SPOONS_IN_DL[a.unit]] : undefined
  }
  const count = new Map<string, number>()
  for (const a of amounts) {
    const m = base(a)
    if (m) count.set(m[0], (count.get(m[0]) ?? 0) + 1)
  }
  const out: Amount[] = []
  const totals = new Map<string, number>()
  for (const a of amounts) {
    const m = base(a)
    if (!m || (count.get(m[0]) ?? 0) < 2) out.push(a)
    else totals.set(m[0], (totals.get(m[0]) ?? 0) + a.qty! * m[1])
  }
  for (const [unit, qty] of totals) {
    if (unit === 'g') out.push(qty >= 1000 ? { qty: qty / 1000, unit: 'kg' } : { qty, unit: 'g' })
    else out.push(qty >= 10 ? { qty: qty / 10, unit: 'l' } : { qty, unit: 'dl' })
  }
  return out
}

const SPOONS: Record<string, number> = { spsk: 1, tsk: 1 / 3, dl: 20 / 3, cl: 2 / 3, ml: 1 / 15, l: 200 / 3 }

/** How many whole fruits an amount of a citrus part takes: null for an amount without a number, undefined when it can't be told. */
function citrusFruits(y: ShopFacts, part: CitrusPart, a: Amount): number | null | undefined {
  if (a.qty === null) return a.unit === null || a.unit === 'stk' ? null : undefined
  if (a.unit === null || a.unit === 'stk') return part === 'slice' ? a.qty / y.slices! : a.qty
  if (part === 'slice' && a.unit === 'skive') return a.qty / y.slices!
  const tbsp = SPOONS[a.unit]
  if (tbsp === undefined || part === 'whole' || part === 'slice') return undefined
  if (part === 'juice' && y.juice_bottled && tbsp * a.qty > 3 * y.juice_tbsp!) return undefined
  return (a.qty * tbsp) / (part === 'juice' ? y.juice_tbsp! : y.zest_tbsp!)
}

const isPieces = (a: Amount) => a.qty !== null && (a.unit === null || a.unit === 'stk')

/** The unit a count word of the ingredient names in what a line counts: "6 savojkålsblade" are leaves. */
function namedUnit(p: Parsed, shop: Facts): string | null {
  const words = shop?.count_words
  if (p.qty === null || (p.unit !== null && p.unit !== 'stk') || !words) return null
  return countWordUnit(p.item, (w) => (Object.hasOwn(words, w) ? words[w] : undefined))
}

/** The unit a count on a recipe line is in, where a word on the line or the size of the count says more than the unit written. */
function countedUnit(p: Parsed, shop: Facts): string | null {
  if (p.qty === null || (p.unit !== null && p.unit !== 'stk') || !shop) return p.unit
  const named = namedUnit(p, shop)
  if (named) return named
  if (p.unit === 'stk' && shop.stk_head_max != null && p.qty > shop.stk_head_max) return null
  return p.unit
}

/** A bare count and stk both count pieces, so they add up, as stk when either says stk, unless a bare count of the ingredient weighs something else. */
export function addAmount(amounts: Amount[], amount: Amount, facts: Facts = null) {
  const pieces = (amount.unit === null || amount.unit === 'stk') && facts?.unit_g?.antal === undefined
  const same = amounts.find((a) => a.qty !== null && (a.unit === amount.unit || (pieces && (a.unit === null || a.unit === 'stk'))))
  if (!same) {
    amounts.push({ ...amount })
    return
  }
  same.qty! += amount.qty!
  if (amount.unit === 'stk') same.unit = 'stk'
}

/** The amount the list counts for one recipe line made for `servings` (`factor` times the recipe), before it adds and rounds. */
export function lineAmount(l: Line, servings: number, factor: number, variant: boolean, people?: number, leads: LeadWords = NO_LEAD_WORDS): { amount: Amount; itemText: string } {
  let amount: Amount
  let itemText: string
  const share = factor * Number(l.scale ?? 1)
  if (l.staple) {
    amount = { qty: Number(l.parsed_quantity) * servings, unit: l.parsed_unit }
    itemText = l.parsed_item ?? ''
  } else if (l.extra) {
    amount = { qty: null, unit: null }
    itemText = l.parsed_item ?? ''
  } else if (l.parsed_item && !variant) {
    const q = sourceQty(l, leads)
    const unit = l.parsed_unit ? UNIT_WORDS[l.parsed_unit.toLowerCase()] ?? l.parsed_unit : null
    amount = { qty: q === null ? null : l.quantity_basis === 'per_serving' ? q * servings : q * share, unit: namedUnit({ qty: q, unit, item: l.parsed_item }, l.shop) ?? unit }
    itemText = l.parsed_item
  } else {
    const p = parseLine(l.raw, leads)
    amount = { qty: p.qty === null ? null : l.quantity_basis === 'per_serving' ? p.qty * servings : p.qty * share, unit: countedUnit(p, l.shop) }
    itemText = p.item
  }
  if (!variant && weighed(l, amount)) amount = { qty: Number(l.grams) * share, unit: 'g' }
  const pieceOf = l.staple ? amount.qty : l.grams != null ? Number(l.grams) * share : null
  if (l.piece && pieceOf) amount = { qty: pieceCount(pieceOf, l.piece) * l.piece.g, unit: 'g' }
  const shop = l.shop ?? null
  // A roast bought whole feeds more than the recipe's servings, so a bigger household doesn't need a second one.
  if (shop?.whole_joint && isPieces(amount) && factor > 1) {
    amount.qty = Math.max(amount.qty! / factor, Math.floor(amount.qty!))
  }
  // Everyone at the table gets a whole bun or wrap, children included, so bread follows the number of people rather than portions.
  if (people && (!variant || l.staple) && shop?.per_person && isPieces(amount)) {
    amount.qty = Math.ceil(amount.qty! * people / servings - 1e-9)
  }
  return { amount, itemText }
}

const weighed = (l: Line, a: Amount) =>
  !l.staple && !l.extra && Number(l.grams) > 0 && l.quantity_basis !== 'per_serving' && a.qty !== null && !!a.unit && WEIGHED_UNITS.has(a.unit)

/** The amount a recipe line gives for the recipe's own servings, as the list reads it. */
function sourceQty(l: Line, leads: LeadWords): number | null {
  if (!l.parsed_item) return parseLine(l.raw, leads).qty
  return l.parsed_quantity === null || Number(l.parsed_quantity) === 0 ? null : Number(l.parsed_quantity)
}

const unitWord = (u: string | null) => (u ? UNIT_WORDS[u.toLowerCase()] ?? u : null)

/**
 * A recipe line as the sheet shows it for `servings`: the amount the shopping list counts for the line, in the line's own
 * words. Null when the line has no amount that scales, or the list reads another amount or unit from it than its text says.
 */
export function sheetAmount(raw: string, line: Line | undefined, servings: number, ownServings: number, people?: number, leads: LeadWords = NO_LEAD_WORDS): { amount: string; item: string } | null {
  if (!line) return scaleAmount(raw, servings / ownServings)
  const factor = servings / recipeServings(line.recipe_servings)
  const listed = lineAmount({ ...line }, servings, factor, false, people, leads).amount
  const from = sourceQty(line, leads)
  const text = parseLine(raw, leads)
  if (listed.qty === null || from === null || text.qty !== from) return null
  if (line.parsed_item && unitWord(line.parsed_unit) !== text.unit) return null
  if (listed.unit === 'g' && text.unit && WEIGHED_UNITS.has(text.unit)) return { amount: gramsText(listed.qty), item: splitAmount(raw).item }
  return scaleAmount(raw, listed.qty / from)
}

function gramsText(g: number): string {
  if (g >= 1000) return `${formatQty(Math.round(g / 100) / 10)} kg`
  const step = g < 50 ? 5 : g < 500 ? 10 : 50
  return `${Math.max(step, Math.round(g / step) * step)} g`
}

/** A festmenu scales each course on its own: `servingsOf` gives those recipes' servings, the rest get `defaultServings`. */
export function buildList(lines: Line[], defaultServings: number, dayOf: Map<string, number>, people?: number, leads: LeadWords = NO_LEAD_WORDS, servingsOf?: Map<string, number>): Item[] {
  const byRecipe = new Map<string, Line[]>()
  for (const l of lines) {
    if (!l.raw?.trim() || JUNK.test(l.raw.trim()) || isMetaLine(l.raw)) continue
    byRecipe.set(l.recipe_id, [...(byRecipe.get(l.recipe_id) ?? []), l])
  }

  const order = [...dayOf.keys()]
  const items = new Map<string, Item>()
  const fruitNeeds = new Map<string, { whole: number; juice: number; zest: number; slice: number; vague: boolean; category: string; facts: ShopFacts; days: number[]; uses: Use[]; lines: string[] }>()
  const partNeeds = new Map<string, { parts: Map<string, number>; category: string; facts: ShopFacts | null; days: number[]; uses: Use[]; lines: string[] }>()
  const groupBuys = new Map<string, { rank: number; buys: string }>()
  const labels = new Map<string, string>()
  for (const [recipeId, recipeLines] of byRecipe) {
    const servings = servingsOf?.get(recipeId) ?? defaultServings
    const sorted = [...recipeLines].filter((l) => !l.extra && !l.staple).sort((a, b) => a.ingredient_index - b.ingredient_index)
    const variant = isVariantRecipe(sorted, leads)
    const picked = variant ? pickServingVariants(sorted, servings, leads) : sorted
    const keptIndex = new Set(picked.map((l) => l.ingredient_index))
    const kept = [...picked, ...recipeLines.filter((l) => (l.extra && keptIndex.has(l.ingredient_index)) || l.staple)]
    const factor = variant ? 1 : servings / recipeServings(sorted[0]?.recipe_servings ?? null)
    for (const l of kept) {
      const { amount, itemText } = lineAmount(l, servings, factor, variant, people, leads)
      const shop = l.shop ?? null
      const named = l.name ?? itemText.split(',')[0].trim().toLowerCase()
      // Danish tap water is drinkable, so water is never bought.
      if (!named || shop?.not_bought === 'tap_water') continue
      // Recipes list the kitchen tools they need alongside the food; tools are checked for in the kitchen, not bought per meal.
      if (l.name && shop?.not_bought === 'equipment') {
        if (!items.has(l.name)) items.set(l.name, { key: l.name, name: l.name, category: 'equipment', amounts: [], days: [], uses: [], lines: [], facts: shop })
        const tool = items.get(l.name)!
        addUse(tool, dayOf.get(recipeId), recipeId)
        tool.lines.push(l.raw)
        continue
      }
      if (l.list_name && !labels.has(named)) labels.set(named, l.list_name)
      const day = dayOf.get(recipeId)
      const part = shop?.citrus_part
      const fruitFacts = part ? (l.buy ?? shop)! : null
      const fruits = fruitFacts ? citrusFruits(fruitFacts, part!, amount) : undefined
      if (part && fruits !== undefined) {
        const fruit = listKeyOf(named, shop)
        const acc = fruitNeeds.get(fruit) ?? { whole: 0, juice: 0, zest: 0, slice: 0, vague: false, category: 'fruit', facts: fruitFacts!, days: [], uses: [], lines: [] }
        if (fruits === null) acc.vague = true
        else acc[part] += fruits
        if (part === 'whole') acc.category = l.category
        addUse(acc, day, recipeId)
        acc.lines.push(l.raw)
        fruitNeeds.set(fruit, acc)
        continue
      }
      const substitute = shop?.substitute_rank != null
      // Yolks and whites are bought as whole eggs, and one egg gives one of each, so the parts share the eggs.
      const whole = !substitute && !part && shop?.buy_as ? shop.buy_as : null
      if (whole && (isPieces(amount) || amount.qty === null)) {
        const acc = partNeeds.get(whole) ?? { parts: new Map<string, number>(), category: l.category, facts: l.buy ?? null, days: [], uses: [], lines: [] }
        if (amount.qty !== null) acc.parts.set(named, (acc.parts.get(named) ?? 0) + amount.qty)
        addUse(acc, day, recipeId)
        acc.lines.push(l.raw)
        partNeeds.set(whole, acc)
        continue
      }
      const name = substitute ? listKeyOf(named, shop) : named
      const facts = substitute && shop!.buy_as ? l.buy ?? null : shop
      if (substitute) {
        const best = groupBuys.get(name)
        if (!best || shop!.substitute_rank! > best.rank) groupBuys.set(name, { rank: shop!.substitute_rank!, buys: shop!.substitute_buys! })
      }
      const item = items.get(name) ?? { key: name, name, category: l.category, amounts: [], days: [], uses: [], lines: [], facts }
      if (amount.qty !== null) addAmount(item.amounts, amount, facts)
      else if (!item.amounts.some((a) => a.qty === null && a.unit === amount.unit)) item.amounts.push({ ...amount })
      addUse(item, day, recipeId)
      item.lines.push(l.raw)
      items.set(name, item)
    }
  }

  for (const [fruit, need] of fruitNeeds) {
    const item = items.get(fruit) ?? { key: fruit, name: fruit, category: need.category, amounts: [], days: [], uses: [], lines: [], facts: need.facts }
    item.name = need.facts.plural ?? fruit
    // Any fruit not sliced can give its peel, so zest comes from the whole and juiced fruit.
    const count = Math.ceil(need.slice + Math.max(need.whole + need.juice, need.zest) - 1e-9)
    if (count > 0) item.amounts.unshift({ qty: count, unit: 'stk' })
    else if (need.vague) item.amounts.unshift({ qty: null, unit: null })
    for (const u of need.uses) addUse(item, u.day, u.recipe)
    item.lines.push(...need.lines)
    items.set(fruit, item)
  }

  for (const [key, need] of partNeeds) {
    const item = items.get(key) ?? { key, name: key, category: need.category, amounts: [], days: [], uses: [], lines: [], facts: need.facts }
    const count = Math.max(0, ...need.parts.values())
    if (count > 0) addAmount(item.amounts, { qty: count, unit: null })
    else if (item.amounts.length === 0) item.amounts.push({ qty: null, unit: null })
    for (const u of need.uses) addUse(item, u.day, u.recipe)
    item.lines.push(...need.lines)
    items.set(key, item)
  }

  // Products close enough to buy as one: the list shows the one that covers every recipe in the group.
  for (const [key, { buys }] of groupBuys) {
    const item = items.get(key)
    if (item) item.name = buys
  }

  for (const item of items.values()) {
    item.name = labels.get(item.name) ?? item.name
    item.amounts = combineMeasures(item.amounts, item.facts)
    item.days.sort((a, b) => a - b)
    item.uses.sort((a, b) => a.day - b.day || order.indexOf(a.recipe) - order.indexOf(b.recipe))
    item.amounts = item.amounts.map((a) => (a.qty === null ? a : { ...a, qty: roundQty(a.qty, a.unit) }))
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'))
}

function describeTins(facts: Facts, amounts: Amount[]): string | null {
  if (!facts?.tin_unit || !facts.tin_amount) return null
  const tin: [string, number] = [facts.tin_unit, facts.tin_amount]
  const isTin = (a: Amount) => a.qty !== null && a.unit === 'dåse'
  const isLoose = (a: Amount) => a.qty !== null && a.unit !== null && MEASURES[a.unit]?.[0] === tin[0]
  if (!amounts.some(isTin) || !amounts.some(isLoose)) return null
  const total = amounts.reduce((t, a) => t + (isTin(a) ? a.qty! * tin[1] : isLoose(a) ? a.qty! * MEASURES[a.unit!][1] : 0), 0)
  const tins = Math.ceil(total / tin[1] - 0.05)
  const exact = Math.abs(total - tins * tin[1]) < 1e-6
  const loose = tin[0] === 'g' ? `${Math.round(total / 10) * 10} g` : `${formatQty(roundQty(total, 'dl'))} dl`
  const rest = formatAmounts(amounts.filter((a) => !isTin(a) && !isLoose(a)))
  return [`${formatAmounts([{ qty: tins, unit: 'dåse' }])}${exact ? '' : `, ca. ${loose}`}`, rest].filter(Boolean).join(' + ')
}

/** Amounts as the list shows them: tins for loose tinned food, fillets for fish counted in pieces. */
export function describeAmounts(amounts: Amount[], facts: Facts): string {
  const tins = describeTins(facts, amounts)
  if (tins) return tins
  const grams = facts?.fillet_g
  const perTin = facts?.fillets_per_tin
  const pieces = amounts.filter((a) => a.qty !== null && (a.unit === null || a.unit === 'stk'))
  if ((!grams && !perTin) || pieces.length === 0) return formatAmounts(amounts)
  const n = pieces.reduce((t, a) => t + a.qty!, 0)
  const count = `${formatQty(n)} ${n === 1 ? 'filet' : 'fileter'}`
  const hint = grams ? `ca. ${roundQty(n * grams, 'g')} g` : `ca. ${formatAmounts([{ qty: Math.max(1, Math.ceil(n / perTin!)), unit: 'dåse' }])}`
  const rest = formatAmounts(amounts.filter((a) => !pieces.includes(a)))
  return [`${count}, ${hint}`, rest].filter(Boolean).join(' + ')
}

const UNIT_PLURAL: Record<string, string> = {
  dåse: 'dåser', pakke: 'pakker', pose: 'poser', flaske: 'flasker', bakke: 'bakker', tube: 'tuber', potte: 'potter',
  skive: 'skiver', stilk: 'stilke', strimmel: 'strimler', håndfuld: 'håndfulde', bundt: 'bundter', knivspids: 'knivspidser', rulle: 'ruller', kasse: 'kasser',
}

/** A unit as it reads after its amount: "1 skive", "4 skiver". */
export const unitFor = (qty: number, unit: string) => (qty > 1 ? UNIT_PLURAL[unit] ?? unit : unit)

export function formatAmounts(amounts: Amount[]): string {
  return amounts
    .filter((a) => a.qty !== null)
    .map((a) => `${formatQty(a.qty!)}${a.unit ? ` ${unitFor(a.qty!, a.unit)}` : ''}`)
    .join(' + ')
}
