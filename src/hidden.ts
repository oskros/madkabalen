import type { Recipe, Slot } from './types'

export type HiddenPart = { day: number; part: 'main' | 'side'; recipe: Recipe }

const reasonText: Record<string, string> = {
  source_gone: 'Opskriften findes ikke længere hos kilden og mangler mængder.',
  meal_kit: 'Retten kræver en måltidskasse.',
  incomplete: 'Opskriften mangler ingredienser eller fremgangsmåde.',
  no_steps: 'Opskriften mangler fremgangsmåde.',
  duplicate: 'Retten findes allerede i opskrifterne som en anden kopi.',
  not_a_recipe: 'Siden er ikke en opskrift.',
}

export function hiddenText(r: Recipe | null | undefined): string | null {
  if (!r?.hidden) return null
  return reasonText[r.hidden_reason ?? ''] ?? 'Retten er taget ud af opskrifterne.'
}

export function hiddenParts(slots: Slot[]): HiddenPart[] {
  const out: HiddenPart[] = []
  for (const s of slots) {
    if (s.main?.hidden) out.push({ day: s.day, part: 'main', recipe: s.main })
    if (s.side?.hidden) out.push({ day: s.day, part: 'side', recipe: s.side })
  }
  return out
}

export function withoutHidden<T extends { recipe_id: string }>(lines: T[], slots: Slot[]): T[] {
  const ids = new Set(hiddenParts(slots).map((h) => h.recipe.id))
  return ids.size ? lines.filter((l) => !ids.has(l.recipe_id)) : lines
}

export function hiddenCountText(n: number): string {
  return n === 1 ? '1 ret i planen bør skiftes' : `${n} retter i planen bør skiftes`
}

export function hiddenDismissKey(planId: string, parts: HiddenPart[]): string {
  return `madplan-hidden-seen:${planId}:${parts.map((p) => p.recipe.id).sort().join(',')}`
}
