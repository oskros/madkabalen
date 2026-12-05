import { describe, expect, it } from 'vitest'
import { emptySlots, fillPlan, missingIncludes, reshuffleDay, reshufflePart, vegDayNumbers } from './planner'
import type { Pools, Recipe } from './types'

let n = 0
function r(p: Partial<Recipe>): Recipe {
  n++
  return {
    id: p.id ?? `r${n}`, name: p.name ?? `Ret ${n}`, source_url: null, active_minutes: 30, passive_minutes: null,
    tags: [], dish_type: [], needs_side: false, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [],
    season_hits: [], rating: null, ...p,
  }
}

const settings = { days: 5, maxMinutes: 45, vegDays: 0, avoid: [], include: [] as string[] }

describe('vegDayNumbers', () => {
  it('spreads vegetarian days through the week', () => {
    expect([...vegDayNumbers(5, 2)]).toEqual([2, 4])
    expect([...vegDayNumbers(5, 1)]).toEqual([3])
    expect(vegDayNumbers(3, 5).size).toBe(3)
  })
})

describe('fillPlan', () => {
  it('never serves the same protein two nights in a row', () => {
    const mains = [
      r({ proteins: ['kylling'], heroes: ['a'] }), r({ proteins: ['kylling'], heroes: ['b'] }),
      r({ proteins: ['kylling'], heroes: ['c'] }), r({ proteins: ['laks'], heroes: ['d'] }),
      r({ proteins: ['oksekød'], heroes: ['e'] }), r({ proteins: ['laks'], heroes: ['f'] }),
    ]
    const plan = fillPlan(emptySlots(5), { mains, veg: [], sides: [] }, settings)
    for (let i = 1; i < plan.length; i++) {
      const a = plan[i - 1].main?.proteins ?? []
      const b = plan[i].main?.proteins ?? []
      expect(a.filter((x) => b.includes(x))).toEqual([])
    }
  })

  it('avoids repeating a main ingredient across the week when it can', () => {
    const mains = [
      r({ heroes: ['fennikel'] }), r({ heroes: ['fennikel', 'laks'] }), r({ heroes: ['rødbede'] }),
      r({ heroes: ['porre'] }), r({ heroes: ['squash'] }), r({ heroes: ['grønkål'] }),
    ]
    const plan = fillPlan(emptySlots(5), { mains, veg: [], sides: [] }, settings)
    const heroes = plan.flatMap((s) => s.main!.heroes)
    expect(new Set(heroes).size).toBe(heroes.length)
  })

  it('puts vegetarian dishes on the vegetarian days', () => {
    const mains = Array.from({ length: 8 }, (_, i) => r({ heroes: [`m${i}`], proteins: [`p${i}`] }))
    const veg = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, heroes: [`v${i}`] }))
    const plan = fillPlan(emptySlots(5), { mains, veg, sides: [] }, { ...settings, vegDays: 2 })
    expect(plan.filter((s) => s.main?.is_vegetarian).map((s) => s.day)).toEqual([2, 4])
  })

  it('keeps locked days and adds a side when the main needs one', () => {
    const locked = r({ id: 'keep', heroes: ['x'] })
    const slots = emptySlots(2)
    slots[0] = { day: 1, main: locked, side: null, locked: true }
    const pools: Pools = {
      mains: [r({ needs_side: true, heroes: ['y'] })],
      veg: [],
      sides: [r({ heroes: ['x'] }), r({ id: 'side-ok', heroes: ['z'] })],
    }
    const plan = fillPlan(slots, pools, { ...settings, days: 2 })
    expect(plan[0].main?.id).toBe('keep')
    expect(plan[1].side?.id).toBe('side-ok')
  })
})

describe('reshuffleDay', () => {
  it('gives a different dish and leaves the other days alone', () => {
    const mains = Array.from({ length: 6 }, (_, i) => r({ heroes: [`h${i}`] }))
    const pools = { mains, veg: [], sides: [] }
    const plan = fillPlan(emptySlots(3), pools, { ...settings, days: 3 })
    const before = plan[1].main!.id
    const after = reshuffleDay(plan, 2, pools, { ...settings, days: 3 }, new Set([before]))
    expect(after[1].main!.id).not.toBe(before)
    expect(after[0].main!.id).toBe(plan[0].main!.id)
    expect(after[2].main!.id).toBe(plan[2].main!.id)
  })
})

describe('reshufflePart', () => {
  const mains = [r({ id: 'm1', needs_side: true, heroes: ['a'] }), r({ id: 'm2', needs_side: true, heroes: ['b'] })]
  const sides = [r({ id: 's1', heroes: ['x'] }), r({ id: 's2', heroes: ['y'] })]
  const pools: Pools = { mains, veg: [], sides }
  const slots = [{ day: 1, main: mains[0], side: sides[0], locked: false }]
  const one = { ...settings, days: 1 }

  it('swaps only the side and keeps the main', () => {
    const next = reshufflePart(slots, 1, 'side', pools, one, new Set())
    expect(next[0].main?.id).toBe('m1')
    expect(next[0].side?.id).toBe('s2')
  })

  it('swaps only the main and keeps the side', () => {
    const next = reshufflePart(slots, 1, 'main', pools, one, new Set())
    expect(next[0].main?.id).toBe('m2')
    expect(next[0].side?.id).toBe('s1')
  })

  it('returns the same slots when nothing else fits', () => {
    expect(reshufflePart(slots, 1, 'side', { ...pools, sides: [sides[0]] }, one, new Set())).toBe(slots)
  })
})

describe('included ingredients', () => {
  const filler = () => Array.from({ length: 10 }, (_, i) => r({ heroes: [`f${i}`], ingredient_names: [`f${i}`, 'salt'] }))

  it('puts a dish using each included ingredient in the week, even as a minor ingredient', () => {
    const koriander = r({ id: 'kor', heroes: ['kylling'], ingredient_names: ['kylling', 'koriander'] })
    const kapers = r({ id: 'kap', heroes: ['laks'], ingredient_names: ['laks', 'kapers'] })
    const pools: Pools = { mains: filler(), veg: [], sides: [], include: { koriander: { mains: [koriander], sides: [] }, kapers: { mains: [kapers], sides: [] } } }
    const plan = fillPlan(emptySlots(5), pools, { ...settings, include: ['koriander', 'kapers'] })
    const ids = plan.map((s) => s.main?.id)
    expect(ids).toContain('kor')
    expect(ids).toContain('kap')
    expect(missingIncludes(plan, ['koriander', 'kapers'])).toEqual([])
    expect(plan.every((s) => s.main)).toBe(true)
  })

  it('counts a kept day that already uses the ingredient', () => {
    const kept = r({ id: 'keep', ingredient_names: ['rødkål'] })
    const slots = emptySlots(3)
    slots[1] = { day: 2, main: kept, side: null, locked: true }
    const other = r({ id: 'other', ingredient_names: ['rødkål'] })
    const pools: Pools = { mains: filler(), veg: [], sides: [], include: { rødkål: { mains: [other], sides: [] } } }
    const plan = fillPlan(slots, pools, { ...settings, days: 3, include: ['rødkål'] })
    expect(plan.map((s) => s.main?.id)).not.toContain('other')
    expect(missingIncludes(plan, ['rødkål'])).toEqual([])
  })

  it('only puts a vegetarian include dish on a vegetarian day', () => {
    const meaty = r({ id: 'meaty', ingredient_names: ['porre', 'bacon'] })
    const veggie = r({ id: 'veggie', is_vegetarian: true, ingredient_names: ['porre'] })
    const pools: Pools = { mains: filler(), veg: filler().map((x) => ({ ...x, is_vegetarian: true })), sides: [], include: { porre: { mains: [meaty, veggie], sides: [] } } }
    const all = fillPlan(emptySlots(2), pools, { ...settings, days: 2, vegDays: 2, include: ['porre'] })
    expect(all.find((s) => s.main?.id === 'meaty')).toBeUndefined()
    expect(all.find((s) => s.main?.id === 'veggie')).toBeDefined()
  })

  it('uses a side when no main with the ingredient fits', () => {
    const mains = filler().map((x) => ({ ...x, needs_side: true }))
    const side = r({ id: 'rk', ingredient_names: ['rødkål'] })
    const pools: Pools = { mains, veg: [], sides: [r({ heroes: ['s'] })], include: { rødkål: { mains: [], sides: [side] } } }
    const plan = fillPlan(emptySlots(3), pools, { ...settings, days: 3, include: ['rødkål'] })
    expect(plan.map((s) => s.side?.id)).toContain('rk')
  })

  it('reports an ingredient no recipe could carry and still fills the week', () => {
    const pools: Pools = { mains: filler(), veg: [], sides: [], include: { safran: { mains: [], sides: [] } } }
    const plan = fillPlan(emptySlots(5), pools, { ...settings, include: ['safran'] })
    expect(plan.every((s) => s.main)).toBe(true)
    expect(missingIncludes(plan, ['safran'])).toEqual(['safran'])
  })

  it('keeps the ingredient when the day carrying it is reshuffled', () => {
    const a = r({ id: 'a', ingredient_names: ['fennikel'] })
    const b = r({ id: 'b', ingredient_names: ['fennikel'] })
    const pools: Pools = { mains: filler(), veg: [], sides: [], include: { fennikel: { mains: [a, b], sides: [] } } }
    const s3 = { ...settings, days: 3, include: ['fennikel'] }
    const plan = fillPlan(emptySlots(3), pools, s3)
    const day = plan.find((s) => s.main?.id === 'a')!.day
    const after = reshuffleDay(plan, day, pools, s3, new Set(['a']))
    expect(after.find((s) => s.day === day)!.main!.id).toBe('b')
    const swapped = reshufflePart(after, day, 'main', pools, s3, new Set(['a', 'b']))
    expect(missingIncludes(swapped, ['fennikel'])).toEqual([])
  })
})
