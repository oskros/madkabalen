import type { SeasonItem } from './api'

export type SeasonKind = { kind: string; fresh: string[]; imported: string[]; stored: string[] }

const KINDS = ['Grønt', 'Frugt', 'Nødder', 'Fisk og skaldyr', 'Kød og vildt', 'Andet'] as const
const KIND_OF: Record<string, (typeof KINDS)[number]> = {
  vegetable: 'Grønt',
  legume: 'Grønt',
  fruit: 'Frugt',
  nut: 'Nødder',
  fish: 'Fisk og skaldyr',
  meat: 'Kød og vildt',
}
const DA = new Intl.Collator('da-DK')

/** The month's produce by kind: Danish harvest, then imported produce in season, then stored crops. A row without `fresh` counts as harvested. */
export function seasonKinds(items: SeasonItem[]): SeasonKind[] {
  const sorted = [...items].sort((a, b) => DA.compare(a.name, b.name))
  return KINDS.map((kind) => {
    const mine = sorted.filter((i) => (KIND_OF[i.category ?? ''] ?? 'Andet') === kind)
    const harvest = mine.filter((i) => i.fresh !== false)
    return {
      kind,
      fresh: harvest.filter((i) => !i.imported).map((i) => i.name),
      imported: harvest.filter((i) => i.imported).map((i) => i.name),
      stored: mine.filter((i) => i.fresh === false).map((i) => i.name),
    }
  }).filter((k) => k.fresh.length + k.imported.length + k.stored.length > 0)
}

/** The name the "I sæson" list shows a season ingredient under: a variety under its produce, an umbrella name nowhere. */
export function listedUnder(items: SeasonItem[]): (name: string) => string | null {
  if (!items.some((i) => i.members)) return (name) => name
  const parent = new Map(items.flatMap((i) => (i.members ?? [i.name]).map((m) => [m, i.name] as const)))
  return (name) => parent.get(name) ?? null
}

export function listedNames(names: string[], under: (name: string) => string | null): string[] {
  return [...new Set(names.map(under).filter((n): n is string => n !== null))]
}
