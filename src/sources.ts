import { OWN_SOURCE, sourceShares } from '../supabase/functions/_shared/planning'

export type SourceLevel = 'aldrig' | 'mindre' | 'normal' | 'mere'
export type SourceWeights = Partial<Record<string, Exclude<SourceLevel, 'normal'>>>

export const SOURCE_LEVELS: { value: SourceLevel; label: string }[] = [
  { value: 'aldrig', label: 'Aldrig' },
  { value: 'mindre', label: 'Mindre' },
  { value: 'normal', label: 'Normal' },
  { value: 'mere', label: 'Mere' },
]

/** The meter's steps, fewest suggestions first. */
export const levelAt = (fraction: number): SourceLevel => SOURCE_LEVELS[Math.min(SOURCE_LEVELS.length - 1, Math.max(0, Math.floor(fraction * SOURCE_LEVELS.length)))].value

export function nudgeLevel(level: SourceLevel, by: number): SourceLevel {
  const i = SOURCE_LEVELS.findIndex((l) => l.value === level)
  return SOURCE_LEVELS[Math.min(SOURCE_LEVELS.length - 1, Math.max(0, i + by))].value
}

export const levelStep = (level: SourceLevel) => SOURCE_LEVELS.findIndex((l) => l.value === level) + 1

const STORED = new Set<string>(['aldrig', 'mindre', 'mere'])

export function cleanWeights(raw: unknown): SourceWeights {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string' && STORED.has(v))) as SourceWeights
}

export function levelOf(weights: SourceWeights, host: string): SourceLevel {
  return weights[host] ?? 'normal'
}

export function withLevel(weights: SourceWeights, host: string, level: SourceLevel): SourceWeights {
  const rest = Object.fromEntries(Object.entries(weights).filter(([h]) => h !== host)) as SourceWeights
  return level === 'normal' ? rest : { ...rest, [host]: level }
}

export function weightsKey(weights: SourceWeights): string {
  return Object.keys(weights).sort().map((h) => `${h}=${weights[h]}`).join('|')
}

export const OTHER_MIN = 2

/** Sources whose share reads "under 1 %" with every source at Normal; the household's own recipes always keep their own row. */
export function otherSources(sources: readonly { host: string; recipes: number }[]): string[] {
  const shares = sourceShares(sources, () => 'normal')
  const small = sources.filter((x) => x.host !== OWN_SOURCE && Math.round((shares.get(x.host) ?? 0) * 100) < 1).map((x) => x.host)
  return small.length >= OTHER_MIN ? small : []
}

/** The level most of the hosts are at, Normal on a tie. */
export function groupLevel(weights: SourceWeights, hosts: readonly string[]): SourceLevel {
  const count = new Map<SourceLevel, number>()
  for (const h of hosts) count.set(levelOf(weights, h), (count.get(levelOf(weights, h)) ?? 0) + 1)
  let best: SourceLevel = 'normal'
  for (const [level, n] of count) if (n > (count.get(best) ?? 0)) best = level
  return best
}

export function withLevels(weights: SourceWeights, hosts: readonly string[], level: SourceLevel): SourceWeights {
  return hosts.reduce((w, h) => withLevel(w, h, level), weights)
}
