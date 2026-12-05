export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number }

const PRICE = {
  small: { input: 0.1, output: 0.5 },
  large: { input: 0.5, output: 2.5 },
}
const LARGE_PROMPT = 100_000

export function costMicroUsd(u: Usage): number {
  const prompt = u.input + u.cacheRead + u.cacheWrite
  const p = prompt > LARGE_PROMPT ? PRICE.large : PRICE.small
  return Math.ceil(u.input * p.input + u.cacheWrite * p.input * 1.25 + u.cacheRead * p.input * 0.1 + u.output * p.output)
}

export function addUsage(a: Usage, b: Usage): Usage {
  return { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite }
}

export const noUsage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

export type Pick = { day: number; recipe_id: string }

export function validPicks(picks: unknown, days: number[], candidates: Set<string>): Pick[] {
  if (!Array.isArray(picks)) return []
  const usedDays = new Set<number>()
  const usedIds = new Set<string>()
  const out: Pick[] = []
  for (const p of picks as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') continue
    const day = p.day
    const id = p.recipe_id
    if (typeof day !== 'number' || typeof id !== 'string') continue
    if (!days.includes(day) || usedDays.has(day) || !candidates.has(id) || usedIds.has(id)) continue
    usedDays.add(day)
    usedIds.add(id)
    out.push({ day, recipe_id: id })
  }
  return out
}

export type ChatLine = { role: 'user' | 'assistant'; content: string }

export function historyText(lines: ChatLine[], max = 10, maxChars = 400): string {
  return lines
    .slice(-max)
    .map((l) => `${l.role === 'user' ? 'Bruger' : 'Claude'}: ${l.content.replace(/\s+/g, ' ').slice(0, maxChars)}`)
    .join('\n')
}

export function budgetLeftPct(spent: number, budget: number): number {
  if (budget <= 0) return 0
  return Math.max(0, Math.min(100, Math.floor(100 * (1 - spent / budget))))
}
