import { describe, expect, it } from 'vitest'
import { editsSince, snapshot, type Day, type Dish } from '../supabase/functions/chat/logic'

const dish = (id: string): Dish => ({ id, name: `Ret ${id}`, host: 'nemlig.com', minutes: 30, proteins: [], vegetarian: false, vegan: false })
const plan = (): Day[] => [
  { day: 1, locked: true, main: dish('a'), side: null },
  { day: 2, locked: false, main: dish('b'), side: dish('s1') },
  { day: 3, locked: false, main: dish('c'), side: null },
]

describe('editsSince', () => {
  it('reports nothing when the plan is as Claude left it', () => {
    expect(editsSince(snapshot(plan()), plan())).toEqual([])
  })
  it('reports dishes the user moved and pins they changed', () => {
    const [d1, d2, d3] = plan()
    const now: Day[] = [
      { ...d2, day: 1 },
      { ...d3, day: 2, locked: true },
      { ...d1, day: 3 },
    ]
    expect(editsSince(snapshot(plan()), now)).toEqual([
      'Ret b er flyttet fra dag 2 til dag 1.',
      'Ret c er flyttet fra dag 3 til dag 2.',
      'Ret c beholdes nu.',
      'Ret a er flyttet fra dag 1 til dag 3.',
    ])
  })
  it('reports swapped dishes and an added day', () => {
    const now = plan()
    now[2] = { ...now[2], main: dish('x') }
    now.push({ day: 4, locked: false, main: dish('y'), side: null })
    expect(editsSince(snapshot(plan()), now)).toEqual([
      'Planen har nu 4 dage, før 3.',
      'Dag 3: Ret x er sat ind i stedet for Ret c.',
      'Dag 4: Ret y er sat ind.',
    ])
  })
  it('reports a removed day', () => {
    expect(editsSince(snapshot(plan()), plan().slice(0, 2))).toEqual([
      'Planen har nu 2 dage, før 3.',
      'Ret c er fjernet sammen med dag 3.',
    ])
  })
})
