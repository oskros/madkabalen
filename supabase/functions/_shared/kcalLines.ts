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
const UNIT_WORDS = new Map(Object.entries({
  g: 'g', gr: 'g', gram: 'g', kg: 'kg', ml: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  stk: 'stk', stykker: 'stk', spsk: 'spsk', tsk: 'tsk', fed: 'fed', bundt: 'bundt', bdt: 'bundt',
  dåse: 'dåse', dåser: 'dåse', ds: 'dåse', pakke: 'pakke', pakker: 'pakke', pk: 'pakke',
  håndfuld: 'håndfuld', håndfulde: 'håndfuld', skive: 'skive', skiver: 'skive', stilk: 'stilk',
  stilke: 'stilk', stængel: 'stilk', stængler: 'stilk', knivspids: 'knivspids', knivspidser: 'knivspids',
  knsp: 'knivspids', nip: 'nip', potte: 'potte', potter: 'potte', bakke: 'bakke', bakker: 'bakke',
  pose: 'pose', poser: 'pose', glas: 'glas', flaske: 'flaske', flasker: 'flaske', fl: 'flaske',
  tube: 'tube', tuber: 'tube', ark: 'ark', plade: 'ark', plader: 'ark', bæger: 'bæger', bægre: 'bæger',
  brik: 'brik', brikker: 'brik', kugle: 'kugle', kugler: 'kugle', blad: 'blad', blade: 'blad',
}))
const SPOON = py('^(?:strøgen|strøget|strøgne|toppet|toppede|topfyldt|topfyldte|knap|knappe|godt|gode|rundet)\\s+', 'i')
const NUM = py('^((?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?)(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\\s*[-–]\\s*((?:\\d+(?:[.,]\\d+)?)))?\\s*(.*)$')
const SIZED_UNITS = new Set(['skive', 'ark', 'spsk', 'tsk', 'dl'])
const SIZE_WORDS = py('^(?:(?:store|stor|små|lille|tynde|tynd|tykke|tyk|pæne|pæn|gode|god|hele|hel|friske|frisk|'
  + 'revet|revne|hakket|hakkede|finthakket|finthakkede|grofthakket|grofthakkede|presset|pressede|'
  + 'knust|knuste|pillet|pillede)\\s+)+', 'i')
const AFTER_WORDS = new Set([...SIZED_UNITS, 'fed'])
const UNIT_WORD = py('^([a-zæøå]+)\\s*\\.?(?:\\s*,\\s*|\\s+)(.*)$', 'i')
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

export type Parsed = { quantity: number | null; unit: string | null; rest: string; range: boolean; lead: string[] }

/** Amount, unit and the rest of a line, read past a leading bullet, dash or lead word; a range (also with an en dash) gives its midpoint, "1 1/2" reads as 1.5, and a slice, sheet, spoon, dl or garlic clove after "stk." or a size or preparation word is the unit. */
export function parse(raw: string | null | undefined, leads: LeadWords = NO_LEAD_WORDS): Parsed {
  const [lead, text] = splitLead(strip((raw ?? '').replace(BOM, ' ').replace(SPACES, ' ')), leads)
  const m = NUM.exec(text)
  if (!m) return { quantity: null, unit: null, rest: text, range: false, lead }
  const lo = num(m[1])
  const hi = m[2] ? num(m[2]) : null
  const q = lo && hi ? (lo + hi) / 2 : lo
  let rest = m[3].replace(SPOON, '')
  const w = UNIT_WORD.exec(rest)
  let unit = w ? UNIT_WORDS.get(w[1].toLowerCase()) ?? null : null
  if (unit) rest = w![2]
  if (unit === null || unit === 'stk') {
    const after = rest.replace(SIZE_WORDS, '')
    const w2 = unit || after !== rest ? UNIT_WORD.exec(after) : null
    const u2 = w2 ? UNIT_WORDS.get(w2[1].toLowerCase()) : undefined
    if (u2 && AFTER_WORDS.has(u2)) [unit, rest] = [u2, w2![2]]
  }
  return { quantity: q || null, unit, rest: strip(rest), range: hi !== null, lead }
}

const WEIGHT = '(\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])'
const PER_PIECE = py(`(?:\\b(?:à|á|a|af|hver\\s+på|på)\\s+(?:ca\\.?\\s*|cirka\\s*)?|\\bx\\s*)${WEIGHT}(?:\\s*-\\s*${WEIGHT})?\\s*(g|gram|kg)\\b`, 'i')
const PAREN = py(`\\((?:ca\\.?\\s*|cirka\\s*|i alt\\s*)?${WEIGHT}(?:\\s*-\\s*${WEIGHT})?\\s*(g|gram|kg)\\b([^)]*)\\)`, 'i')
const EACH_WORD = py('\\bhver\\b|\\bstk\\b|\\bpr\\.?\\s*stk', 'i')
const TOTAL = py(`\\bi alt\\s+(?:ca\\.?\\s*|cirka\\s*)?${WEIGHT}(?:\\s*[-–]\\s*${WEIGHT})?\\s*(g|gram|kg)\\b`, 'i')

const grams = (n: string, unit: string) => {
  const g = num(n)!
  return unit.toLowerCase() === 'kg' ? g * 1000 : g
}

type Grams = [number, string]

/** Grams the line prints: "4 bøffer (à 200 g)" and "(ca. 125 g hver)" per piece, "1 pakke parmaskinke (70 g)" and "(i alt ca. 200 g)" in total. */
export function printedGrams(raw: string, q: number | null): Grams | null {
  let p = TOTAL.exec(raw)
  if (p) return [!p[2] ? grams(p[1], p[3]) : (grams(p[1], p[3]) + grams(p[2], p[3])) / 2, 'printed_total']
  p = PER_PIECE.exec(raw)
  if (p) {
    const g = !p[2] ? grams(p[1], p[3]) : (grams(p[1], p[3]) + grams(p[2], p[3])) / 2
    return [(q || 1) * g, 'printed_each']
  }
  p = PAREN.exec(raw)
  if (p) {
    const g = !p[2] ? grams(p[1], p[3]) : (grams(p[1], p[3]) + grams(p[2], p[3])) / 2
    if (EACH_WORD.test(p[4] || '')) return [(q || 1) * g, 'printed_each']
    return [g, 'printed_total']
  }
  return null
}

const IGNORABLE_TEXT = py('^(salt|peber|salt og peber|vand|isterninger|is|friskkværnet peber|groft salt|flagesalt|havsalt)\\b', 'i')
const LIQ = py('vand|bouillon|fond|vin\\b|vin$|juice|saft|eddike|balsamico|mælk|fløde|sherry|sauce|soja|tamari|øl|cider|kokosmælk|yoghurt|skyr|kefir|ymer|tomater|passata|pure|puré')
const OILS = py('olie')
const FAT_NAMES = py('olie|smør|margarine|fedt\\b|ghee')
const HERB = py('persille|koriander|basilikum|dild|timian|mynte|purløg|rosmarin|salvie|estragon|kørvel|oregano|laurbær|citronmelisse|chili|hvidløg|ingefær|skal\\b|limeblad|citrongræs|karse|merian|kvist|safran|vanilje|peber|salt|krydderi|spidskommen|kanel|muskat|nellike|kardemomme|paprika|gurkemeje|karry|stjerneanis|fennikelfrø|sennepsfrø|enebær|allehånde')
const SIZE = py('\\b(små|lille|mini)\\b|\\b(store|stor)\\b', 'i')
const WITH_WASTE = py('\\bhel\\b|\\bhele\\b|med ben|med skal|i skal', 'i')
const FAT_PCT = py('(\\d+(?:[.,]\\d+)?)(?:\\s*-\\s*\\d+(?:[.,]\\d+)?)?\\s*%')
const LOW_ENERGY_CATS = new Set(['vegetable', 'fruit', 'spice'])
const DENSE_IN_LOW_CATS = py('kartof|avocado|oliven|kokos|tørre|rosin|dadel|figen|majs|bønne|ærter|kastanje|banan')
const SERVED_BREAD = new Set(['brød', 'groft brød', 'naan', 'flute', 'fladbrød', 'surdejsbrød', 'rugbrød', 'pita', 'pitabrød', 'baguette',
  'hvidt brød', 'landbrød', 'ciabattabrød', 'franskbrød'])
const SERVED_STARCH = new Set(['ris', 'kartoffel', 'nye kartofler', 'basmatiris', 'jasminris', 'pasta', 'nudler', 'couscous', 'bulgur'])
const SERVING_WORDS = py('servering|server|\\btil\\b|\\bevt|kogte|kogt\\b|\\beller\\b|\\bsom tilbehør', 'i')
export const BIRD_PARTS: readonly [RegExp, string][] = [
  [py('udbenet\\s+(\\w+\\s+)?overlår|overlårsfilet|lårfilet', 'i'), 'kyllingeoverlår'],
  [py('bryst|filet', 'i'), 'kyllingebryst'],
  [py('pølse', 'i'), 'kyllingepølse'],
  [py('lår|overlår|underlår|ben\\b', 'i'), 'kyllingelår'],
  [py('vinge', 'i'), 'kyllingevinge'],
]
const CATEGORY_G_PER_DL = new Map(Object.entries({ grain: 75, legume: 80, spice: 45, cheese: 40, preserved: 105, dairy: 100, other: 100, nut: 60 }))
const LIQUID_G_PER_DL = 100
const [SMALL, LARGE] = [0.63, 1.45]
const OIL_G_PER_DL = 92
const OIL_SPSK_G = 13.8
const BUTTER_SPSK_G = 15
const DEFAULT_SERVINGS = 4
const FRYING_FAT = py('olie|fedt\\b|ghee|palmin')
const DEEP_FRY_MIN_G = 450
const DEEP_FRY_EATEN = 0.1
const IMPLIED_G_MIN = 50
const LOAF = py('brød|flute|baguette|ciabatta|focaccia|bolle')
const COUNTED_WORDS = 2
const COUNTED_END = /[,(\d]/

type Num = number | string
export type FactRows = {
  ingredients: { name: string; category: string | null }[]
  shop: { name: string; buy_as: string | null; unit_g: Record<string, Num> | null; fillet_g: Num | null; tin_amount: Num | null; tin_unit: string | null }[]
  unit_grams: { ingredient: string; unit: string; grams: Num }[]
  defaults?: { ingredient: string; grams: Num; per_serving: boolean }[]
  nutrition: { ingredient: string; g_per_dl?: Num | null; negligible?: boolean | null; low_energy?: boolean | null }[]
  variants: { ingredient: string }[]
  lead_words?: { word: string; optional?: boolean }[]
  frying_words?: { stem: string }[]
  count_words?: { ingredient: string; word: string; unit: string }[]
}

export function servings(s: string | null | undefined): number {
  const m = /\d+/.exec(s ?? '')
  return m && parseInt(m[0], 10) > 0 ? Number(m[0]) : DEFAULT_SERVINGS
}

const PIECE_YIELDS = new Set(['stk', 'whole', 'glas'])
const LEFTOVER = 'kept_leftover'

export type RecipeLines = {
  servings?: string | null; yield_unit?: string | null; servings_fixed?: boolean | null; meal_type?: string | null
  steps?: unknown[] | null; lines?: Line[] | null
}

const NOT_LETTERS = /[^\p{L}]+/gu

/** The words of a text, lower case: runs of letters. */
export function words(text: string | null | undefined): string[] {
  return (text ?? '').toLowerCase().replace(NOT_LETTERS, ' ').split(' ').filter(Boolean)
}

/** The unit a count word names in what a line counts (the line after its amount and unit): the first count word among
 * its first words before a comma, bracket or number, or a count word right after it, which names what is counted
 * ("12 hele hvidløgsfed"). Shared with the shopping list. */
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
  private countWords = new Map<string, Map<string, string>>()

  constructor(rows: FactRows) {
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
    for (const w of rows.count_words ?? []) {
      if (!this.countWords.has(w.ingredient)) this.countWords.set(w.ingredient, new Map())
      this.countWords.get(w.ingredient)!.set(w.word, w.unit)
    }
  }

  countedUnit(name: string, rest: string): string | null {
    const named = this.countWords.get(name)
    return named ? countWordUnit(rest, (w) => named.get(w)) : null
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
    if (OILS.test(name)) return OIL_G_PER_DL
    const cat = this.category(name)
    if (LIQ.test(name) || cat === 'dairy') return LIQUID_G_PER_DL
    return CATEGORY_G_PER_DL.get(cat ?? '') ?? null
  }

  lowEnergy(name: string): boolean {
    const n = this.nut.get(name)
    if (n && n.low_energy != null) return Boolean(n.low_energy)
    return lowEnergyRule(name, this.category(name))
  }

  spice(name: string): boolean {
    return this.category(name) === 'spice' || HERB.test(name)
  }

  negligible(name: string): boolean {
    return Boolean(this.nut.get(name)?.negligible)
  }
}

export function lowEnergyRule(name: string, category: string | null): boolean {
  return Boolean(name) && (LOW_ENERGY_CATS.has(category ?? '') || HERB.test(name)) && !DENSE_IN_LOW_CATS.test(name)
}

/** own: the unit weights of the line's text (alias_unit_grams); 'none' is the amount of a line without one. */
function lineGrams(f: Facts, q: number | null, unit: string | null, name: string, raw: string, srv: number, people: number, own: Record<string, Num> | null | undefined): [number | null, string] {
  if (unit !== 'g' && unit !== 'kg') {
    const p = printedGrams(raw, q)
    if (p) return p
  }
  if (q === null && own?.none != null) return [Number(own.none), 'line_default']
  if (q === null) {
    if (FAT_NAMES.test(name)) {
      const per = f.none.get(name)
      if (per && per[1]) return [per[0] * people, 'fat_per_serving']
      return [(name.includes('smør') ? BUTTER_SPSK_G : OIL_SPSK_G) * people, 'fat_per_serving']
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
  if (u === 'stk' && ug.get('skive') && LOAF.test(name) && (q >= 2 || !(ug.get('stk') || ug.get('antal')))) return [q * ug.get('skive')!, 'slice']
  let g = ug.get(u) || (u === 'stk' ? ug.get('antal') : undefined)
  if (g == null) return [null, `no_piece_weight:${u}`]
  if (u === 'stk' && !(own?.[u] != null || (own?.antal != null && !ug.get(u)))) {
    const s = SIZE.exec(raw)
    if (s && !SIZE.test(name)) g *= s[1] ? SMALL : LARGE
  }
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
  fat_pct: number | null; whole: boolean; low_energy: boolean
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
    if (!name) {
      if (IGNORABLE_TEXT.test(strip(raw)) || !strip(raw)) Object.assign(row, { status: 'skip', rule: 'ignorable' })
      else row.rule = 'no_ingredient'
      continue
    }
    if (name === 'kylling') {
      name = BIRD_PARTS.find(([rx]) => rx.test(raw))?.[1] ?? name
      row.ing = name
    }
    const negligible = f.negligible(name)
    let { quantity: q, unit, rest, lead } = parse(raw, f.leads)
    const counted = unit === null || unit === 'stk' ? rest : `${unit} ${rest}`
    const optional = lead.some((w) => f.optional.has(w))
    if (l.nq != null) {
      q = Number(l.nq)
      unit = l.nu ?? null
    }
    if (q !== null && (unit === 'stk' || (unit === null && q < IMPLIED_G_MIN))) unit = f.countedUnit(name, counted) ?? unit
    const served = SERVED_BREAD.has(name) || (SERVED_STARCH.has(name) && SERVING_WORDS.test(raw))
    if ((q === null || optional) && served && !printedGrams(raw, null)) {
      Object.assign(row, { status: 'skip', rule: 'served_with' })
      continue
    }
    let [g, rule] = lineGrams(f, q, unit, name, raw, srv, people, l.au)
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
    else if (FRYING_FAT.test(name) && (f.fries(raw) || (g >= DEEP_FRY_MIN_G && stepsFry))) [g, rule] = [g * DEEP_FRY_EATEN, 'deep_fry']
    Object.assign(row, { status: 'grams', grams: round1(g), rule })
  }
  return out
}
