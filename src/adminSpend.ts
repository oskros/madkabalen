import type { LlmSpend } from './api'
import { DKK_PER_USD } from './adminTagging'

export const PERIODS = [
  { key: 'today_usd', label: 'I dag' },
  { key: 'week_usd', label: 'Uge' },
  { key: 'month_usd', label: 'Måned' },
  { key: 'all_usd', label: 'Alt' },
] as const
export type Period = (typeof PERIODS)[number]['key']

const FEATURES: { feature: LlmSpend['feature']; label: string }[] = [
  { feature: 'sous', label: 'Sous' },
  { feature: 'photo', label: 'Fra billede' },
  { feature: 'tagging', label: 'Tagging' },
]

export type SpendRow = { label: string; usd: Record<Period, number> }

const zero = (): Record<Period, number> => ({ today_usd: 0, week_usd: 0, month_usd: 0, all_usd: 0 })

/** One row per feature in a fixed order, a feature with no spend yet at zero, and the total last. */
export function spendRows(rows: LlmSpend[]): { features: SpendRow[]; total: SpendRow } {
  const features = FEATURES.map(({ feature, label }) => {
    const r = rows.find((x) => x.feature === feature)
    const usd = zero()
    for (const { key } of PERIODS) usd[key] = r ? r[key] : 0
    return { label, usd }
  })
  const total = { label: 'I alt', usd: zero() }
  for (const f of features) for (const { key } of PERIODS) total.usd[key] += f.usd[key]
  return { features, total }
}

const number = (n: number) => n.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const krOf = (usd: number) => `${number(usd * DKK_PER_USD)} kr`
export const usdOf = (usd: number) => '$' + number(usd)
