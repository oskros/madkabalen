import { describe, expect, it } from 'vitest'
import { haveStep } from './grocery'
import { buildRows, haveAmountOf, haveLeft, havePatches, onList, reconcile, releasePending, type ListItem, type PlanLine } from './shoppingLists'
import { listItem } from './testFixtures'

const AT = '2027-01-02T10:00:00Z'
const cucumber = (over: Partial<ListItem> = {}) => listItem({ name: 'agurk', key: 'agurk', category: 'vegetable', plan_id: 'P', plan_date: '2027-01-03', qty: 2, unit: 'stk', ...over })
const rowOf = (...items: ListItem[]) => buildRows(items, true)[0]

describe('have amount', () => {
  it('offers the amount at home on a plan row counted in one unit', () => {
    expect(haveAmountOf(rowOf(cucumber()))).toEqual({ need: 2, have: 0, unit: 'stk', step: 1 })
    expect(haveAmountOf(rowOf(cucumber({ have_qty: 1 })))).toMatchObject({ need: 2, have: 1 })
    expect(haveAmountOf(rowOf(cucumber({ have_at: AT })))).toMatchObject({ have: 2 })
  })
  it('leaves typed lines, amounts in words and mixed units as they are', () => {
    expect(haveAmountOf(rowOf(cucumber({ plan_id: null })))).toBeNull()
    expect(haveAmountOf(rowOf(cucumber({ qty: null, amount_text: '1 stk + 200 g' })))).toBeNull()
    expect(haveAmountOf(rowOf(cucumber(), cucumber({ plan_id: 'Q', unit: 'g', qty: 300 })))).toBeNull()
  })
  it('shows what is left to buy beside what is at home', () => {
    expect(haveLeft(rowOf(cucumber({ have_qty: 1 })))).toEqual({ buy: '1 stk', have: '1' })
    expect(haveLeft(rowOf(cucumber()))).toBeNull()
    expect(haveLeft(rowOf(cucumber({ qty: 500, unit: 'g', have_qty: 150 })))).toEqual({ buy: '350 g', have: '150' })
  })
  it('counts in the steps of the unit', () => {
    expect(haveStep(2, 'stk')).toBe(1)
    expect(haveStep(1.5, null)).toBe(0.5)
    expect(haveStep(80, 'g')).toBe(10)
    expect(haveStep(400, 'g')).toBe(50)
    expect(haveStep(1200, 'g')).toBe(100)
    expect(haveStep(1.5, 'kg')).toBe(0.25)
    expect(haveStep(2, 'bundt')).toBe(0.5)
  })
  it('stores what is at home: part of it stays on the list, all of it is had', () => {
    const one = cucumber()
    expect(havePatches(rowOf(one), 1, AT)).toEqual([{ id: one.id, patch: { have_qty: 1, have_at: null } }])
    expect(havePatches(rowOf(one), 2, AT)).toEqual([{ id: one.id, patch: { have_qty: 2, have_at: AT } }])
    expect(havePatches(rowOf(one), 0, AT)).toEqual([{ id: one.id, patch: { have_qty: null, have_at: null } }])
    expect(onList({ ...one, have_qty: 1 })).toBe(true)
  })
  it('spreads it over two plans, the first dinner first', () => {
    const late = cucumber({ plan_id: 'Q', plan_date: '2027-01-08', qty: 1 })
    const early = cucumber({ qty: 2 })
    expect(havePatches(rowOf(late, early), 2.5, AT)).toEqual([
      { id: early.id, patch: { have_qty: 2, have_at: AT } },
      { id: late.id, patch: { have_qty: 0.5, have_at: null } },
    ])
  })
  it('buys more when the plan grows, and covers the line again when it shrinks', () => {
    const line = (qty: number, unit = 'stk'): PlanLine => ({ plan_id: 'P', plan_date: '2027-01-03', recipe_id: null, key: 'agurk', name: 'agurk', category: 'vegetable', qty, unit, amount_text: null, note: null })
    const half = cucumber({ have_qty: 1 })
    expect(reconcile('P', [line(3)], [half]).update[0].patch).toMatchObject({ qty: 3, have_at: null })
    const all = cucumber({ have_qty: 2, have_at: AT })
    expect(reconcile('P', [line(3)], [all]).update[0].patch).toMatchObject({ qty: 3, have_at: null })
    expect(reconcile('P', [line(1)], [half]).update[0].patch).toMatchObject({ qty: 1, have_at: expect.any(String) })
    expect(reconcile('P', [line(300, 'g')], [half]).update[0].patch).toMatchObject({ unit: 'g', have_qty: null, have_at: null })
    expect(haveLeft(rowOf(cucumber({ qty: 3, have_qty: 1 })))).toEqual({ buy: '2 stk', have: '1' })
  })
  it('keeps a partly answered line when the plan is unlocked', () => {
    const partly = cucumber({ pending: true, have_qty: 1 })
    expect(releasePending('P', [partly]).keep).toEqual([partly.id])
  })
})
