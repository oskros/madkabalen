import type { Recipe, Dinner } from './types'
import { count } from './text'

export type RetiredPart = { day: number; part: 'main' | 'side'; recipe: Recipe }

const REASON_TEXT: Record<string, string> = {
  source_gone: 'Fjernet hos kilden. Mangler mængder.',
  meal_kit: 'Kræver en måltidskasse.',
  incomplete: 'Mangler ingredienser eller fremgangsmåde.',
  no_steps: 'Mangler fremgangsmåde.',
  duplicate: 'Dublet af en anden opskrift.',
  not_a_recipe: 'Ikke en opskrift.',
}

/** A household's own recipe it is still writing, has deleted or is rewriting stays on its plans and lists without asking to be swapped. */
const OWN_REASONS = new Set(['draft', 'deleted', 'replaced'])

const isRetired = (r: Recipe | null | undefined): r is Recipe => Boolean(r?.hidden) && !OWN_REASONS.has(r!.hidden_reason ?? '')

export function retiredText(r: Recipe | null | undefined): string | null {
  if (!isRetired(r)) return null
  return REASON_TEXT[r.hidden_reason ?? ''] ?? 'Taget ud af opskrifterne.'
}

export function retiredParts(dinners: Dinner[]): RetiredPart[] {
  const out: RetiredPart[] = []
  for (const s of dinners) {
    if (isRetired(s.main)) out.push({ day: s.day, part: 'main', recipe: s.main })
    if (isRetired(s.side)) out.push({ day: s.day, part: 'side', recipe: s.side })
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
