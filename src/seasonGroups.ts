import type { SeasonItem } from './api'

export type SeasonKind = { kind: string; names: string[] }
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

/** The month's produce split into harvested now and stored crops, each by kind; null when the rows carry no `fresh`. */
export function seasonGroups(items: SeasonItem[]): SeasonGroup[] | null {
  if (items.length === 0 || items.some((i) => typeof i.fresh !== 'boolean')) return null
  return GROUPS.map(([title, fresh]) => {
    const mine = items.filter((i) => i.fresh === fresh)
    const kinds = KINDS.map((kind) => ({
      kind,
      names: mine.filter((i) => (KIND_OF[i.category ?? ''] ?? 'Andet') === kind).map((i) => i.name).sort(DA.compare),
    })).filter((k) => k.names.length > 0)
    return { title, kinds, count: mine.length }
  }).filter((g) => g.count > 0)
}
