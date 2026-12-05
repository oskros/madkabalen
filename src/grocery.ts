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
}

export type Parsed = { qty: number | null; unit: string | null; item: string }

const fractions: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }

const units: Record<string, string> = {
  g: 'g', gram: 'g', kg: 'kg', ml: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  stk: 'stk', 'stk.': 'stk', spsk: 'spsk', 'spsk.': 'spsk', tsk: 'tsk', 'tsk.': 'tsk',
  fed: 'fed', bundt: 'bundt', bdt: 'bundt', 'bdt.': 'bundt', dåse: 'dåse', dåser: 'dåse', ds: 'dåse', 'ds.': 'dåse',
  pakke: 'pakke', pakker: 'pakke', pk: 'pakke', 'pk.': 'pakke', håndfuld: 'håndfuld', håndfulde: 'håndfuld',
  skive: 'skive', skiver: 'skive', stilk: 'stilk', stilke: 'stilk', knivspids: 'knivspids', nip: 'nip',
}

function number(s: string): number | null {
  const t = s.trim()
  if (fractions[t] !== undefined) return fractions[t]
  const mixed = t.match(/^(\d+)\s*([½¼¾⅓⅔])$/)
  if (mixed) return Number(mixed[1]) + fractions[mixed[2]]
  const frac = t.match(/^(\d+)\/(\d+)$/)
  if (frac) return Number(frac[1]) / Number(frac[2])
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function parseLine(raw: string): Parsed {
  const text = raw.trim().replace(/\s+/g, ' ')
  const m = text.match(/^((?:\d+(?:[.,]\d+)?|\d+\/\d+)(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\s*-\s*((?:\d+(?:[.,]\d+)?)))?\s*(.*)$/)
  if (!m) return { qty: null, unit: null, item: text }
  const n = number(m[2] ?? m[1])
  const qty = n ? n : null
  let rest = m[3]
  let unit: string | null = null
  const word = rest.match(/^([a-zæøå.]+)\s+(.*)$/i)
  if (word && units[word[1].toLowerCase()]) {
    unit = units[word[1].toLowerCase()]
    rest = word[2]
  }
  return { qty, unit, item: rest.trim() }
}

export function splitAmount(raw: string): { amount: string; item: string } {
  const text = raw.trim().replace(/\s+/g, ' ')
  const m = text.match(/^((?:\d+(?:[.,]\d+)?|\d+\/\d+)(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(?:\s*-\s*\d+(?:[.,]\d+)?)?(?=\s)/)
  if (!m) return { amount: '', item: text }
  let amount = m[0].replace(/(\d)\.(\d)/g, '$1,$2')
  let rest = text.slice(m[0].length).trim()
  const word = rest.match(/^([a-zæøå]+)\s*\.?\s+(.*)$/i)
  const unit = word && units[word[1].toLowerCase()]
  if (unit) {
    amount += ` ${unit}`
    rest = word[2]
  }
  return { amount, item: rest }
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
export type Item = { key: string; name: string; category: string; amounts: Amount[]; days: number[]; lines: string[] }

const junk = /^(læs mere|se også|se opskrift|tip\b)|https?:|www\.|:\s*$/i

export function buildList(lines: Line[], servings: number, dayOf: Map<string, number>): Item[] {
  const byRecipe = new Map<string, Line[]>()
  for (const l of lines) {
    if (!l.raw?.trim() || junk.test(l.raw.trim())) continue
    byRecipe.set(l.recipe_id, [...(byRecipe.get(l.recipe_id) ?? []), l])
  }

  const items = new Map<string, Item>()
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
        amount = { qty: q === null ? null : l.quantity_basis === 'per_serving' ? q * servings : q * factor, unit: l.parsed_unit ? units[l.parsed_unit.toLowerCase()] ?? l.parsed_unit : null }
        itemText = l.parsed_item
      } else {
        const p = parseLine(l.raw)
        amount = { qty: p.qty === null ? null : p.qty * factor, unit: p.unit }
        itemText = p.item
      }
      const name = l.name ?? itemText.split(',')[0].trim().toLowerCase()
      if (!name) continue
      const item = items.get(name) ?? { key: name, name, category: l.category, amounts: [], days: [], lines: [] }
      const same = item.amounts.find((a) => a.unit === amount.unit && a.qty !== null && amount.qty !== null)
      if (same && amount.qty !== null) same.qty! += amount.qty
      else if (amount.qty !== null || !item.amounts.some((a) => a.qty === null && a.unit === amount.unit)) item.amounts.push({ ...amount })
      const day = dayOf.get(recipeId)
      if (day && !item.days.includes(day)) item.days.push(day)
      item.lines.push(l.raw)
      items.set(name, item)
    }
  }

  for (const item of items.values()) {
    item.days.sort((a, b) => a - b)
    item.amounts = item.amounts.map((a) => (a.qty === null ? a : { ...a, qty: roundQty(a.qty, a.unit) }))
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'))
}

export function formatAmounts(amounts: Amount[]): string {
  return amounts
    .filter((a) => a.qty !== null)
    .map((a) => `${formatQty(a.qty!)}${a.unit ? ` ${a.unit}` : ''}`)
    .join(' + ')
}
