import { describe, expect, it } from 'vitest'
import { buildList } from './grocery'
import { piecesAmount, stapleAmount, staplesKcal } from './staples'
import { partGrams, pieceCount, stapleKcalAt, type Piece, type StaplePart } from '../supabase/functions/_shared/staples'
import { line } from './testFixtures'

const piece = (g: number, one: string, many: string, step = 1, round: Piece['round'] = 'nearest'): Piece => ({ g, step, round, one, many })
const part = (ingredient: string, grams: number, kcal: number, p: Piece | null = null): StaplePart => ({ ingredient, grams, kcal, piece: p })

const STICKS = [
  part('gulerod', 30, 9.14, piece(75, 'gulerod', 'gulerødder')),
  part('agurk', 30, 3.44, piece(300, 'agurk', 'agurker', 0.5)),
  part('rød peberfrugt', 20, 5.33, piece(200, 'rød peberfrugt', 'røde peberfrugter')),
]
const RAAKOST = [
  part('gulerod', 255, 77.7, piece(170, 'stor gulerod', 'store gulerødder')),
  part('æble', 45, 22.4, piece(125, 'æble', 'æbler')),
  part('citronsaft', 5, 1.1),
  part('rosiner', 5, 16.9),
]
const SALAD = [part('hjertesalat', 47.5, 4.25, piece(95, 'hjertesalat', 'hjertesalater')), part('cherrytomat', 50, 10.2, piece(15, 'cherrytomat', 'cherrytomater', 5, 'up')), part('olivenolie', 7, 63)]

const texts = (parts: StaplePart[], n: number) => parts.filter((p) => p.piece).map((p) => Object.values(piecesAmount(p, n)!).join(' '))

describe('staple pieces', () => {
  it('rounds to the nearest step, at least one', () => {
    expect(texts(STICKS, 1)).toEqual(['1 gulerod', '½ agurk', '1 rød peberfrugt'])
    expect(texts(STICKS, 3)).toEqual(['1 gulerod', '½ agurk', '1 rød peberfrugt'])
    expect(texts(STICKS, 4)).toEqual(['2 gulerødder', '½ agurk', '1 rød peberfrugt'])
    expect(texts(STICKS, 6)).toEqual(['2 gulerødder', '½ agurk', '1 rød peberfrugt'])
    expect(texts(STICKS, 10)).toEqual(['4 gulerødder', '1 agurk', '1 rød peberfrugt'])
    expect(texts(STICKS, 15)).toEqual(['6 gulerødder', '1½ agurker', '2 røde peberfrugter'])
    expect(texts(RAAKOST, 4)).toEqual(['6 store gulerødder', '1 æble'])
    expect(pieceCount(0.1, STICKS[0].piece!)).toBe(1)
  })

  it('gives half a lettuce heart a person and rounds cherry tomatoes up to the next five', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => texts(SALAD, n))).toEqual([
      ['1 hjertesalat', '5 cherrytomater'], ['1 hjertesalat', '10 cherrytomater'], ['2 hjertesalater', '10 cherrytomater'],
      ['2 hjertesalater', '15 cherrytomater'], ['3 hjertesalater', '20 cherrytomater'], ['3 hjertesalater', '20 cherrytomater'],
    ])
  })

  it('shows a line as its count and the singular or plural', () => {
    expect(piecesAmount(STICKS[0], 4)).toEqual({ amount: '2', item: 'gulerødder' })
    expect(piecesAmount(STICKS[1], 2)).toEqual({ amount: '½', item: 'agurk' })
    expect(piecesAmount(RAAKOST[2], 4)).toBeNull()
  })

  it('counts kcal per person from the rounded pieces', () => {
    expect(partGrams(STICKS[0], 4)).toBe(150)
    expect(stapleKcalAt({ parts: STICKS }, 4)).toBeCloseTo((9.14 * 150) / 120 + (3.44 * 150) / 120 + (5.33 * 200) / 80)
    expect(stapleKcalAt({ parts: RAAKOST }, 4)).toBeCloseTo(77.7 + (22.4 * 125) / 180 + 1.1 + 16.9)
    expect(stapleKcalAt({ parts: [part('ris', 70, 240)] }, 4)).toBeNull()
    expect(stapleKcalAt({ parts: null }, 4)).toBeNull()
    expect(stapleKcalAt({ parts: [{ ...STICKS[0], kcal: null }] }, 4)).toBeNull()
    const table = staplesKcal(new Map([['groentsagsstave', 18], ['ris', 240]]), [{ id: 'groentsagsstave', parts: STICKS }, null], 1)
    expect(table.get('ris')).toBe(240)
    expect(table.get('groentsagsstave')).toBeCloseTo(9.14 * 2.5 + 3.44 * 5 + 5.33 * 10)
  })

  it('shows vegetables in pieces without an amount on the plan, and potatoes in grams', () => {
    expect(stapleAmount({ per_person: 225, unit: 'g', parts: [part('kartoffel', 225, 129.7)] }, 4, 4)).toBe('900 g')
    expect(stapleAmount({ per_person: 80, unit: 'g', parts: STICKS }, 3, 3)).toBe('')
    expect(stapleAmount({ per_person: 70, unit: 'g', parts: null }, 3, 3)).toBe('250 g')
  })

  it('buys the rounded pieces, from a plan staple line and from the staple recipe', () => {
    const planned = buildList([
      line('m1', 1000, '30 g gulerod', { name: 'gulerod', category: 'vegetable', parsed_item: 'gulerod', parsed_quantity: 30, parsed_unit: 'g', quantity_basis: 'per_serving', recipe_servings: '4', staple: true, piece: STICKS[0].piece }),
    ], 4, new Map([['m1', 1]]), 4)
    expect(planned[0].amounts).toEqual([{ qty: 150, unit: 'g' }])
    const recipe = buildList([
      line('madkabalen-raakost', 0, '255 g gulerødder', { name: 'gulerod', category: 'vegetable', recipe_servings: '1', grams: 255, piece: RAAKOST[0].piece }),
    ], 4, new Map([['madkabalen-raakost', 1]]))
    expect(recipe[0].amounts).toEqual([{ qty: 1050, unit: 'g' }])
  })
})
