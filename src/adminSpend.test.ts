import { describe, expect, it } from 'vitest'
import { krOf, spendRows, usdOf } from './adminSpend'

describe('spendRows', () => {
  it('lists every feature in order, at zero when it has spent nothing, with the total last', () => {
    const { features, total } = spendRows([
      { feature: 'photo', today_usd: 0.12, week_usd: 0.5, month_usd: 1, all_usd: 2 },
      { feature: 'sous', today_usd: 0.03, week_usd: 0.2, month_usd: 0.9, all_usd: 4.5 },
    ])
    expect(features.map((f) => f.label)).toEqual(['Sous', 'Fra billede', 'Tagging'])
    expect(features[2].usd).toEqual({ today_usd: 0, week_usd: 0, month_usd: 0, all_usd: 0 })
    expect(total.usd.all_usd).toBeCloseTo(6.5)
    expect(total.usd.today_usd).toBeCloseTo(0.15)
  })

  it('shows kroner, whole from 10 kr, and dollars', () => {
    expect(krOf(1)).toBe('6,50 kr')
    expect(krOf(1.9025)).toBe('12 kr')
    expect(krOf(1000)).toBe('6.500 kr')
    expect(usdOf(0.046)).toBe('$0,05')
  })
})
