/**
 * Each ingredient line of a recipe resolved to grams for the calorie estimate: a port of resolve_lines, parse and
 * printed_grams from oar_configs scripts/meal-plans/kcal (model.py, lines.py), whose docstring numbers the rules.
 * src/kcalLines.golden.json holds the cases both copies must give the same row for.
 */

import { NO_LEAD_WORDS, splitLead, type LeadWords } from './leadWords.ts'

const WORD = '[\\p{L}\\p{N}_]'
const SPACE = '[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]'
const BOUNDARY = `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`

/** A regex written as in model.py, with Python's Unicode \b, \s and \w. */
function py(source: string, flags = ''): RegExp {
  let out = ''
  let inClass = false
  for (let n = 0; n < source.length; n++) {
    const c = source[n]
    if (c === '\\') {
      const e = source[++n]
      const sub = e === 'b' ? BOUNDARY : e === 's' ? SPACE : e === 'w' ? WORD : null
      if (sub && inClass) throw new Error(`\\${e} inside a class: ${source}`)
      out += sub ?? `\\${e}`
      continue
    }
    if (c === '[') inClass = true
    if (c === ']') inClass = false
    out += c
  }
  return new RegExp(out, `${flags}u`)
}

const SPACES = py('\\s+', 'g')
const BOM = /\ufeff/g
const EDGE_SPACES = new RegExp(`^${SPACE}+|${SPACE}+$`, 'gu')
const strip = (s: string) => s.replace(EDGE_SPACES, '')

const FR = new Map([['½', 0.5], ['¼', 0.25], ['¾', 0.75], ['⅓', 1 / 3], ['⅔', 2 / 3]])
const SPOON = py('^(?:strøgen|strøget|strøgne|toppet|toppede|topfyldt|topfyldte|knap|knappe|godt|gode|rundet)\\s+', 'i')
const AMOUNT = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?)(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔]'
const NUM = py(`^(${AMOUNT})(?:\\s*[-–]\\s*(${AMOUNT}))?\\s*(.*)$`)
const UNIT_WORD = py('^([a-zæøå]+)\\s*\\.?(?:\\s*,\\s*|\\s+)(.*)$', 'i')
const LEADING_WORD = py('^([a-zæøå]+)\\s+(.*)$', 'i')
const NUM_FRACTION = py('^(\\d+)\\s*([½¼¾⅓⅔])$')
const NUM_MIXED = py('^(\\d+)\\s+(\\d+)/(\\d+)$')
const NUM_RATIO = py('^(\\d+)/(\\d+)$')
export const DL = new Map([['ml', 0.01], ['cl', 0.1], ['dl', 1], ['l', 10], ['spsk', 0.15], ['tsk', 0.05]])

function num(s: string): number | null {
  const t = strip(s)
  if (FR.has(t)) return FR.get(t)!
  let m = NUM_FRACTION.exec(t)
  if (m) return parseInt(m[1], 10) + FR.get(m[2])!
  m = NUM_MIXED.exec(t)
  if (m) return parseInt(m[1], 10) + parseInt(m[2], 10) / parseInt(m[3], 10)
  m = NUM_RATIO.exec(t)
  if (m) return parseInt(m[1], 10) / parseInt(m[2], 10)
  const n = Number(t.replace(',', '.'))
  return t === '' || Number.isNaN(n) ? null : n
}

export type NeedsWeight = 'always' | 'after_modifier'
export type UnitWordRow = { word: string; unit: string; kind: string; needs_weight?: NeedsWeight | null }
export type ModifierWordRow = { word: string; kind?: string | null; size?: string | null }

/** The unit words of a line, with their kind (count, measure, container, form, length) and where a word is a unit only
 * when the ingredient has a weight for it (needs_weight), and the modifier words, with the size a size word names. */
export class Vocab {
  readonly units = new Map<string, [string, string, NeedsWeight | null]>()
  readonly mods = new Map<string, string | null>()
  readonly kinds = new Map<string, string>()

  constructor(unitWords: readonly UnitWordRow[] = [], modifierWords: readonly ModifierWordRow[] = []) {
    for (const w of unitWords) this.units.set(w.word, [w.unit, w.kind, w.needs_weight || null])
    for (const w of modifierWords) this.mods.set(w.word, w.size || null)
    for (const [u, k] of this.units.values()) this.kinds.set(u, k)
  }

  unit(word: string | undefined): [string, string, NeedsWeight | null] | undefined {
    return this.units.get((word ?? '').toLowerCase())
  }

  skipMods(text: string): string {
    for (;;) {
      const m = LEADING_WORD.exec(text)
      if (!m || !this.mods.has(m[1].toLowerCase())) return text
      text = m[2]
    }
  }
}

export const NO_VOCAB = new Vocab()

/** plain: the unit and rest as the line reads when its unit word is not taken as a unit, for a word that is a unit only where the ingredient has a weight for it (needs_weight). */
export type Parsed = {
  quantity: number | null; unit: string | null; rest: string; range: boolean; lead: string[]; plain: [string | null, string] | null
}

/** Amount, unit and the rest of a line, read past a leading bullet, dash or lead word; a range (also with an en dash and a fraction in either bound) gives its midpoint, "1 1/2" reads as 1.5, and a unit word (unit_words) is read right after the amount or after "stk." and modifier words. */
export function parse(raw: string | null | undefined, leads: LeadWords = NO_LEAD_WORDS, vocab: Vocab = NO_VOCAB): Parsed {
  const [lead, text] = splitLead(strip((raw ?? '').replace(BOM, ' ').replace(SPACES, ' ')), leads)
  const m = NUM.exec(text)
  if (!m) return { quantity: null, unit: null, rest: text, range: false, lead, plain: null }
  const lo = num(m[1])
  const hi = m[2] ? num(m[2]) : null
  const q = lo && hi ? (lo + hi) / 2 : lo
  let rest = m[3].replace(SPOON, '')
  let plain: [string | null, string] | null = null
  const w = UNIT_WORD.exec(rest)
  const u = w ? vocab.unit(w[1]) : undefined
  let unit = u ? u[0] : null
  if (u) {
    if (u[2] === 'always') plain = [null, rest]
    rest = w![2]
  }
  if (unit === null || unit === 'stk') {
    const after = vocab.skipMods(rest)
    const w2 = unit || after !== rest ? UNIT_WORD.exec(after) : null
    const u2 = w2 ? vocab.unit(w2[1]) : undefined
    if (u2 && u2[1] !== 'count') {
      plain = u2[2] ? [unit, rest] : null
      ;[unit, rest] = [u2[0], w2![2]]
    }
  }
  return { quantity: q || null, unit, rest: strip(rest), range: hi !== null, lead, plain }
}

const WEIGHT = '(\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])'
const PER_PIECE = py(`(?:\\b(?:à|á|a|af|hver\\s+på|på)\\s+(?:ca\\.?\\s*|cirka\\s*)?|\\bx\\s*)${WEIGHT}(?:\\s*[-–]\\s*${WEIGHT})?\\s*(g|gram|kg)\\b`, 'i')
const PAREN = py(`\\((?:ca\\.?\\s*|cirka\\s*|i alt\\s*)?${WEIGHT}(?:\\s*-\\s*${WEIGHT})?\\s*(g|gram|kg)\\b([^)]*)\\)`, 'i')
const EACH_WORD = py('\\bhver\\b|\\bstk\\b|\\bpr\\.?\\s*stk', 'i')
const TOTAL = py(`\\bi alt\\s+(?:ca\\.?\\s*|cirka\\s*)?${WEIGHT}(?:\\s*[-–]\\s*${WEIGHT})?\\s*(g|gram|kg)\\b`, 'i')
const COMMA = py(`,\\s+(?:ca\\.?\\s*|cirka\\s*)?${WEIGHT}(?:\\s*[-–]\\s*${WEIGHT})?\\s*(g|gram|kg)\\b([^,(]*)`, 'i')
const CIRCA = py(`(?<!\\w)(?:ca\\.?|cirka)\\s*${WEIGHT}(?:\\s*[-–]\\s*${WEIGHT})?\\s*(g|gram|kg)\\b([^,(]*)`, 'i')
const DIGIT = /\d|[½¼¾⅓⅔]/
const ALTERNATIVE = py('\\beller\\s*$', 'i')

/** A weight after "ca." or "cirka" inside the line ("1 stk. stor ca 1,5 kg hel kylling"); not when it is the line's own amount ("ca. 500 g kartofler") or an alternative ("eller ca. 150 g brød"). */
function circa(raw: string): RegExpExecArray | null {
  const p = CIRCA.exec(raw)
  return p && DIGIT.test(raw.slice(0, p.index)) && !ALTERNATIVE.test(raw.slice(0, p.index)) ? p : null
}

const grams = (n: string, unit: string) => {
  const g = num(n)!
  return unit.toLowerCase() === 'kg' ? g * 1000 : g
}

type Grams = [number, string]

/** Grams the line prints: "4 bøffer (à 200 g)" and "(ca. 125 g hver)" per piece, "1 pakke parmaskinke (70 g)", "(i alt ca. 200 g)", "1 fersk lakseside, ca. 1 kg" and "1 stk. stor ca 1,5 kg hel kylling" in total. */
export function printedGrams(raw: string, q: number | null): Grams | null {
  let p = TOTAL.exec(raw)
  if (p) return [!p[2] ? grams(p[1], p[3]) : (grams(p[1], p[3]) + grams(p[2], p[3])) / 2, 'printed_total']
  p = PER_PIECE.exec(raw)
  if (p) {
    const g = !p[2] ? grams(p[1], p[3]) : (grams(p[1], p[3]) + grams(p[2], p[3])) / 2
    return [(q || 1) * g, 'printed_each']
  }
  p = PAREN.exec(raw) ?? COMMA.exec(raw) ?? circa(raw)
  if (p) {
    const g = !p[2] ? grams(p[1], p[3]) : (grams(p[1], p[3]) + grams(p[2], p[3])) / 2
    if (EACH_WORD.test(p[4] || '')) return [(q || 1) * g, 'printed_each']
    return [g, 'printed_total']
  }
  return null
}

const IGNORABLE_TEXT = py('^(salt|peber|salt og peber|vand|isterninger|is|friskkværnet peber|groft salt|flagesalt|havsalt)\\b', 'i')
const WITH_WASTE = py('\\bhel\\b|\\bhele\\b|med ben|med skal|i skal', 'i')
const FAT_PCT = py('(\\d+(?:[.,]\\d+)?)(?:\\s*-\\s*\\d+(?:[.,]\\d+)?)?\\s*%')
const LOW_ENERGY_CATS = new Set(['vegetable', 'fruit', 'spice'])
const SERVED_BREAD = new Set(['brød', 'groft brød', 'naan', 'flute', 'fladbrød', 'surdejsbrød', 'rugbrød', 'pita', 'pitabrød', 'baguette',
  'hvidt brød', 'landbrød', 'ciabattabrød', 'franskbrød'])
const SERVED_STARCH = new Set(['ris', 'kartoffel', 'nye kartofler', 'basmatiris', 'jasminris', 'pasta', 'nudler', 'couscous', 'bulgur'])
const SERVING_WORDS = py('servering|server|\\btil\\b|\\bevt|kogte|kogt\\b|\\beller\\b|\\bsom tilbehør', 'i')
const CATEGORY_G_PER_DL = new Map(Object.entries({ grain: 75, legume: 80, spice: 45, cheese: 40, preserved: 105, dairy: 100, other: 100, nut: 60 }))
const LIQUID_G_PER_DL = 100
const OIL_G_PER_DL = 92
const OIL_SPSK_G = 13.8
const BUTTER_SPSK_G = 15
const SPOON_PER_TSK = 1 / 3
const STEP_FAT = py('(\\d+(?:[.,]\\d+)?|½|¼|¾|\\d/\\d)\\s*(spsk|tsk|ss|ts)\\.?\\s+((?:[a-zæøå/-]+\\s+){0,3}?)(?:pr\\.?|per)\\s*(?:person|pers\\b|kuvert)', 'gi')
const FRACTIONS = new Map([['½', 0.5], ['¼', 0.25], ['¾', 0.75]])
const DEFAULT_SERVINGS = 4
const FRYING_FATS = new Set(['oil', 'fat'])
const DEEP_FRY_MIN_G = 450
const DEEP_FRY_EATEN = 0.1
const IMPLIED_G_MIN = 50
const COUNTED_WORDS = 2
const COUNTED_END = /[,(\d]/

type Num = number | string
export type FactRows = {
  ingredients: {
    name: string; category: string | null; seasoning?: boolean; liquid?: boolean; fat_kind?: FatKind | null; energy_dense?: boolean
    loaf?: boolean
  }[]
  shop: { name: string; buy_as: string | null; unit_g: Record<string, Num> | null; fillet_g: Num | null; tin_amount: Num | null; tin_unit: string | null }[]
  unit_grams: { ingredient: string; unit: string; grams: Num }[]
  defaults?: { ingredient: string; grams: Num; per_serving: boolean }[]
  nutrition: { ingredient: string; g_per_dl?: Num | null; negligible?: boolean | null; low_energy?: boolean | null }[]
  variants: { ingredient: string }[]
  lead_words?: { word: string; optional?: boolean }[]
  frying_words?: { stem: string }[]
  count_words?: { ingredient: string; word: string; unit: string; scope?: 'noun' | 'shape' | 'state' }[]
  unit_words?: UnitWordRow[]
  modifier_words?: ModifierWordRow[]
  part_words?: PartWordRow[]
  step_fat_words?: { word: string; fat_kind: FatKind }[]
}
type FatKind = 'oil' | 'butter' | 'fat'
type FlagKey = 'seasoning' | 'liquid' | 'energy_dense' | 'loaf'
export type PartWordRow = { ingredient: string; word: string; part: string; rank: number; match: 'contains' | 'suffix' | 'whole'; requires?: string | null }

export function servings(s: string | null | undefined): number {
  const m = /\d+/.exec(s ?? '')
  return m && parseInt(m[0], 10) > 0 ? Number(m[0]) : DEFAULT_SERVINGS
}

const PIECE_YIELDS = new Set(['stk', 'whole', 'glas'])
const AMOUNT_KINDS = ['per_serving', 'total'] as const
type AmountKind = (typeof AMOUNT_KINDS)[number]
const BRACKETS = /\(([^)]*)\)/g
export const PER_SERVING = 'per_serving:'
const LEFTOVER = 'kept_leftover'
const KEPT_KINDS = new Set(['container', 'measure', 'length'])

export type RecipeLines = {
  servings?: string | null; yield_unit?: string | null; servings_fixed?: boolean | null; meal_type?: string | null
  steps?: unknown[] | null; lines?: Line[] | null
}

const NOT_LETTERS = /[^\p{L}]+/gu

/** The words of a text, lower case: runs of letters. */
export function words(text: string | null | undefined): string[] {
  return (text ?? '').toLowerCase().replace(NOT_LETTERS, ' ').split(' ').filter(Boolean)
}

/** The shopping list's reading of a count word in what a line counts (the line after its amount and unit): the first
 * count word among its first words before a comma, bracket or number, or a count word right after it, which names what
 * is counted ("12 hele hvidløgsfed"). The kcal rules read the counted noun instead (Facts.countedUnit). */
export function countWordUnit(rest: string, named: (word: string) => string | undefined): string | null {
  const ws = words(rest.split(COUNTED_END, 1)[0])
  const at = ws.slice(0, COUNTED_WORDS).findIndex((w) => named(w) !== undefined)
  if (at < 0) return null
  return named(ws[at + 1]) ?? named(ws[at])!
}

/** The people a recipe feeds: its servings, unless they count pieces or jars (18 blinis are not 18 people); a glass of a drink is a serving. */
export function persons(r: RecipeLines): number {
  const n = servings(r.servings)
  if (r.yield_unit === 'glas' && r.meal_type === 'drink') return n
  return PIECE_YIELDS.has(r.yield_unit ?? '') && !r.servings_fixed ? Math.min(n, DEFAULT_SERVINGS) : n
}

/** Reference data: ingredients, unit weights, shop facts, nutrition, fat variants, the lead words of a line and the stems of the words that say a fat is deep-fried. */
export class Facts {
  private ing: Map<string, FactRows['ingredients'][number]>
  private shop: Map<string, FactRows['shop'][number]>
  private ug = new Map<string, Map<string, number>>()
  readonly none = new Map<string, [number, boolean]>()
  private nut: Map<string, FactRows['nutrition'][number]>
  readonly variants = new Set<string>()
  readonly leads: LeadWords
  readonly optional: LeadWords
  readonly frying: string[]
  readonly stepFat: Map<string, FatKind>
  private countWords = new Map<string, Map<string, string>>()
  private lineWords = new Map<string, Map<string, [string, string]>>()
  readonly vocab: Vocab
  private amountWords: Record<AmountKind, string[][]>
  readonly parts = new Map<string, PartWordRow[]>()

  constructor(rows: FactRows) {
    const amount = (w: ModifierWordRow) => (AMOUNT_KINDS as readonly (string | null | undefined)[]).includes(w.kind)
    this.vocab = new Vocab(rows.unit_words ?? [], (rows.modifier_words ?? []).filter((w) => !amount(w)))
    this.amountWords = { per_serving: [], total: [] }
    for (const w of (rows.modifier_words ?? []).filter(amount)) this.amountWords[w.kind as AmountKind].push(w.word.split(' '))
    this.ing = new Map(rows.ingredients.map((i) => [i.name, i]))
    this.shop = new Map(rows.shop.map((s) => [s.name, s]))
    for (const r of rows.unit_grams) {
      if (!this.ug.has(r.ingredient)) this.ug.set(r.ingredient, new Map())
      this.ug.get(r.ingredient)!.set(r.unit, Number(r.grams))
    }
    for (const r of rows.defaults ?? []) this.none.set(r.ingredient, [Number(r.grams), r.per_serving])
    this.nut = new Map(rows.nutrition.map((n) => [n.ingredient, n]))
    for (const v of rows.variants) this.variants.add(v.ingredient)
    this.leads = new Set((rows.lead_words ?? []).map((w) => w.word))
    this.optional = new Set((rows.lead_words ?? []).filter((w) => w.optional).map((w) => w.word))
    this.frying = (rows.frying_words ?? []).map((w) => w.stem)
    this.stepFat = new Map((rows.step_fat_words ?? []).map((w) => [w.word, w.fat_kind]))
    const byRank = [...(rows.part_words ?? [])].sort((a, b) => a.rank - b.rank || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0))
    for (const w of byRank) {
      if (!this.parts.has(w.ingredient)) this.parts.set(w.ingredient, [])
      this.parts.get(w.ingredient)!.push(w)
    }
    for (const w of rows.count_words ?? []) {
      if ((w.scope ?? 'noun') === 'noun') {
        if (!this.countWords.has(w.ingredient)) this.countWords.set(w.ingredient, new Map())
        this.countWords.get(w.ingredient)!.set(w.word, w.unit)
      } else {
        if (!this.lineWords.has(w.ingredient)) this.lineWords.set(w.ingredient, new Map())
        this.lineWords.get(w.ingredient)!.set(w.word, [w.unit, w.scope!])
      }
    }
  }

  /** Whether the words of a text hold one of the stored phrases of an amount kind (per_serving, total). */
  says(kind: AmountKind, text: string): boolean {
    const ws = words(text)
    return this.amountWords[kind].some((p) => ws.some((_, i) => p.every((w, j) => ws[i + j] === w)))
  }

  /** Rule 15: whether a line's amount is for each person. */
  perServing(raw: string, q: number | null, rest: string): boolean {
    if (!this.amountWords.per_serving.length || this.says('total', raw)) return false
    if (q === null) return [...raw.matchAll(BRACKETS)].some((b) => DIGIT.test(b[1]) && this.says('per_serving', b[1]))
    const clause = (rest ?? '').replace(BRACKETS, ' ').split(',', 1)[0]
    return !DIGIT.test(clause) && this.says('per_serving', clause)
  }

  /** The modifier words before what a line counts, the counted noun and the word after it, up to a comma, bracket or number. */
  head(rest: string): [string[], string | undefined, string | undefined] {
    const ws = words(rest.split(COUNTED_END, 1)[0])
    let k = 0
    while (k < ws.length && this.vocab.mods.has(ws[k])) k++
    return [ws.slice(0, k), ws[k], ws[k + 1]]
  }

  /** The unit the counted noun names through the ingredient's count words: the whole item (stk) or a form. A whole item followed by a form word counts the form ("savojkål blade"), and a modifier that is a count word refines a whole item ("små tomater"). Null when the noun is not a count word of the ingredient. */
  countedUnit(name: string, rest: string): string | null {
    const named = this.countWords.get(name) ?? new Map<string, string>()
    const [mods, noun, after] = this.head(rest)
    let u = noun === undefined ? undefined : named.get(noun)
    if ((u === undefined || u === 'stk') && after !== undefined && named.has(after)) u = named.get(after)
    if (u === undefined || u === 'stk') u = mods.map((m) => named.get(m)).find((x) => x !== undefined) ?? u
    return u ?? null
  }

  /** The form a word anywhere in the line names for an ingredient sold in more than one form (butterdej: "plade" or "fra frost" is a frozen plate, "fersk" or "rulle" a fresh rolled sheet). A word naming the product's state beats one naming its shape. */
  lineForm(name: string, text: string): string | null {
    const named = this.lineWords.get(name)
    if (!named) return null
    const found = words(text).filter((w) => named.has(w)).map((w) => named.get(w)!)
    return found.find(([, scope]) => scope === 'state')?.[0] ?? found[0]?.[0] ?? null
  }

  /** lille or stor when a size word comes before what a line counts and the ingredient's name has none. */
  size(name: string, rest: string): string | null {
    if (words(name).some((w) => this.vocab.mods.get(w))) return null
    return this.head(rest)[0].map((m) => this.vocab.mods.get(m)).find((x) => x) ?? null
  }

  /** Whether a unit has a weight for the ingredient: its own, the line's own, a volume or g. */
  weighs(name: string, unit: string | null, own: Record<string, Num> | null | undefined): boolean {
    if (unit === null || unit === 'stk' || unit === 'g' || unit === 'kg' || DL.has(unit)) return true
    return Object.hasOwn(own ?? {}, unit) || this.unitG(name).has(unit)
  }

  fries(text: string | null | undefined): boolean {
    return words(text).some((w) => this.frying.some((stem) => w.startsWith(stem)))
  }

  category(name: string): string | null {
    return this.ing.get(name)?.category ?? null
  }

  unitG(name: string): Map<string, number> {
    const out = new Map<string, number>()
    const put = (k: string, v: number) => { if (!out.has(k)) out.set(k, v) }
    for (const n of [name, this.shop.get(name)?.buy_as]) {
      if (!n) continue
      const s = this.shop.get(n)
      for (const [k, v] of Object.entries(s?.unit_g ?? {})) put(k, Number(v))
      for (const [k, v] of this.ug.get(n) ?? []) put(k, v)
      if (s?.fillet_g) put('stk', Number(s.fillet_g))
      if (s?.tin_amount && s.tin_unit === 'g') put('dåse', Number(s.tin_amount))
      if (s?.tin_amount && s.tin_unit === 'dl' && out.has('dl')) put('dåse', Number(s.tin_amount) * out.get('dl')!)
    }
    return out
  }

  gPerDl(name: string): number | null {
    const ug = this.unitG(name)
    if (ug.get('dl')) return ug.get('dl')!
    const n = this.nut.get(name)
    if (n?.g_per_dl) return Number(n.g_per_dl)
    if (this.fatKind(name) === 'oil') return OIL_G_PER_DL
    const cat = this.category(name)
    if (this.flag(name, 'liquid') || cat === 'dairy') return LIQUID_G_PER_DL
    return CATEGORY_G_PER_DL.get(cat ?? '') ?? null
  }

  lowEnergy(name: string): boolean {
    const n = this.nut.get(name)
    if (n && n.low_energy != null) return Boolean(n.low_energy)
    return lowEnergyRule(this.category(name), this.seasoning(name), this.flag(name, 'energy_dense'))
  }

  spice(name: string): boolean {
    return this.category(name) === 'spice' || this.seasoning(name)
  }

  seasoning(name: string): boolean {
    return this.flag(name, 'seasoning')
  }

  flag(name: string, key: FlagKey): boolean {
    return Boolean(this.ing.get(name)?.[key])
  }

  fatKind(name: string | null | undefined): FatKind | null {
    return this.ing.get(name ?? '')?.fat_kind ?? null
  }

  /** Rule 8: the part of a whole ingredient (the bird) a line names, or the ingredient itself. */
  part(name: string, raw: string, q: number | null, unit: string | null, rest: string): string {
    const rows = this.parts.get(name) ?? []
    const [mods, noun] = this.head(rest)
    if (noun === name && ((q !== null && (unit === null || unit === 'stk')) || rows.some((w) => w.match === 'whole' && mods.includes(w.word)))) return name
    const ws = words(raw)
    for (const w of rows) {
      if (w.match === 'whole') continue
      const hit = ws.some((x) => (w.match === 'suffix' ? x.endsWith(w.word) : x.includes(w.word)))
      if (hit && (!w.requires || ws.includes(w.requires))) return w.part
    }
    return name
  }

  negligible(name: string): boolean {
    return Boolean(this.nut.get(name)?.negligible)
  }
}

export function lowEnergyRule(category: string | null, seasoning = false, energyDense = false): boolean {
  return (LOW_ENERGY_CATS.has(category ?? '') || seasoning) && !energyDense
}

/** own: the unit weights of the line's text (alias_unit_grams); 'none' is the amount of a line without one. */
function lineGrams(f: Facts, q: number | null, unit: string | null, name: string, raw: string, srv: number, people: number, own: Record<string, Num> | null | undefined, size: string | null): [number | null, string] {
  if (unit !== 'g' && unit !== 'kg') {
    const p = printedGrams(raw, q)
    if (p) return p
  }
  if (q === null && own?.none != null) return [Number(own.none), 'line_default']
  if (q === null) {
    const fat = f.fatKind(name)
    if (fat) {
      const per = f.none.get(name)
      if (per && per[1]) return [per[0] * people, 'fat_per_serving']
      return [(fat === 'butter' ? BUTTER_SPSK_G : OIL_SPSK_G) * people, 'fat_per_serving']
    }
    const none = f.none.get(name)
    if (none) return none[1] ? [none[0] * srv, 'none_per_serving'] : [none[0], 'none_per_line']
    return [null, 'no_amount']
  }
  if ((unit === null || unit === 'kg') && q >= IMPLIED_G_MIN) return [q, 'implied_g']
  if (unit === 'g') return [q, 'g']
  if (unit === 'kg') return [q * 1000, 'g']
  if (unit && DL.has(unit)) {
    const d = f.gPerDl(name)
    return d ? [q * DL.get(unit)! * d, 'volume'] : [null, 'no_density']
  }
  const u = unit || 'stk'
  const ug = f.unitG(name)
  for (const [k, v] of Object.entries(own ?? {})) if (k !== 'none') ug.set(k, Number(v))
  if (u === 'stk' && ug.get('skive') && f.flag(name, 'loaf') && (q >= 2 || !(ug.get('stk') || ug.get('antal')))) return [q * ug.get('skive')!, 'slice']
  let g = ug.get(u) || (u === 'stk' ? ug.get('antal') : undefined)
  if (g == null) return [null, `no_piece_weight:${u}`]
  if (u === 'stk' && size && ug.get(size) && !(own?.[u] != null || (own?.antal != null && !ug.get(u)))) g = ug.get(size)!
  return [q * g, 'piece']
}

function fatPct(f: Facts, name: string, raw: string): number | null {
  if (!f.variants.has(name)) return null
  const m = FAT_PCT.exec(raw)
  return m ? Number(m[1].replace(',', '.')) : null
}

/** Python's round(x, 1): half to even on the exact binary value, which only ties at odd multiples of 0.25. */
export function round1(x: number): number {
  const quarters = x * 4
  if (Number.isInteger(quarters) && Math.abs(quarters) % 2 === 1) {
    const lo = Math.floor(x * 10)
    return (lo % 2 === 0 ? lo : lo + 1) / 10
  }
  return Number(x.toFixed(1))
}

/** role and share: rule 14, the eaten share of a line the review gave a role (recipe_line_role). A kept leftover has a
 * portion instead: its line keeps its whole grams, and recompute_recipe_kcal eats the batch at
 * min(1, servings x portion / the batch's grams). */
export type Line = {
  i: number; raw: string | null; ing: string | null; noise?: string | null; nq?: Num | null; nu?: string | null
  role?: string | null; share?: Num | null; portion?: Num | null; au?: Record<string, Num> | null
}
export type LineStatus = 'noise' | 'skip' | 'grams' | 'unresolved'
export type LineRow = {
  i: number; raw: string; ing: string | null; grams: number | null; status: LineStatus; rule: string | null
  fat_pct: number | null; whole: boolean; low_energy: boolean; evidence?: string
}

/** One row per stored ingredient line: what recipe_line_grams holds. */
export function resolveLines(f: Facts, r: RecipeLines): LineRow[] {
  const srv = servings(r.servings)
  const people = persons(r)
  const stepsFry = f.fries((r.steps ?? []).filter((s): s is string => typeof s === 'string').join(' '))
  const out: LineRow[] = []
  for (const l of r.lines ?? []) {
    const raw = l.raw ?? ''
    let name = l.ing
    const row: LineRow = { i: l.i, raw, ing: name, grams: null, status: 'unresolved', rule: null, fat_pct: null, whole: false, low_energy: false }
    out.push(row)
    if (l.noise) {
      row.status = 'noise'
      continue
    }
    if (l.role != null && l.share != null && Number(l.share) === 0) {
      Object.assign(row, { status: 'skip', rule: `role:${l.role}` })
      continue
    }
    if (!name) {
      if (IGNORABLE_TEXT.test(strip(raw)) || !strip(raw)) Object.assign(row, { status: 'skip', rule: 'ignorable' })
      else row.rule = 'no_ingredient'
      continue
    }
    let { quantity: q, unit, rest, lead, plain } = parse(raw, f.leads, f.vocab)
    if (f.parts.has(name)) {
      name = f.part(name, raw, q, unit, rest)
      row.ing = name
    }
    const negligible = f.negligible(name)
    const optional = lead.some((w) => f.optional.has(w))
    if (plain && !f.weighs(name, unit, l.au)) [unit, rest] = plain
    const counted = unit === null || unit === 'stk' ? rest : `${unit} ${rest}`
    if (l.nq != null) {
      q = Number(l.nq)
      unit = l.nu || (KEPT_KINDS.has(f.vocab.kinds.get(unit ?? '') ?? '') ? unit : null)
    }
    let size: string | null = null
    const form = q !== null && (unit === null || unit === 'stk' || f.vocab.kinds.get(unit) === 'form') ? f.lineForm(name, raw) : null
    if (form) unit = form
    else if (q !== null && (unit === 'stk' || (unit === null && q < IMPLIED_G_MIN))) {
      unit = f.countedUnit(name, counted) ?? unit
      size = f.size(name, counted)
    }
    const served = SERVED_BREAD.has(name) || (SERVED_STARCH.has(name) && SERVING_WORDS.test(raw))
    if ((q === null || optional) && served && !printedGrams(raw, null)) {
      Object.assign(row, { status: 'skip', rule: 'served_with' })
      continue
    }
    let [g, rule] = lineGrams(f, q, unit, name, raw, srv, people, l.au, size)
    if (g !== null && rule !== 'fat_per_serving' && rule !== 'none_per_serving' && f.perServing(raw, q, rest)) [g, rule] = [g * people, PER_SERVING + rule]
    if (negligible) {
      if (g !== null && l.role != null && l.share != null) g *= Number(l.share)
      Object.assign(row, { status: 'skip', rule: 'negligible', grams: g !== null && round1(g) > 0 ? round1(g) : null })
      continue
    }
    const spice = f.spice(name)
    if ((g === null && spice) || (g !== null && spice && g < 5)) {
      Object.assign(row, { status: 'skip', rule: 'spice' })
      continue
    }
    Object.assign(row, { fat_pct: fatPct(f, name, raw), whole: WITH_WASTE.test(raw), low_energy: f.lowEnergy(name) })
    if (g === null) {
      row.rule = rule
      continue
    }
    if (l.role === LEFTOVER && l.portion != null) {
      Object.assign(row, { status: 'grams', grams: round1(g), rule: `role:${LEFTOVER}` })
      continue
    }
    if (l.role != null && Number(l.share) === 0) {
      Object.assign(row, { status: 'skip', rule: `role:${l.role}` })
      continue
    }
    if (l.role != null) [g, rule] = [g * Number(l.share), `role:${l.role}`]
    else if (FRYING_FATS.has(f.fatKind(name) ?? '') && (f.fries(raw) || (g >= DEEP_FRY_MIN_G && stepsFry))) [g, rule] = [g * DEEP_FRY_EATEN, 'deep_fry']
    Object.assign(row, { status: 'grams', grams: round1(g), rule })
  }
  stepsFatPerPerson(f, r, out, people)
  return out
}

function spoons(q: string): number {
  if (FRACTIONS.has(q)) return FRACTIONS.get(q)!
  if (q.includes('/')) {
    const [a, b] = q.split('/')
    return Number(a) / Number(b)
  }
  return Number(q.replace(',', '.'))
}

/** Rule 6: a fat line without an amount takes the fat per person its recipe's steps state ("1/2 spsk. olie pr. person",
 * the fat kind named by kcal_step_fat_words), shared among the bare fat lines of that kind, unless a line of that kind has its own amount. */
function stepsFatPerPerson(f: Facts, r: RecipeLines, out: LineRow[], people: number): void {
  const bare = out.filter((x) => x.rule === 'fat_per_serving')
  if (!bare.length || !f.stepFat.size) return
  const amounted = new Set(out.filter((x) => x.status === 'grams' && x.rule !== 'fat_per_serving').map((x) => f.fatKind(x.ing)))
  const text = (r.steps ?? []).filter((s): s is string => typeof s === 'string').join(' ')
  const shares = new Map<LineRow, [number, string][]>(bare.map((x) => [x, []]))
  for (const m of text.matchAll(STEP_FAT)) {
    const kinds = new Set(words(m[3]).filter((w) => f.stepFat.has(w)).map((w) => f.stepFat.get(w)!))
    if (kinds.size !== 1 || [...kinds].some((k) => amounted.has(k))) continue
    const named = bare.filter((x) => kinds.has(f.fatKind(x.ing) as FatKind))
    const tsk = ['tsk', 'ts'].includes(m[2].toLowerCase()) ? SPOON_PER_TSK : 1
    for (const x of named) shares.get(x)!.push([(spoons(m[1]) * tsk) / named.length, m[0]])
  }
  for (const x of bare) {
    const s = shares.get(x)!
    if (!s.length) continue
    const spoon = f.fatKind(x.ing) === 'butter' ? BUTTER_SPSK_G : OIL_SPSK_G
    Object.assign(x, { grams: round1(s.reduce((t, [v]) => t + v, 0) * spoon * people), rule: 'fat_steps_per_person', evidence: s.map(([, e]) => e).join('; ') })
  }
}
