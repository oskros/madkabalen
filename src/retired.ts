import type { Recipe, Dinner } from './types'
import { count } from './text'

export type RetiredPart = { day: number; part: 'main' | 'side'; recipe: Recipe }

const REASON_TEXT: Record<string, string> = {
  source_gone: 'Fjernet hos kilden. Mangler mængder.',
  meal_kit: 'Retten kræver en måltidskasse.',
  incomplete: 'Opskriften mangler ingredienser eller fremgangsmåde.',
  no_steps: 'Opskriften mangler fremgangsmåde.',
  duplicate: 'Dublet af en anden opskrift.',
  not_a_recipe: 'Siden er ikke en opskrift.',
}

export function retiredText(r: Recipe | null | undefined): string | null {
  if (!r?.hidden) return null
  return REASON_TEXT[r.hidden_reason ?? ''] ?? 'Retten er taget ud af opskrifterne.'
}

export function retiredParts(dinners: Dinner[]): RetiredPart[] {
  const out: RetiredPart[] = []
  for (const s of dinners) {
    if (s.main?.hidden) out.push({ day: s.day, part: 'main', recipe: s.main })
    if (s.side?.hidden) out.push({ day: s.day, part: 'side', recipe: s.side })
  }
  return out
}

export function withoutRetired<T extends { recipe_id: string }>(lines: T[], dinners: Dinner[]): T[] {
  const ids = new Set(retiredParts(dinners).map((h) => h.recipe.id))
  return ids.size ? lines.filter((l) => !ids.has(l.recipe_id)) : lines
}

export function retiredCountText(n: number): string {
  return `${count(n, 'ret', 'retter')} bør skiftes`
}

export function retiredDismissKey(planId: string, parts: RetiredPart[]): string {
  return `madplan-hidden-seen:${planId}:${parts.map((p) => p.recipe.id).sort().join(',')}`
}
