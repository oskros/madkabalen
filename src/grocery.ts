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
}

export type Parsed = { qty: number | null; unit: string | null; item: string }

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }

const UNITS: Record<string, string> = {
  g: 'g', gr: 'g', gram: 'g', kg: 'kg', ml: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  stk: 'stk', 'stk.': 'stk', spsk: 'spsk', 'spsk.': 'spsk', tsk: 'tsk', 'tsk.': 'tsk',
  fed: 'fed', bundt: 'bundt', bdt: 'bundt', 'bdt.': 'bundt', dåse: 'dåse', dåser: 'dåse', ds: 'dåse', 'ds.': 'dåse',
  pakke: 'pakke', pakker: 'pakke', pk: 'pakke', 'pk.': 'pakke', håndfuld: 'håndfuld', håndfulde: 'håndfuld',
  skive: 'skive', skiver: 'skive', stilk: 'stilk', stilke: 'stilk', knivspids: 'knivspids', nip: 'nip',
  potte: 'potte', potter: 'potte',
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

function takeUnit(rest: string): { unit: string | null; rest: string } {
  rest = rest.replace(SPOON_SIZE, '')
  const word = rest.match(/^([a-zæøå]+)\s*\.?(?:\s*,\s*|\s+)(.*)$/i)
  const unit = word && UNITS[word[1].toLowerCase()]
  return unit ? { unit, rest: word[2] } : { unit: null, rest }
}

export function parseLine(raw: string): Parsed {
  const text = raw.trim().replace(/\s+/g, ' ').replace(APPROXIMATELY, '')
  const m = text.match(/^((?:\d+\/\d+|\d+(?:[.,]\d+)?)(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\s*-\s*((?:\d+(?:[.,]\d+)?)))?\s*(.*)$/)
  if (!m) return { qty: null, unit: null, item: text }
  const n = parseNumber(m[2] ?? m[1])
  const { unit, rest } = takeUnit(m[3])
  return { qty: n ? n : null, unit, item: rest.trim() }
}

export function splitAmount(raw: string): { amount: string; item: string } {
  const text = raw.trim().replace(/\s+/g, ' ').replace(APPROXIMATELY, '')
  const m = text.match(/^((?:\d+\/\d+|\d+(?:[.,]\d+)?)(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\s*-\s*\d+(?:[.,]\d+)?)?(?=\s)/)
  if (!m) return { amount: '', item: text }
  const amount = m[0].replace(/(\d)\.(\d)/g, '$1,$2')
  const { unit, rest } = takeUnit(text.slice(m[0].length).trim())
  return { amount: unit ? `${amount} ${unit}` : amount, item: rest }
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

export function pickServingVariants<T extends { raw: string }>(lines: T[], servings: number): T[] {
  const groups = new Map<string, number[]>()
  lines.forEach((l, i) => {
    const p = parseLine(l.raw)
    if (p.qty === null) return
    const key = `${p.item.toLowerCase()}|${p.unit ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), i])
  })
  const drop = new Set<number>()
  for (const idx of groups.values()) {
    if (idx.length < 3) continue
    const qtys = idx.map((i) => parseLine(lines[i].raw).qty!)
    const ascending = qtys.every((q, i) => i === 0 || q > qtys[i - 1])
    if (!ascending) continue
    const keep = idx[Math.min(Math.max(1, Math.ceil(servings)), idx.length) - 1]
    for (const i of idx) if (i !== keep) drop.add(i)
  }
  return lines.filter((_, i) => !drop.has(i))
}

export function isVariantRecipe(lines: { raw: string }[]): boolean {
  return pickServingVariants(lines, 1).length < lines.length
}

function ceilTo(v: number, step: number) {
  return Math.ceil(v / step - 1e-9) * step
}

export function roundQty(qty: number, unit: string | null): number {
  if (unit === 'g' || unit === 'ml') {
    if (qty < 10) return Math.round(qty * 10) / 10
    if (qty < 50) return ceilTo(qty, 5)
    if (qty < 200) return ceilTo(qty, 25)
    return ceilTo(qty, 50)
  }
  if (unit === 'kg' || unit === 'l') return ceilTo(qty, 0.25)
  if (unit === 'spsk' || unit === 'tsk' || unit === 'dl' || unit === 'bundt' || unit === 'håndfuld' || unit === 'stilk' || unit === 'cl') return ceilTo(qty, 0.5)
  return Math.ceil(qty - 1e-9)
}

export function formatQty(qty: number): string {
  const whole = Math.floor(qty)
  const rest = Math.round((qty - whole) * 100) / 100
  const frac = rest === 0.5 ? '½' : rest === 0.25 ? '¼' : rest === 0.75 ? '¾' : null
  if (frac) return whole ? `${whole}${frac}` : frac
  return String(Math.round(qty * 10) / 10).replace('.', ',')
}

export type Amount = { qty: number | null; unit: string | null }
// One ingredient name covers both the dried spice and the fresh herb; only a recipe that asks for it fresh sends it to the produce aisle.
const DRIED_OR_FRESH = new Set(['timian', 'rosmarin', 'oregano', 'merian', 'krydderurter'])
const FRESH_WORDS = /\b(frisk|kvist|potte|bundt|håndfuld|blade)/i
// "Salt og peber" is one recipe line but two things in the cupboard.
const SALT_AND_PEPPER: Record<string, [RegExp, string]> = {
  salt: [/\bpeber\b/i, 'peber'], 'groft salt': [/\bpeber\b/i, 'peber'], flagesalt: [/\bpeber\b/i, 'peber'], peber: [/\bsalt\b/i, 'salt'],
}

export type Item = { key: string; name: string; category: string; amounts: Amount[]; days: number[]; lines: string[] }

// Recipe articles mix cooking time, servings, nutrition and tips into the ingredient list.
export const isMetaLine = (raw: string) => /^(tid|antal( personer)?|energi pr\.[^:]*|fordelt på|tip|prøv også)\s*:/i.test(raw.trim())
const JUNK = /^(læs mere|se også|se opskrift|tip\b)|https?:|www\.|:\s*$/i

// Products close enough to buy as one: the list shows the one that covers every recipe in the group.
export const SUBSTITUTES: { key: string; members: string[]; buy: (present: Set<string>) => string }[] = [
  {
    key: 'fløde', members: ['piskefløde', 'fløde', 'madlavningsfløde', 'madfløde', 'kaffefløde'],
    buy: (p) => (p.has('piskefløde') || p.has('fløde') ? 'piskefløde' : p.has('madlavningsfløde') || p.has('madfløde') ? 'madlavningsfløde' : 'kaffefløde'),
  },
  { key: 'mælk', members: ['mælk', 'sødmælk', 'letmælk', 'minimælk', 'skummetmælk'], buy: () => 'mælk' },
]

// A roast bought whole feeds more than the recipe's servings, so a bigger household doesn't need a second one.
const WHOLE_JOINT = /(steg|lammekølle|kalkun|^hel kylling|^and|^gås|^hamburgerryg)$/

// Danish tap water is drinkable, so water is never bought.
const TAP_WATER = /^((kogende|koldt|iskoldt|lunkent|lunt|varmt) )?vand$|^(hanevand|isvand)$/

// Recipes list the kitchen tools they need alongside the food; tools are checked for in the kitchen, not bought per meal.
const EQUIPMENT = new Set([
  'kødsnor', 'husholdningssnor', 'bambusspyd', 'trætandstikker', 'træspyd', 'tandstikker', 'tærteform', 'bagepapir',
  'spyd', 'muffinform', 'gryde', 'trægrillspyd', 'bradepande', 'alufolie', 'glas', 'sylteglas', 'cocktailpinde', 'skål',
  'grillpande', 'støbejernsgryde', 'bambuspind', 'grillspyd', 'isforme', 'ispinde', 'ispindeform', 'isterningebakke',
  'isterningspose', 'papirforme', 'papirmuffinform', 'runde forme', 'snobrødspinde', 'sprøjtepose', 'form', 'bageform',
  'køkkenrulle', 'pande', 'springform', 'sukkertermometer',
])

const MEASURES: Record<string, [string, number]> = { g: ['g', 1], kg: ['g', 1000], ml: ['dl', 0.01], cl: ['dl', 0.1], dl: ['dl', 1], l: ['dl', 10] }
const SPOONS_IN_DL: Record<string, number> = { spsk: 0.15, tsk: 0.05 }
const SPOONS_IN_TBSP: Record<string, number> = { spsk: 1, tsk: 1 / 3 }

// Fresh herbs are sold by the bundle; a handful picked from one is about half of it.
const FRESH_HERB = /^(?!tørret )(.* )?(persille|bladpersille|kruspersille|dild|mynte|pebermynte|basilikum|thaibasilikum|koriander|purløg|estragon|kørvel|timian|citrontimian|rosmarin|salvie|oregano|merian|citronmelisse|løvstikke)$/
const BUNDT_PER_HANDFUL = 0.5
// Stems, sprigs and leaves counted out when another recipe needs the herb by the spoon or bundle: one bundle holds about ten.
const HERB_PIECES = new Set([null, 'stk', 'stilk'])
const PIECES_PER_BUNDT = 10

// Spoonfuls of something bought in packs come out of a pack already on the list.
const PACK_UNITS = new Set(['dåse', 'pakke', 'glas', 'bundt', 'tube', 'pose', 'flaske', 'bakke'])
// Tablespoons in one pack, for packs small enough that spoonfuls can use one up: a small can of tomato paste is about 70 g.
// Spoonfuls short of a whole pack fit in the leftovers of the packs already bought.
const TBSP_PER_PACK: Record<string, number> = { tomatpuré: 4 }

function herbBundles(amounts: Amount[], name: string): Amount[] {
  if (!FRESH_HERB.test(name)) return amounts
  const has = (test: (u: string | null) => boolean) => amounts.some((a) => a.qty !== null && test(a.unit))
  const pieces = has((u) => HERB_PIECES.has(u))
  const measured = has((u) => u === 'bundt' || (u !== null && SPOONS_IN_TBSP[u] !== undefined))
  if (!has((u) => u === 'håndfuld') && !(pieces && measured)) return amounts
  let bundt = 0
  const out: Amount[] = []
  for (const a of amounts) {
    if (a.qty !== null && a.unit === 'håndfuld') bundt += a.qty * BUNDT_PER_HANDFUL
    else if (a.qty !== null && a.unit === 'bundt') bundt += a.qty
    else if (a.qty !== null && pieces && measured && HERB_PIECES.has(a.unit)) bundt += a.qty / PIECES_PER_BUNDT
    else out.push(a)
  }
  return [{ qty: bundt, unit: 'bundt' }, ...out]
}

function foldSpoons(amounts: Amount[], name: string): Amount[] {
  const isSpoon = (a: Amount) => a.qty !== null && a.unit !== null && SPOONS_IN_TBSP[a.unit] !== undefined
  const spoonAmounts = amounts.filter(isSpoon)
  if (spoonAmounts.length === 0) return amounts
  const tbsp = spoonAmounts.reduce((n, a) => n + a.qty! * SPOONS_IN_TBSP[a.unit!], 0)
  const rest = amounts.filter((a) => !isSpoon(a))
  const packs = new Set(rest.filter((a) => a.qty !== null && a.unit && PACK_UNITS.has(a.unit)).map((a) => a.unit))
  if (packs.size === 1) {
    const extra = TBSP_PER_PACK[name] ? Math.floor(tbsp / TBSP_PER_PACK[name] + 1e-9) : 0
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

export function combineMeasures(amounts: Amount[], name = ''): Amount[] {
  return foldSpoons(combineMetric(herbBundles(amounts, name)), name)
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

type CitrusPart ='whole' | 'juice' | 'zest' | 'slice'
const CITRUS_PARTS: Record<string, [string, CitrusPart]> = {
  citron: ['citron', 'whole'], citronsaft: ['citron', 'juice'], citronjuice: ['citron', 'juice'],
  citronskal: ['citron', 'zest'], citronskræl: ['citron', 'zest'], citronskive: ['citron', 'slice'],
  lime: ['lime', 'whole'], limefrugt: ['lime', 'whole'], limesaft: ['lime', 'juice'], limejuice: ['lime', 'juice'],
  limeskal: ['lime', 'zest'], limeskiver: ['lime', 'slice'],
  appelsin: ['appelsin', 'whole'], appelsinsaft: ['appelsin', 'juice'], appelsinskal: ['appelsin', 'zest'],
}
// What one fruit gives, in tablespoons of juice and of grated zest, and slices.
const FRUIT_YIELD: Record<string, { juice: number; zest: number; slice: number; bottled: boolean; plural: string }> = {
  citron: { juice: 3, zest: 1, slice: 8, bottled: false, plural: 'citroner' },
  lime: { juice: 2, zest: 2 / 3, slice: 8, bottled: false, plural: 'limefrugter' },
  appelsin: { juice: 6, zest: 2, slice: 10, bottled: true, plural: 'appelsiner' },
}
const SPOONS: Record<string, number> = { spsk: 1, tsk: 1 / 3, dl: 20 / 3, cl: 2 / 3, ml: 1 / 15, l: 200 / 3 }

/** How many whole fruits an amount of a citrus part takes: null for an amount without a number, undefined when it can't be told. */
function citrusFruits(fruit: string, part: CitrusPart, a: Amount): number | null | undefined {
  if (a.qty === null) return a.unit === null || a.unit === 'stk' ? null : undefined
  const y = FRUIT_YIELD[fruit]
  if (a.unit === null || a.unit === 'stk') return part === 'slice' ? a.qty / y.slice : a.qty
  if (part === 'slice' && a.unit === 'skive') return a.qty / y.slice
  const tbsp = SPOONS[a.unit]
  if (tbsp === undefined || part === 'whole' || part === 'slice') return undefined
  if (part === 'juice' && y.bottled && tbsp * a.qty > 3 * y.juice) return undefined
  return (a.qty * tbsp) / (part === 'juice' ? y.juice : y.zest)
}

// Everyone at the table gets a whole bun or wrap, children included, so bread follows the number of people rather than portions.
const ONE_PER_PERSON = new Set([
  'burgerbolle', 'burgerboller', 'fladbrød', 'tortilla', 'tortillas', 'pitabrød', 'wrap', 'wraps', 'hotdogbrød', 'pølsebrød',
  'naanbrød', 'naan', 'bagel', 'bagels', 'sandwichbolle', 'sandwichboller', 'briochebolle', 'briocheboller',
])

export function buildList(lines: Line[], servings: number, dayOf: Map<string, number>, people?: number): Item[] {
  const byRecipe = new Map<string, Line[]>()
  for (const l of lines) {
    if (!l.raw?.trim() || JUNK.test(l.raw.trim()) || isMetaLine(l.raw)) continue
    const partner = l.name ? SALT_AND_PEPPER[l.name] : undefined
    const extra = partner && partner[0].test(l.raw) ? [{ ...l, name: partner[1], parsed_item: partner[1], parsed_quantity: null, parsed_unit: null, list_name: null }] : []
    byRecipe.set(l.recipe_id, [...(byRecipe.get(l.recipe_id) ?? []), l, ...extra])
  }

  const items = new Map<string, Item>()
  const fruitNeeds = new Map<string, { whole: number; juice: number; zest: number; slice: number; vague: boolean; category: string; days: number[]; lines: string[] }>()
  const groupMembers = new Map<string, Set<string>>()
  const labels = new Map<string, string>()
  for (const [recipeId, recipeLines] of byRecipe) {
    const sorted = [...recipeLines].sort((a, b) => a.ingredient_index - b.ingredient_index)
    const variant = isVariantRecipe(sorted)
    const kept = variant ? pickServingVariants(sorted, servings) : sorted
    const factor = variant ? 1 : servings / recipeServings(sorted[0].recipe_servings)
    for (const l of kept) {
      let amount: Amount
      let itemText: string
      if (l.parsed_item && !variant) {
        const q = l.parsed_quantity === null || Number(l.parsed_quantity) === 0 ? null : Number(l.parsed_quantity)
        amount = { qty: q === null ? null : l.quantity_basis === 'per_serving' ? q * servings : q * factor, unit: l.parsed_unit ? UNITS[l.parsed_unit.toLowerCase()] ?? l.parsed_unit : null }
        itemText = l.parsed_item
      } else {
        const p = parseLine(l.raw)
        amount = { qty: p.qty === null ? null : p.qty * factor, unit: p.unit }
        itemText = p.item
      }
      const named = l.name ?? itemText.split(',')[0].trim().toLowerCase()
      if (!named || TAP_WATER.test(named)) continue
      if (l.name && EQUIPMENT.has(l.name)) {
        if (!items.has(l.name)) items.set(l.name, { key: l.name, name: l.name, category: 'equipment', amounts: [], days: [], lines: [] })
        const tool = items.get(l.name)!
        const day = dayOf.get(recipeId)
        if (day && !tool.days.includes(day)) tool.days.push(day)
        tool.lines.push(l.raw)
        continue
      }
      if (l.list_name && !labels.has(named)) labels.set(named, l.list_name)
      if (WHOLE_JOINT.test(named) && amount.qty !== null && (amount.unit === null || amount.unit === 'stk') && factor > 1) {
        amount.qty = Math.max(amount.qty / factor, Math.floor(amount.qty))
      }
      if (people && !variant && ONE_PER_PERSON.has(named) && amount.qty !== null && (amount.unit === null || amount.unit === 'stk')) {
        amount.qty = Math.ceil(amount.qty * people / servings - 1e-9)
      }
      const group = SUBSTITUTES.find((g) => g.members.includes(named))
      const name = group ? group.key : named
      if (group) groupMembers.set(group.key, new Set([...(groupMembers.get(group.key) ?? []), named]))
      const day = dayOf.get(recipeId)
      const citrus = CITRUS_PARTS[name]
      const fruits = citrus ? citrusFruits(citrus[0], citrus[1], amount) : undefined
      if (citrus && fruits !== undefined) {
        const [fruit, part] = citrus
        const acc = fruitNeeds.get(fruit) ?? { whole: 0, juice: 0, zest: 0, slice: 0, vague: false, category: 'fruit', days: [], lines: [] }
        if (fruits === null) acc.vague = true
        else acc[part] += fruits
        if (part === 'whole') acc.category = l.category
        if (day && !acc.days.includes(day)) acc.days.push(day)
        acc.lines.push(l.raw)
        fruitNeeds.set(fruit, acc)
        continue
      }
      const item = items.get(name) ?? { key: name, name, category: l.category, amounts: [], days: [], lines: [] }
      const same = item.amounts.find((a) => a.unit === amount.unit && a.qty !== null && amount.qty !== null)
      if (same && amount.qty !== null) same.qty! += amount.qty
      else if (amount.qty !== null || !item.amounts.some((a) => a.qty === null && a.unit === amount.unit)) item.amounts.push({ ...amount })
      if (day && !item.days.includes(day)) item.days.push(day)
      item.lines.push(l.raw)
      if (DRIED_OR_FRESH.has(name) && FRESH_WORDS.test(l.raw)) item.category = 'vegetable'
      items.set(name, item)
    }
  }

  for (const [fruit, need] of fruitNeeds) {
    const item = items.get(fruit) ?? { key: fruit, name: fruit, category: need.category, amounts: [], days: [], lines: [] }
    item.name = FRUIT_YIELD[fruit].plural
    // Any fruit not sliced can give its peel, so zest comes from the whole and juiced fruit.
    const count = Math.ceil(need.slice + Math.max(need.whole + need.juice, need.zest) - 1e-9)
    if (count > 0) item.amounts.unshift({ qty: count, unit: 'stk' })
    else if (need.vague) item.amounts.unshift({ qty: null, unit: null })
    item.days = [...new Set([...item.days, ...need.days])]
    item.lines.push(...need.lines)
    items.set(fruit, item)
  }

  for (const [key, members] of groupMembers) {
    const item = items.get(key)
    const group = SUBSTITUTES.find((g) => g.key === key)
    if (item && group) item.name = group.buy(members)
  }

  for (const item of items.values()) {
    item.name = labels.get(item.name) ?? item.name
    item.amounts = combineMeasures(item.amounts, item.key)
    item.days.sort((a, b) => a - b)
    item.amounts = item.amounts.map((a) => (a.qty === null ? a : { ...a, qty: roundQty(a.qty, a.unit) }))
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'))
}

// A recipe counting fish in pieces means fillets; a portion fillet is about 125 g, and a tin holds about 10 anchovy fillets.
const FILLETS: Record<string, { grams?: number; perTin?: number }> = {
  laks: { grams: 125 }, torsk: { grams: 125 }, torskefilet: { grams: 125 }, sej: { grams: 125 }, kuller: { grams: 125 },
  rødspætte: { grams: 125 }, hellefisk: { grams: 125 }, havkat: { grams: 125 }, kulmule: { grams: 125 }, pangasius: { grams: 125 },
  ørred: { grams: 125 }, ansjos: { perTin: 10 },
}

// What one standard Danish tin holds, drained for beans and corn, as recipes that weigh them mean the drained contents.
const TIN_CONTENTS: Record<string, [string, number]> = {
  'hakkede tomater': ['g', 400], 'flåede tomater': ['g', 400], tomatpuré: ['g', 70], 'kondenseret mælk': ['g', 400],
  kikærter: ['g', 240], bønner: ['g', 240], kidneybønner: ['g', 240], butterbønner: ['g', 240], majs: ['g', 285],
  'sorte bønner': ['g', 240], 'hvide bønner': ['g', 240], cannellinibønner: ['g', 240], borlottibønner: ['g', 240],
  pintobønner: ['g', 240], 'black eye bønner': ['g', 240],
  kokosmælk: ['dl', 4],
}

function describeTins(key: string, amounts: Amount[]): string | null {
  const tin = TIN_CONTENTS[key]
  if (!tin) return null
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

export function describeAmounts(key: string, amounts: Amount[]): string {
  const tins = describeTins(key, amounts)
  if (tins) return tins
  const f = FILLETS[key]
  const pieces = amounts.filter((a) => a.qty !== null && (a.unit === null || a.unit === 'stk'))
  if (!f || pieces.length === 0) return formatAmounts(amounts)
  const n = pieces.reduce((t, a) => t + a.qty!, 0)
  const count = `${formatQty(n)} ${n === 1 ? 'filet' : 'fileter'}`
  const hint = f.grams ? `ca. ${roundQty(n * f.grams, 'g')} g` : `ca. ${formatAmounts([{ qty: Math.max(1, Math.ceil(n / f.perTin!)), unit: 'dåse' }])}`
  const rest = formatAmounts(amounts.filter((a) => !pieces.includes(a)))
  return [`${count}, ${hint}`, rest].filter(Boolean).join(' + ')
}

const PACK_PLURAL: Record<string, string> = { dåse: 'dåser', pakke: 'pakker', pose: 'poser', flaske: 'flasker', bakke: 'bakker', tube: 'tuber', potte: 'potter' }

export function formatAmounts(amounts: Amount[]): string {
  return amounts
    .filter((a) => a.qty !== null)
    .map((a) => `${formatQty(a.qty!)}${a.unit ? ` ${a.qty! > 1 && PACK_PLURAL[a.unit] ? PACK_PLURAL[a.unit] : a.unit}` : ''}`)
    .join(' + ')
}
