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
