export type Diet = 'vegan' | 'veg' | 'pesc'
export type DietCounts = { vegDays: number; veganDays: number; pescDays: number }
export type DishDiet = { vegan: boolean; vegetarian: boolean; pescetarian: boolean }

export const dietLabel: Record<Diet, string> = { vegan: 'vegansk', veg: 'vegetar', pesc: 'fisk' }

const householdDiets: Record<string, string> = { pescetarian: 'pescetar, kun vegetar, fisk og skaldyr', vegetarian: 'vegetar', vegan: 'vegansk' }
const groupWords: Record<string, string> = { fish: 'fisk', shellfish: 'skaldyr', red_meat: 'rødt kød', poultry: 'fjerkræ', pork: 'svinekød' }
const impliedBy: Record<string, string[]> = {
  pescetarian: ['red_meat', 'poultry', 'pork'],
  vegetarian: Object.keys(groupWords),
  vegan: Object.keys(groupWords),
}

/** The family's standing diet as text for the model, e.g. "kost: vegetar; undgår: skaldyr, koriander". */
export function rulesText(diet = 'all', groups: string[] = [], avoid: string[] = []): string {
  const skip = [...groups.filter((g) => !impliedBy[diet]?.includes(g)).map((g) => groupWords[g]).filter(Boolean), ...avoid]
  return [householdDiets[diet] ? `kost: ${householdDiets[diet]}` : null, `undgår: ${skip.length ? skip.join(', ') : 'intet'}`].filter(Boolean).join('; ')
}

export function fitsDiet(d: DishDiet, diet: Diet | undefined): boolean {
  if (diet === 'vegan') return d.vegan
  if (diet === 'veg') return d.vegetarian
  if (diet === 'pesc') return d.pescetarian
  return true
}

export function spreadDays(days: number[], n: number): number[] {
  const k = Math.min(n, days.length)
  return Array.from({ length: k }, (_, i) => days[Math.round(((i + 1) * (days.length + 1)) / (k + 1)) - 1])
}

export function clampDiet(c: DietCounts, days: number): DietCounts {
  const out = { ...c }
  let over = out.vegDays + out.veganDays + out.pescDays - days
  for (const k of ['veganDays', 'pescDays', 'vegDays'] as const) {
    const cut = Math.min(Math.max(over, 0), out[k])
    out[k] -= cut
    over -= cut
  }
  return out
}

export function dietDays(days: number, counts: DietCounts, kept: { day: number; dish: DishDiet | null }[] = []): Map<number, Diet> {
  const left: Record<Diet, number> = { vegan: counts.veganDays, veg: counts.vegDays, pesc: counts.pescDays }
  const out = new Map<number, Diet>()
  const keptDays = new Set(kept.map((k) => k.day))
  const fits = (k: (typeof kept)[number]) => (k.dish ? (['vegan', 'veg', 'pesc'] as Diet[]).filter((d) => left[d] > 0 && fitsDiet(k.dish!, d)).length : 0)
  for (const k of [...kept].sort((a, b) => fits(a) - fits(b) || a.day - b.day)) {
    if (!k.dish || k.day > days) continue
    const diet = (['vegan', 'veg', 'pesc'] as Diet[]).find((d) => left[d] > 0 && fitsDiet(k.dish!, d))
    if (diet) {
      left[diet]--
      out.set(k.day, diet)
    }
  }
  const free = Array.from({ length: days }, (_, i) => i + 1).filter((d) => !keptDays.has(d))
  const spots = spreadDays(free, left.vegan + left.veg + left.pesc)
  let last: Diet | null = null
  for (const day of spots) {
    const order = (['veg', 'pesc', 'vegan'] as Diet[]).filter((d) => left[d] > 0).sort((a, b) => left[b] - left[a] || Number(a === last) - Number(b === last))
    const diet = order.find((d) => d !== last) ?? order[0]
    left[diet]--
    out.set(day, diet)
    last = diet
  }
  return out
}
