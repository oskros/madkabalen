import { fromDayNo } from './dates'
import { describe, expect, it } from 'vitest'
import { dietDays, clampDiet, spreadDays } from '../supabase/functions/_shared/diet'
import { addSides, emptyDinner, emptyDinners, fillPlan, missingIncludes, replaceRetired, reshuffleDay, reshufflePart, planDiets, seasonInPlan } from './planner'
import { listedUnder } from './seasonGroups'
import { PROTEIN_PER_WEEK } from '../supabase/functions/_shared/variety'
import { seasonMonth } from '../supabase/functions/_shared/planning'
import { retiredCountText, retiredDismissKey, retiredParts, retiredText, withoutRetired } from './retired'
import type { Pools, Recipe } from './types'
import { composedPools } from './testFixtures'

let n = 0
function r(p: Partial<Recipe>): Recipe {
  n++
  return {
    id: p.id ?? `r${n}`, name: p.name ?? `Ret ${n}`, source_url: null, active_minutes: 30, passive_minutes: null,
    tags: [], dish_type: [], needs_side: false, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [],
    season_hits: [], rating: null, ...p,
  }
}

const settings = { days: 5, limits: {} as Record<string, number>, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] as string[] }

describe('diet days', () => {
  const week = [1, 2, 3, 4, 5]
  const none = { vegDays: 0, veganDays: 0, pescDays: 0 }

  it('spreads diet days through the week', () => {
    expect(spreadDays(week, 2)).toEqual([2, 4])
    expect(spreadDays(week, 1)).toEqual([3])
    expect(spreadDays([1, 2, 3], 5)).toEqual([1, 2, 3])
    expect([...dietDays(5, { ...none, vegDays: 2 }).keys()].sort()).toEqual([2, 4])
  })

  it('gives each kind its own days without repeating a kind next to itself', () => {
    const d = dietDays(7, { vegDays: 2, veganDays: 1, pescDays: 2 })
    const kinds = [...d.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])
    expect(kinds.filter((k) => k === 'veg')).toHaveLength(2)
    expect(kinds.filter((k) => k === 'pesc')).toHaveLength(2)
    expect(kinds.filter((k) => k === 'vegan')).toHaveLength(1)
    for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1])
    expect(dietDays(7, { vegDays: 2, veganDays: 1, pescDays: 2 })).toEqual(d)
  })

  it('counts a kept dish that matches toward its quota', () => {
    const fish = { vegan: false, vegetarian: false, pescetarian: true }
    const d = dietDays(5, { ...none, pescDays: 1, vegDays: 1 }, [{ day: 1, dish: fish }])
    expect(d.get(1)).toBe('pesc')
    expect([...d.values()].filter((k) => k === 'pesc')).toHaveLength(1)
    expect([...d.values()].filter((k) => k === 'veg')).toHaveLength(1)
    const meat = { vegan: false, vegetarian: false, pescetarian: false }
    expect(dietDays(5, { ...none, vegDays: 1 }, [{ day: 3, dish: meat }]).has(3)).toBe(false)
  })

  it('lets a dish that fits only one rule claim it before a more flexible dish', () => {
    const vegan = { vegan: true, vegetarian: true, pescetarian: false }
    const veg = { vegan: false, vegetarian: true, pescetarian: false }
    const d = dietDays(2, { ...none, vegDays: 1, veganDays: 1 }, [{ day: 1, dish: vegan }, { day: 2, dish: veg }])
    expect(d.get(1)).toBe('vegan')
    expect(d.get(2)).toBe('veg')
  })

  it('trims vegan, then pescetarian, then vegetarian when days shrink', () => {
    expect(clampDiet({ vegDays: 2, veganDays: 2, pescDays: 2 }, 5)).toEqual({ vegDays: 2, veganDays: 1, pescDays: 2 })
    expect(clampDiet({ vegDays: 2, veganDays: 2, pescDays: 2 }, 2)).toEqual({ vegDays: 2, veganDays: 0, pescDays: 0 })
    expect(clampDiet({ vegDays: 3, veganDays: 0, pescDays: 0 }, 1)).toEqual({ vegDays: 1, veganDays: 0, pescDays: 0 })
  })
})

describe('fillPlan', () => {
  it('serves a recently cooked main only when nothing else fits', () => {
    const [recent, fresh] = [r({ id: 'recent', heroes: ['a'] }), r({ id: 'fresh', heroes: ['b'] })]
    const pools = composedPools({ mains: [recent, fresh], veg: [], sides: [] })
    expect(fillPlan(emptyDinners(1), pools, { ...settings, days: 1 }, new Set(['recent']))[0].main?.id).toBe('fresh')
    expect(fillPlan(emptyDinners(2), pools, { ...settings, days: 2 }, new Set(['recent'])).map((s) => s.main?.id)).toEqual(['fresh', 'recent'])
  })

  it('leaves an evening empty only when no dish fits, not even a recent one over the time limit', () => {
    const slow = r({ id: 'slow', active_minutes: 60 })
    const pools = composedPools({ mains: [slow], veg: [], sides: [] })
    const limited = { ...settings, days: 1, limits: { [fromDayNo(1)]: 30 } }
    expect(fillPlan(emptyDinners(1), pools, limited, new Set())[0].main?.id).toBe('slow')
    expect(fillPlan(emptyDinners(1), pools, limited, new Set(['slow']))[0].main?.id).toBe('slow')
    const planned = fillPlan(emptyDinners(1), pools, limited, new Set())
    expect(reshuffleDay(planned, 1, pools, limited, new Set(['slow']))[0].main).toBeNull()
  })

  it('never swaps a main for itself, even when it is all that fits', () => {
    const only = r({ id: 'only', heroes: ['a'] })
    const dinners = [{ day: 1, date: fromDayNo(1), main: only, side: null, kept: false }]
    expect(reshufflePart(dinners, 1, 'main', composedPools({ mains: [only], veg: [], sides: [] }), { ...settings, days: 1 }, new Set())).toBe(dinners)
  })

  it('avoids repeating a main ingredient across the week when it can', () => {
    const mains = [
      r({ heroes: ['fennikel'] }), r({ heroes: ['fennikel', 'laks'] }), r({ heroes: ['rødbede'] }),
      r({ heroes: ['porre'] }), r({ heroes: ['squash'] }), r({ heroes: ['grønkål'] }),
    ]
    const plan = fillPlan(emptyDinners(5), composedPools({ mains, veg: [], sides: [] }), settings)
    const heroes = plan.flatMap((s) => s.main!.heroes)
    expect(new Set(heroes).size).toBe(heroes.length)
  })

  it('puts vegetarian dishes on the vegetarian days', () => {
    const mains = Array.from({ length: 8 }, (_, i) => r({ heroes: [`m${i}`], proteins: [`p${i}`] }))
    const veg = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, heroes: [`v${i}`] }))
    const plan = fillPlan(emptyDinners(5), composedPools({ mains, veg, sides: [] }), { ...settings, vegDays: 2 })
    expect(plan.filter((s) => s.main?.is_vegetarian).map((s) => s.day)).toEqual([2, 4])
  })

  it('keeps locked days and adds a side when the main needs one', () => {
    const locked = r({ id: 'keep', heroes: ['x'] })
    const dinners = emptyDinners(2)
    dinners[0] = { day: 1, date: fromDayNo(1), main: locked, side: null, kept: true }
    const pools: Pools = composedPools({
      mains: [r({ needs_side: true, heroes: ['y'] })],
      veg: [],
      sides: [r({ heroes: ['x'] }), r({ id: 'side-ok', heroes: ['z'] })],
    })
    const plan = fillPlan(dinners, pools, { ...settings, days: 2 })
    expect(plan[0].main?.id).toBe('keep')
    expect(plan[1].side?.id).toBe('side-ok')
  })

  it('gives no side to a main that needs none', () => {
    const mains = [r({ heroes: ['a'] }), r({ heroes: ['b'] })]
    const sides = [r({ heroes: ['c'] }), r({ heroes: ['d'] })]
    const pools: Pools = composedPools({ mains, veg: [], sides })
    expect(fillPlan(emptyDinners(2), pools, { ...settings, days: 2 }).every((s) => s.side === null)).toBe(true)
  })
})

describe('reshuffleDay', () => {
  it('gives a different dish and leaves the other days alone', () => {
    const mains = Array.from({ length: 6 }, (_, i) => r({ heroes: [`h${i}`] }))
    const pools = composedPools({ mains, veg: [], sides: [] })
    const plan = fillPlan(emptyDinners(3), pools, { ...settings, days: 3 })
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
  const pools: Pools = composedPools({ mains, veg: [], sides })
  const dinners = [{ day: 1, date: fromDayNo(1), main: mains[0], side: sides[0], kept: false }]
  const one = { ...settings, days: 1 }

  it('swaps only the side and keeps the main', () => {
    const next = reshufflePart(dinners, 1, 'side', pools, one, new Set())
    expect(next[0].main?.id).toBe('m1')
    expect(next[0].side?.id).toBe('s2')
  })

  it('picks the side again for a new main', () => {
    const next = reshufflePart(dinners, 1, 'main', pools, one, new Set(['s1']))
    expect(next[0].main?.id).toBe('m2')
    expect(next[0].side?.id).toBe('s2')
  })

  it('drops the side when the new main needs none', () => {
    const alone = r({ id: 'm3', needs_side: false, heroes: ['c'] })
    const next = reshufflePart(dinners, 1, 'main', composedPools({ ...pools, mains: [mains[0], alone] }), one, new Set())
    expect(next[0].main?.id).toBe('m3')
    expect(next[0].side).toBeNull()
  })

  it('returns the same dinners when nothing else fits', () => {
    expect(reshufflePart(dinners, 1, 'side', composedPools({ ...pools, sides: [sides[0]] }), one, new Set())).toBe(dinners)
  })

  it('replaces a meat side when the new main is vegetarian', () => {
    const veg = r({ id: 'v1', needs_side: true, is_vegetarian: true, heroes: ['c'] })
    const vegSide = r({ id: 'vs', is_vegetarian: true, heroes: ['z'] })
    const next = reshufflePart(dinners, 1, 'main', composedPools({ mains: [mains[0], veg], veg: [], sides: [...sides, vegSide] }), one, new Set())
    expect(next[0].main?.id).toBe('v1')
    expect(next[0].side?.id).toBe('vs')
  })
})

describe('hidden dishes', () => {
  const mains = [r({ id: 'm1', needs_side: true, heroes: ['a'], hidden: true, hidden_reason: 'source_gone' }), r({ id: 'm2', heroes: ['b'] }), r({ id: 'm3', heroes: ['c'] })]
  const sides = [r({ id: 's1', heroes: ['x'], hidden: true, hidden_reason: 'meal_kit' }), r({ id: 's2', heroes: ['y'] })]
  const dinners = [
    { day: 1, date: fromDayNo(1), main: mains[0], side: sides[0], kept: false },
    { day: 2, date: fromDayNo(2), main: mains[2], side: null, kept: true },
  ]
  const two = { ...settings, days: 2 }

  it('lists every hidden main and side with a calm reason', () => {
    expect(retiredParts(dinners).map((p) => [p.day, p.part])).toEqual([[1, 'main'], [1, 'side']])
    expect(retiredText(mains[0])).toBe('Fjernet hos kilden. Mangler mængder.')
    expect(retiredText(sides[0])).toBe('Kræver en måltidskasse.')
    expect(retiredText(r({ id: 'i1', hidden: true, hidden_reason: 'incomplete' }))).toBe('Mangler ingredienser eller fremgangsmåde.')
    expect(retiredText(mains[1])).toBeNull()
    expect(retiredCountText(1)).toBe('1 ret bør skiftes')
    expect(retiredCountText(2)).toBe('2 retter bør skiftes')
  })

  it('swaps every hidden part and leaves the rest of the week alone', () => {
    const pools: Pools = composedPools({ mains: [mains[1]], veg: [], sides: [sides[1]] })
    const next = replaceRetired(dinners, pools, two, new Set())
    expect(retiredParts(next)).toEqual([])
    expect(next[1]).toBe(dinners[1])
    expect(next[0].main?.id).toBe('m2')
  })

  it('unlocks a kept day when its hidden dish is swapped, and can swap one part alone', () => {
    const pools: Pools = composedPools({ mains: [mains[1]], veg: [], sides: [sides[1]], plated: [mains[0]] })
    const kept = [{ ...dinners[0], kept: true }, dinners[1]]
    const sideOnly = replaceRetired(kept, pools, two, new Set(), { day: 1, part: 'side' })
    expect(sideOnly[0].main?.id).toBe('m1')
    expect(sideOnly[0].side?.id).toBe('s2')
    expect(sideOnly[0].kept).toBe(false)
    expect(sideOnly[1].kept).toBe(true)
  })

  it('leaves hidden dishes off the shopping list', () => {
    const lines = [{ recipe_id: 'm1', raw: 'a' }, { recipe_id: 's1', raw: 'b' }, { recipe_id: 'm3', raw: 'c' }]
    expect(withoutRetired(lines, dinners).map((l) => l.recipe_id)).toEqual(['m3'])
  })

  it('remembers which hidden dishes were already pointed out', () => {
    const a = retiredDismissKey('2026-W49', retiredParts(dinners))
    expect(a).toBe(retiredDismissKey('2026-W49', retiredParts([...dinners].reverse())))
    expect(a).not.toBe(retiredDismissKey('2026-W49', retiredParts([dinners[0]]).slice(1)))
  })
})

describe('included ingredients', () => {
  const filler = () => Array.from({ length: 10 }, (_, i) => r({ heroes: [`f${i}`], ingredient_names: [`f${i}`, 'salt'] }))

  it('puts a dish using each included ingredient in the week, even as a minor ingredient', () => {
    const koriander = r({ id: 'kor', heroes: ['kylling'], ingredient_names: ['kylling', 'koriander'] })
    const kapers = r({ id: 'kap', heroes: ['laks'], ingredient_names: ['laks', 'kapers'] })
    const pools: Pools = composedPools({ mains: filler(), veg: [], sides: [], include: { koriander: { mains: [koriander] }, kapers: { mains: [kapers] } } })
    const plan = fillPlan(emptyDinners(5), pools, { ...settings, include: ['koriander', 'kapers'] })
    const ids = plan.map((s) => s.main?.id)
    expect(ids).toContain('kor')
    expect(ids).toContain('kap')
    expect(missingIncludes(plan, ['koriander', 'kapers'])).toEqual([])
    expect(plan.every((s) => s.main)).toBe(true)
  })

  it('counts a kept day that already uses the ingredient', () => {
    const kept = r({ id: 'keep', ingredient_names: ['rødkål'] })
    const dinners = emptyDinners(3)
    dinners[1] = { day: 2, date: fromDayNo(2), main: kept, side: null, kept: true }
    const other = r({ id: 'other', ingredient_names: ['rødkål'] })
    const pools: Pools = composedPools({ mains: filler(), veg: [], sides: [], include: { rødkål: { mains: [other] } } })
    const plan = fillPlan(dinners, pools, { ...settings, days: 3, include: ['rødkål'] })
    expect(plan.map((s) => s.main?.id)).not.toContain('other')
    expect(missingIncludes(plan, ['rødkål'])).toEqual([])
  })

  it('only puts a vegetarian include dish on a vegetarian day', () => {
    const meaty = r({ id: 'meaty', ingredient_names: ['porre', 'bacon'] })
    const veggie = r({ id: 'veggie', is_vegetarian: true, ingredient_names: ['porre'] })
    const pools: Pools = composedPools({ mains: filler(), veg: filler().map((x) => ({ ...x, is_vegetarian: true })), sides: [], include: { porre: { mains: [meaty, veggie] } } })
    const all = fillPlan(emptyDinners(2), pools, { ...settings, days: 2, vegDays: 2, include: ['porre'] })
    expect(all.find((s) => s.main?.id === 'meaty')).toBeUndefined()
    expect(all.find((s) => s.main?.id === 'veggie')).toBeDefined()
  })

  it('uses a side when no main with the ingredient fits', () => {
    const mains = filler().map((x) => ({ ...x, needs_side: true }))
    const side = r({ id: 'rk', ingredient_names: ['rødkål'] })
    const pools: Pools = composedPools({ mains, veg: [], sides: [side, r({ heroes: ['s'] })], include: { rødkål: { mains: [] } } })
    const plan = fillPlan(emptyDinners(3), pools, { ...settings, days: 3, include: ['rødkål'] })
    expect(plan.map((s) => s.side?.id)).toContain('rk')
  })

  it('reports an ingredient no recipe could carry and still fills the week', () => {
    const pools: Pools = composedPools({ mains: filler(), veg: [], sides: [], include: { safran: { mains: [] } } })
    const plan = fillPlan(emptyDinners(5), pools, { ...settings, include: ['safran'] })
    expect(plan.every((s) => s.main)).toBe(true)
    expect(missingIncludes(plan, ['safran'])).toEqual(['safran'])
  })

  it('keeps the ingredient when the day carrying it is reshuffled', () => {
    const a = r({ id: 'a', ingredient_names: ['fennikel'] })
    const b = r({ id: 'b', ingredient_names: ['fennikel'] })
    const pools: Pools = composedPools({ mains: filler(), veg: [], sides: [], include: { fennikel: { mains: [a, b] } } })
    const s3 = { ...settings, days: 3, include: ['fennikel'] }
    const plan = fillPlan(emptyDinners(3), pools, s3)
    const day = plan.find((s) => s.main?.id === 'a')!.day
    const after = reshuffleDay(plan, day, pools, s3, new Set(['a']))
    expect(after.find((s) => s.day === day)!.main!.id).toBe('b')
    const swapped = reshufflePart(after, day, 'main', pools, s3, new Set(['a', 'b']))
    expect(missingIncludes(swapped, ['fennikel'])).toEqual([])
  })
})

describe('fillPlan with diet days', () => {
  const meat = () => Array.from({ length: 10 }, (_, i) => r({ heroes: [`m${i}`], proteins: [`p${i}`] }))

  it('puts strictly pescetarian, vegan and vegetarian dishes on their days', () => {
    const veg = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, heroes: [`v${i}`] }))
    const vegan = Array.from({ length: 3 }, (_, i) => r({ is_vegetarian: true, is_vegan: true, heroes: [`g${i}`] }))
    const pesc = Array.from({ length: 3 }, (_, i) => r({ is_pescetarian: true, proteins: [`f${i}`], heroes: [`f${i}`] }))
    const pools: Pools = composedPools({ mains: meat(), veg, vegan, pesc, sides: [] })
    const s = { ...settings, days: 6, vegDays: 1, veganDays: 1, pescDays: 2 }
    const plan = fillPlan(emptyDinners(6), pools, s)
    const diets = planDiets(plan, s)
    expect(diets.size).toBe(4)
    for (const dinner of plan) {
      const d = diets.get(dinner.day)
      if (d === 'pesc') expect(dinner.main?.is_pescetarian).toBe(true)
      if (d === 'vegan') expect(dinner.main?.is_vegan).toBe(true)
      if (d === 'veg') expect(dinner.main?.is_vegetarian).toBe(true)
    }
  })

  it('keeps each day rule on its dish when a day is pinned', () => {
    const veg = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, heroes: [`v${i}`] }))
    const vegan = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, is_vegan: true, heroes: [`g${i}`] }))
    const pesc = Array.from({ length: 3 }, (_, i) => r({ is_pescetarian: true, proteins: [`f${i}`], heroes: [`f${i}`] }))
    const pools: Pools = composedPools({ mains: meat(), veg, vegan, pesc, sides: [] })
    const s = { ...settings, days: 5, vegDays: 2, veganDays: 2, pescDays: 1 }
    const plan = fillPlan(emptyDinners(5), pools, s)
    const before = planDiets(plan, s)
    for (const day of [1, 2, 3, 4, 5]) {
      const pinned = plan.map((dinner) => (dinner.day === day ? { ...dinner, kept: true } : dinner))
      expect(planDiets(pinned, s)).toEqual(before)
    }
  })

  it('gives a reshuffled day the rule the other dishes leave over', () => {
    const veg = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, heroes: [`v${i}`] }))
    const vegan = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, is_vegan: true, heroes: [`g${i}`] }))
    const pesc = Array.from({ length: 3 }, (_, i) => r({ is_pescetarian: true, proteins: [`f${i}`], heroes: [`f${i}`] }))
    const pools: Pools = composedPools({ mains: meat(), veg, vegan, pesc, sides: [] })
    const s = { ...settings, days: 5, vegDays: 2, veganDays: 2, pescDays: 1 }
    const plan = fillPlan(emptyDinners(5), pools, s)
    const fishDay = plan.find((dinner) => dinner.main?.is_pescetarian)!.day
    expect(planDiets(plan, s, fishDay).get(fishDay)).toBe('pesc')
    const next = reshuffleDay(plan, fishDay, pools, s, new Set())
    expect(next.find((dinner) => dinner.day === fishDay)!.main?.is_pescetarian).toBe(true)
  })

  it('does not count a vegetarian dish as pescetarian', () => {
    const veg = Array.from({ length: 4 }, (_, i) => r({ is_vegetarian: true, heroes: [`v${i}`] }))
    const plan = fillPlan(emptyDinners(1), composedPools({ mains: veg, veg, sides: [] }), { ...settings, days: 1, pescDays: 1 })
    expect(plan[0].main).toBeNull()
  })

  it('places an included ingredient on a diet day only with a dish that fits it', () => {
    const lentilMeat = r({ id: 'meaty', ingredient_names: ['linser', 'bacon'] })
    const lentilVegan = r({ id: 'vegan', is_vegetarian: true, is_vegan: true, ingredient_names: ['linser'] })
    const vegan = Array.from({ length: 3 }, (_, i) => r({ is_vegetarian: true, is_vegan: true, heroes: [`g${i}`] }))
    const pools: Pools = composedPools({ mains: meat(), veg: [], vegan, sides: [], include: { linser: { mains: [lentilMeat, lentilVegan] } } })
    const plan = fillPlan(emptyDinners(2), pools, { ...settings, days: 2, veganDays: 2, include: ['linser'] })
    expect(plan.map((s) => s.main?.id)).not.toContain('meaty')
    expect(plan.map((s) => s.main?.id)).toContain('vegan')
  })

  it('keeps the diet of a day when it is reshuffled', () => {
    const pesc = Array.from({ length: 4 }, (_, i) => r({ is_pescetarian: true, proteins: [`f${i}`], heroes: [`f${i}`] }))
    const pools: Pools = composedPools({ mains: meat(), veg: [], pesc, sides: [] })
    const s = { ...settings, days: 3, pescDays: 1 }
    const plan = fillPlan(emptyDinners(3), pools, s)
    const day = plan.find((x) => x.main?.is_pescetarian)!.day
    const after = reshuffleDay(plan, day, pools, s, new Set([plan[day - 1].main!.id]))
    expect(after[day - 1].main?.is_pescetarian).toBe(true)
    expect(after[day - 1].main?.id).not.toBe(plan[day - 1].main!.id)
  })
})

describe('diet labels follow the whole dinner', () => {
  const s = { ...settings, days: 2, vegDays: 1, veganDays: 1 }
  const dinnerOn = (day: number, main: Recipe, side: Recipe | null) => ({ day, date: fromDayNo(day), main, side, kept: false })

  it('keeps vegansk off a day whose side is not vegan, even when both mains are', () => {
    const pizza = r({ is_vegetarian: true, is_vegan: true })
    const mozzarella = r({ is_vegetarian: true, is_vegan: false })
    const curry = r({ is_vegetarian: true, is_vegan: true })
    const rice = r({ is_vegetarian: true, is_vegan: true })
    const diets = planDiets([dinnerOn(1, pizza, mozzarella), dinnerOn(2, curry, rice)], s)
    expect(diets.get(1)).toBe('veg')
    expect(diets.get(2)).toBe('vegan')
  })

  it('picks a new side by the label the day has without its old side', () => {
    const pizza = r({ is_vegetarian: true, is_vegan: true })
    const curry = r({ is_vegetarian: true, is_vegan: true })
    const mozzarella = r({ is_vegetarian: true, is_vegan: false })
    const rice = r({ is_vegetarian: true, is_vegan: true })
    const beans = r({ is_vegetarian: true, is_vegan: true })
    const pools: Pools = composedPools({ mains: [], veg: [], sides: [mozzarella, beans], plated: [pizza, curry] })
    const plan = [dinnerOn(1, pizza, mozzarella), dinnerOn(2, curry, rice)]
    expect(planDiets(plan, s).get(1)).toBe('veg')
    const next = reshufflePart(plan, 1, 'side', pools, s, new Set())
    expect(next[0].side?.id).toBe(beans.id)
    const diets = planDiets(next, s)
    for (const d of next) if (diets.get(d.day) === 'vegan') expect(d.side?.is_vegan).toBe(true)
  })
})

describe('addSides', () => {
  it('leaves fixed days alone', () => {
    const mains = Array.from({ length: 2 }, (_, i) => r({ heroes: [`m${i}`], needs_side: true }))
    const sides = Array.from({ length: 2 }, (_, i) => r({ heroes: [`s${i}`] }))
    const after = { ...settings, days: 2 }
    const plan = fillPlan(emptyDinners(2), composedPools({ mains, veg: [], sides: [] }), after)
    const next = addSides(plan, [1, 2], composedPools({ mains, veg: [], sides }), after, new Set(), [], (day) => day === 1)
    expect(next.map((d) => Boolean(d.side))).toEqual([false, true])
  })
})

describe('variety', () => {
  const kept = (day: number, main: Recipe, side: Recipe | null = null) => ({ day, date: fromDayNo(day), main, side, kept: true })
  const pick = (dinners: ReturnType<typeof kept>[], day: number, pools: Pools, s = settings) =>
    fillPlan([...dinners, emptyDinner(day)], pools, { ...s, days: dinners.length + 1 }).find((d) => d.day === day)!.main?.id

  it('weighs a second salmon dinner like a second cod dinner', () => {
    const before = [kept(1, r({ proteins: ['laks'], heroes: ['dild'] })), kept(2, r({ proteins: ['torsk'], heroes: ['torsk', 'porre'] }))]
    const salmon = r({ id: 'salmon', proteins: ['laks'] })
    const cod = r({ id: 'cod', proteins: ['torsk'], heroes: ['torsk'] })
    const dill = r({ id: 'dill', heroes: ['dild', 'kartoffel'] })
    expect(pick(before, 5, composedPools({ mains: [salmon, cod, dill], veg: [], sides: [] }))).toBe('dill')
    expect(pick(before, 5, composedPools({ mains: [salmon, cod], veg: [], sides: [] }))).toBe('salmon')
    expect(pick(before, 5, composedPools({ mains: [cod, salmon], veg: [], sides: [] }))).toBe('cod')
  })

  it('counts meat in a side', () => {
    const before = [kept(1, r({ heroes: ['ris'] }), r({ id: 'bacon-side', proteins: ['bacon'] }))]
    const bacon = r({ id: 'bacon', proteins: ['bacon'] })
    const rice = r({ id: 'rice', heroes: ['ris'] })
    expect(pick(before, 4, composedPools({ mains: [bacon, rice], veg: [], sides: [] }))).toBe('rice')
  })

  it('never serves the same main protein two evenings running when another fits', () => {
    const before = [kept(1, r({ main_protein: 'fish' }))]
    const pools = composedPools({ mains: [r({ id: 'fish', main_protein: 'fish' }), r({ id: 'pork', main_protein: 'pork' })], veg: [], sides: [] })
    expect(pick(before, 2, pools)).toBe('pork')
  })

  it(`serves at most ${PROTEIN_PER_WEEK} mains of one protein in a week when another fits`, () => {
    const before = [kept(1, r({ main_protein: 'pork' })), kept(3, r({ main_protein: 'pork' }))]
    const pools = composedPools({ mains: [r({ id: 'pork', main_protein: 'pork' }), r({ id: 'fish', main_protein: 'fish' })], veg: [], sides: [] })
    expect(pick(before, 5, pools)).toBe('fish')
    expect(pick(before, 10, pools)).toBe('pork')
  })

  it('repeats a protein rather than leave the evening empty', () => {
    const before = [kept(1, r({ main_protein: 'fish' }))]
    expect(pick(before, 2, composedPools({ mains: [r({ id: 'fish', main_protein: 'fish' })], veg: [], sides: [] }))).toBe('fish')
  })

  it('lets a fish evening follow fish', () => {
    const fish = (p: Partial<Recipe>) => r({ main_protein: 'fish', is_pescetarian: true, ...p })
    const before = [kept(1, fish({ heroes: ['dild', 'fennikel'] }))]
    const pools = composedPools({ mains: [], veg: [], pesc: [fish({ id: 'alike', heroes: ['dild', 'fennikel'] }), fish({ id: 'other', heroes: ['porre'] })], sides: [] })
    expect(pick(before, 2, pools, { ...settings, pescDays: 2 })).toBe('other')
  })
})

describe('seasonMonth', () => {
  it('takes the month most evenings fall in, the earlier on a tie', () => {
    expect(seasonMonth(['2026-12-30', '2026-12-31', '2027-01-01'])).toBe(12)
    expect(seasonMonth(['2027-01-01', '2026-12-31', '2027-01-02'])).toBe(1)
    expect(seasonMonth(['2027-01-01', '2026-12-31'])).toBe(12)
    expect(seasonMonth(['2027-03-15'])).toBe(3)
  })
})

describe('season ingredients in the plan', () => {
  const season = [
    { name: 'beder', fresh: false, category: 'vegetable', members: ['rødbede', 'gulbede'] },
    { name: 'græskar', fresh: false, category: 'vegetable', members: ['butternutsquash', 'hokkaidogræskar'] },
    { name: 'grønkål', fresh: true, category: 'vegetable', members: ['grønkål'] },
  ]
  const plan = (...hits: string[][]) => hits.map((h, i) => ({ ...emptyDinner(i + 1), main: r({ season_hits: h }) }))

  it('names them as the season list does, once each', () => {
    const dinners = plan(['rødbede', 'grønkål'], ['butternutsquash', 'gulbede'])
    dinners[0].side = r({ season_hits: ['hokkaidogræskar'] })
    expect(seasonInPlan(dinners, listedUnder(season))).toEqual(['beder', 'græskar', 'grønkål'])
  })

  it('leaves out names the season list does not show', () => {
    expect(seasonInPlan(plan(['rodfrugt'], ['grønkål']), listedUnder(season))).toEqual(['grønkål'])
    expect(seasonInPlan(plan(['rodfrugt']), listedUnder(season))).toEqual([])
  })

  it('keeps the plan names when the season list has no groups', () => {
    expect(seasonInPlan(plan(['rødbede'], ['rødbede']), listedUnder([]))).toEqual(['rødbede'])
  })
})

describe('dish types two evenings running never share', () => {
  const spaced = new Set(['suppe'])
  const porre = () => r({ id: 'nem-kartoffel-porre-suppe', dish_type: ['suppe'], heroes: [] })
  const appelsin = () => r({ id: 'kartoffelsuppe-med-appelsin', dish_type: ['suppe'], heroes: ['appelsin'] })
  const others = () => [r({ heroes: ['a'] }), r({ heroes: ['b'] }), r({ heroes: ['c'] })]
  const three = { ...settings, days: 3 }
  const soupDays = (plan: { day: number; main: Recipe | null }[]) => plan.filter((s) => s.main?.dish_type?.includes('suppe')).map((s) => s.day)

  it('put the two potato soups on evenings running before the rule', () => {
    const plan = fillPlan(emptyDinners(3), composedPools({ mains: [porre(), appelsin(), ...others()], veg: [], sides: [] }), three)
    expect(soupDays(plan)).toEqual([1, 2])
  })

  it('keeps soups apart when a plan is filled and on Byt alle', () => {
    const pools = { ...composedPools({ mains: [porre(), appelsin(), ...others()], veg: [], sides: [] }), spaced }
    expect(soupDays(fillPlan(emptyDinners(3), pools, three))).toEqual([1, 3])
    const kept = emptyDinners(3)
    kept[0] = { ...kept[0], main: porre(), kept: true }
    expect(soupDays(fillPlan(kept, pools, three))).toEqual([1, 3])
  })

  it('swaps to a dish that is no soup beside a soup on Byt', () => {
    const pools = { ...composedPools({ mains: [porre(), appelsin(), ...others()], veg: [], sides: [] }), spaced }
    const plan = [{ ...emptyDinner(1), main: porre() }, { ...emptyDinner(2), main: r({ heroes: ['x'] }) }]
    expect(reshuffleDay(plan, 2, pools, { ...settings, days: 2 }, new Set())[1].main?.id).not.toBe('kartoffelsuppe-med-appelsin')
    expect(reshufflePart(plan, 2, 'main', pools, { ...settings, days: 2 }, new Set())[1].main?.id).not.toBe('kartoffelsuppe-med-appelsin')
  })

  it('counts a soup on the plan before', () => {
    const pools = { ...composedPools({ mains: [appelsin(), ...others()], veg: [], sides: [] }), spaced }
    const context = [{ ...emptyDinner(0), main: porre() }]
    expect(fillPlan(emptyDinners(1), pools, { ...settings, days: 1 }, new Set(), context)[0].main?.id).not.toBe('kartoffelsuppe-med-appelsin')
  })

  it('spaces every listed type on its own: pizza after pizza, but soup after pizza', () => {
    const all = new Set(['suppe', 'pizza'])
    const pizza = (id: string, hero: string) => r({ id, dish_type: ['pizza'], heroes: [hero] })
    const pools = { ...composedPools({ mains: [pizza('p1', 'x'), pizza('p2', 'y'), porre(), ...others()], veg: [], sides: [] }), spaced: all }
    const plan = fillPlan(emptyDinners(3), pools, three)
    expect(plan.map((s) => s.main?.id)).toEqual(['p1', 'nem-kartoffel-porre-suppe', 'p2'])
  })

  it('lets soups run when nothing else fits', () => {
    const pools = { ...composedPools({ mains: [porre(), appelsin()], veg: [], sides: [] }), spaced }
    expect(soupDays(fillPlan(emptyDinners(2), pools, { ...settings, days: 2 }))).toEqual([1, 2])
  })
})
