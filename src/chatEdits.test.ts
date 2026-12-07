import { describe, expect, it } from 'vitest'
import { editsSince, snapshot, type Day, type Dish } from '../supabase/functions/chat/logic'

const dish = (id: string): Dish => ({ id, name: `Ret ${id}`, host: 'nemlig.com', minutes: 30, proteins: [], vegetarian: false, vegan: false })
const plan = (): Day[] => [
  { date: '2026-12-08', day: 1, locked: true, main: dish('a'), side: null },
  { date: '2026-12-09', day: 2, locked: false, main: dish('b'), side: dish('s1') },
  { date: '2026-12-11', day: 3, locked: false, main: dish('c'), side: null },
]

describe('editsSince', () => {
  it('reports nothing when the plan is as Claude left it', () => {
    expect(editsSince(snapshot(plan()), plan())).toEqual([])
  })
  it('stores the date and the ordinal in the snapshot', () => {
    expect(snapshot(plan())[2]).toEqual({ date: '2026-12-11', day: 3, id: 'c', name: 'Ret c', locked: false })
  })
  it('reports dishes the user moved and pins they changed', () => {
    const [d1, d2, d3] = plan()
    const now: Day[] = [
      { ...d2, date: d1.date, day: 1 },
      { ...d3, date: d2.date, day: 2, locked: true },
      { ...d1, date: d3.date, day: 3 },
    ]
    expect(editsSince(snapshot(plan()), now)).toEqual([
      'Ret b er flyttet fra ons 9. dec til tir 8. dec.',
      'Ret c er flyttet fra fre 11. dec til ons 9. dec.',
      'Ret c beholdes nu.',
      'Ret a er flyttet fra tir 8. dec til fre 11. dec.',
    ])
  })
  it('reports swapped dishes and an added dinner', () => {
    const now = plan()
    now[2] = { ...now[2], main: dish('x') }
    now.push({ date: '2026-12-14', day: 4, locked: false, main: dish('y'), side: null })
    expect(editsSince(snapshot(plan()), now)).toEqual([
      'Planen har nu 4 middage, før 3.',
      'fre 11. dec: Ret x er sat ind i stedet for Ret c.',
      'man 14. dec: Ret y er sat ind.',
    ])
  })
  it('reports a removed dinner', () => {
    const now = plan()
    now.splice(1, 1)
    expect(editsSince(snapshot(plan()), now)).toEqual([
      'Planen har nu 2 middage, før 3.',
      'Ret b er fjernet sammen med middagen ons 9. dec.',
    ])
  })
  it('gives up on snapshots saved before plans had dates', () => {
    const old = [{ day: 1, id: 'a', name: 'Ret a', locked: true }, { day: 2, id: 'b', name: 'Ret b', locked: false }]
    expect(editsSince(old, plan())).toBeNull()
    expect(editsSince({ nope: true }, plan())).toBeNull()
    expect(editsSince([null], plan())).toBeNull()
  })
})
