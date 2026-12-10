import type { SeasonItem } from './api'

export type SeasonEntry = { name: string; varieties: string[] }
export type SeasonKind = { kind: string; entries: SeasonEntry[] }
export type SeasonGroup = { title: string; kinds: SeasonKind[]; count: number }

const KINDS = ['Grønt', 'Frugt', 'Nødder', 'Fisk og skaldyr', 'Kød og vildt', 'Andet'] as const
const KIND_OF: Record<string, (typeof KINDS)[number]> = {
  vegetable: 'Grønt',
  legume: 'Grønt',
  fruit: 'Frugt',
  nut: 'Nødder',
  fish: 'Fisk og skaldyr',
  meat: 'Kød og vildt',
}
const GROUPS = [['Høstet nu', true], ['Fra lager', false]] as const
const DA = new Intl.Collator('da-DK')

export const seasonEntry = (i: SeasonItem): SeasonEntry => ({ name: i.name, varieties: i.varieties ?? [] })

/** The month's produce split into harvested now and stored crops, each by kind; null when the rows carry no `fresh`. */
export function seasonGroups(items: SeasonItem[]): SeasonGroup[] | null {
  if (items.length === 0 || items.some((i) => typeof i.fresh !== 'boolean')) return null
  return GROUPS.map(([title, fresh]) => {
    const mine = items.filter((i) => i.fresh === fresh)
    const kinds = KINDS.map((kind) => ({
      kind,
      entries: mine
        .filter((i) => (KIND_OF[i.category ?? ''] ?? 'Andet') === kind)
        .sort((a, b) => DA.compare(a.name, b.name))
        .map(seasonEntry),
    })).filter((k) => k.entries.length > 0)
    return { title, kinds, count: mine.length }
  }).filter((g) => g.count > 0)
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
