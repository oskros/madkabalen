import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

const { navWeeks } = await import('./Week')

const saved = (...weeks: string[]) => weeks.map((week) => ({ week, status: 'draft' as const }))

describe('navWeeks', () => {
  const now = '2026-W49'

  it('shows this week and next week when nothing is planned', () => {
    expect(navWeeks([], undefined, now)).toEqual(['2026-W49', '2026-W50'])
  })

  it('offers the first empty week after the last planned one', () => {
    expect(navWeeks(saved('2026-W50'), undefined, now)).toEqual(['2026-W49', '2026-W50', '2026-W51'])
    expect(navWeeks(saved('2026-W50', '2026-W51', '2026-W52'), undefined, now)).toEqual(['2026-W49', '2026-W50', '2026-W51', '2026-W52', '2026-W53'])
  })

  it('crosses the year boundary', () => {
    expect(navWeeks(saved('2026-W50', '2026-W51', '2026-W52', '2026-W53'), undefined, now).at(-1)).toBe('2027-W01')
  })

  it('keeps past weeks only when they have a plan', () => {
    expect(navWeeks(saved('2026-W40'), undefined, now)).toEqual(['2026-W40', '2026-W49', '2026-W50'])
  })

  it('stops twelve weeks ahead', () => {
    const plans = saved(...Array.from({ length: 12 }, (_, i) => `2026-W${49 + i}`).filter((w) => w <= '2026-W53'), '2027-W01', '2027-W02', '2027-W03', '2027-W04', '2027-W05', '2027-W06', '2027-W07')
    expect(navWeeks(plans, undefined, now).at(-1)).toBe('2027-W08')
    expect(navWeeks(saved('2027-W08'), undefined, now).at(-1)).toBe('2027-W08')
  })

  it('keeps the selected empty future week in the strip', () => {
    expect(navWeeks([], '2027-W02', now)).toEqual(['2026-W49', '2026-W50', '2027-W02'])
  })
})
