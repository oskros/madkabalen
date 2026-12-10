import { describe, expect, it, vi } from 'vitest'
import { poolCache } from './poolCache'
import type { PlanSettings, Pools } from './types'

const settings = { days: 3, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] } as PlanSettings
const dates = ['2026-12-30', '2026-12-31', '2027-01-01']

function setup() {
  let draws = 0
  const load = vi.fn(async (): Promise<Pools> => ({ mains: [], veg: [], sides: [], draw: ++draws }) as Pools)
  return { load, get: poolCache(load) }
}

describe('poolCache', () => {
  it('reuses a draw for the same settings and month', async () => {
    const { load, get } = setup()
    const first = await get(settings, dates, [], 'cached', [])
    expect(await get(settings, dates, [], 'cached', [])).toBe(first)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('draws a new order with the same filters on a reshuffle', async () => {
    const { load, get } = setup()
    const first = await get(settings, dates, [], 'cached', ['seen'])
    const again = await get(settings, dates, [], 'redraw', ['seen'])
    expect(again).not.toBe(first)
    expect(load).toHaveBeenLastCalledWith(settings, [], 12)
    expect(await get(settings, dates, [], 'cached', [])).toBe(again)
  })

  it('leaves out the dishes seen on a fresh draw', async () => {
    const { load, get } = setup()
    await get(settings, dates, [], 'fresh', new Set(['a', 'b']))
    expect(load).toHaveBeenLastCalledWith(settings, ['a', 'b'], 12)
  })

  it('draws again for evenings in another month', async () => {
    const { load, get } = setup()
    await get(settings, dates, [], 'cached', [])
    await get(settings, ['2027-01-02'], [], 'cached', [])
    expect(load).toHaveBeenLastCalledWith(settings, [], 1)
    expect(load).toHaveBeenCalledTimes(2)
  })
})
