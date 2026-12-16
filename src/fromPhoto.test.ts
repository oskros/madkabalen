import { describe, expect, it } from 'vitest'
import { accept, clampBox, fromReading, lookups, openDoubts, readQuantity, readUnit, type Match, type Reading } from './fromPhoto'
import type { ReadLine } from '../supabase/functions/recipe-from-photo/reading'

const line = (over: Partial<ReadLine>): ReadLine => ({ group: '', quantity: '', unit: '', item: '', name: '', note: '', confidence: 'high', doubts: [], ...over })
const none: Match = { ingredient: null, noise: null, extras: [] }
const hit = (ingredient: string, extras: string[] = []): Match => ({ ingredient, noise: null, extras })

const reading = (over: Partial<Reading> = {}): Reading => ({
  name: 'Pizzasnegle', name_confidence: 'high', name_doubts: [], servings: null, meal_type: 'main',
  times: { active_minutes: null, passive_minutes: null, pre_prep: 'none' },
  ingredients: [], steps: [], other_text: [], dish_photos: [], dish_photo_pick: null, ...over,
})

describe('readQuantity', () => {
  it('keeps a plain amount as written', () => {
    expect(readQuantity('1½')).toEqual({ amount: '1½', range: null, rest: null })
    expect(readQuantity('0,5')).toEqual({ amount: '0,5', range: null, rest: null })
  })

  it('buys for the upper end of a range and keeps the range for the note', () => {
    expect(readQuantity('5-6')).toEqual({ amount: '6', range: '5-6', rest: null })
    expect(readQuantity('1 – 2')).toEqual({ amount: '2', range: '1 – 2', rest: null })
  })

  it('leaves words to the note and the amount to the family', () => {
    expect(readQuantity('lidt')).toEqual({ amount: '', range: null, rest: 'lidt' })
    expect(readQuantity('')).toEqual({ amount: '', range: null, rest: null })
  })
})

describe('readUnit', () => {
  it('maps written units through the unit table, stk as the form blank', () => {
    expect(readUnit('ds.')).toEqual({ unit: 'dåse', unknown: null })
    expect(readUnit('Spsk')).toEqual({ unit: 'spsk', unknown: null })
    expect(readUnit('stk.')).toEqual({ unit: '', unknown: null })
    expect(readUnit('gram')).toEqual({ unit: 'g', unknown: null })
  })

  it('sends a unit it does not know to the note', () => {
    expect(readUnit('kop')).toEqual({ unit: '', unknown: 'kop' })
  })
})

describe('lookups', () => {
  it('tries the item, then the name, then the whole line', () => {
    expect(lookups([line({ quantity: '200', unit: 'g', item: 'skinke i strimler', name: 'skinke' })])).toEqual([['skinke i strimler', 'skinke', '200 g skinke i strimler']])
  })

  it('tries the name first when the model split a combined line', () => {
    const split = [line({ item: 'salt og peber', name: 'salt' }), line({ item: 'salt og peber', name: 'peber' })]
    expect(lookups(split)).toEqual([['salt', 'salt og peber'], ['peber', 'salt og peber']])
  })
})

describe('fromReading', () => {
  it('saves matched lines by ingredient and the rest as written, with sections', () => {
    const r = reading({
      ingredients: [
        line({ group: 'DEJ', quantity: '50', unit: 'g', item: 'gær', name: 'gær' }),
        line({ group: 'FYLD', quantity: '5-6', unit: 'skiver', item: 'skinke i strimler', name: 'skinke', note: 'gerne røget' }),
        line({ group: 'FYLD', item: 'pizzakrydderi', name: 'pizzakrydderi', confidence: 'low', doubts: [{ word: 'pizza', alternative: 'pasta' }] }),
      ],
      steps: [{ group: 'Sådan bages de:', text: 'Bag dem i 12 min.', confidence: 'high', doubts: [] }],
    })
    const { payload, review } = fromReading(r, [hit('gær'), hit('skinke'), none])
    expect(payload.lines).toEqual([
      { quantity: 50, unit: 'g', group: 'DEJ', ingredient: 'gær' },
      { quantity: 6, unit: 'skive', note: '5-6, gerne røget', group: 'FYLD', ingredient: 'skinke' },
      { quantity: null, unit: 'efter smag', group: 'FYLD', written: 'pizzakrydderi' },
    ])
    expect(payload.step_groups).toEqual(['Sådan bages de:'])
    expect(review.lines.map((m) => m.written)).toEqual(['50 g gær', '5-6 skiver skinke i strimler', 'pizzakrydderi'])
    expect(review.lines[2]).toMatchObject({ confidence: 'low', doubts: [{ word: 'pizza', alternative: 'pasta' }] })
  })

  it('reads a line with neither amount nor unit as to taste, but keeps a bare unit for the family to fill in', () => {
    const { payload } = fromReading(reading({ ingredients: [line({ item: 'oregano', name: 'oregano' }), line({ unit: 'tsk', item: 'spidskommen', name: 'spidskommen' })] }), [hit('oregano'), hit('spidskommen')])
    expect(payload.lines).toEqual([{ quantity: null, unit: 'efter smag', ingredient: 'oregano' }, { quantity: null, unit: 'tsk', ingredient: 'spidskommen' }])
  })

  it('adds the other ingredients a combined line names, at the same amount', () => {
    const { payload, review } = fromReading(reading({ ingredients: [line({ item: 'salt og peber', name: 'salt og peber' })] }), [hit('salt', ['peber'])])
    expect(payload.lines).toEqual([{ quantity: null, unit: 'efter smag', ingredient: 'salt' }, { quantity: null, unit: 'efter smag', ingredient: 'peber' }])
    expect(review.lines).toHaveLength(2)
  })

  it('makes serving suggestions a last step and drops sign-offs', () => {
    const r = reading({
      steps: [{ group: '', text: 'Kog pastaen.', confidence: 'high', doubts: [] }],
      other_text: [{ text: 'Server med salat.', kind: 'serving' }, { text: 'Kh. Mormor', kind: 'signoff' }],
    })
    const { payload, review } = fromReading(r, [])
    expect(payload.steps).toEqual(['Kog pastaen.', 'Server med salat.'])
    expect(payload).not.toHaveProperty('step_groups')
    expect(review.steps).toHaveLength(2)
  })

  it('asks for servings the page does not state, and guesses times', () => {
    const { payload, review } = fromReading(reading({ times: { active_minutes: 23, passive_minutes: null, pre_prep: 'overnight' } }), [])
    expect([payload.servings, payload.active_minutes, payload.passive_minutes, payload.pre_prep_minutes]).toEqual([null, 25, 0, 720])
    expect(review.servingsStated).toBe(false)
    expect(fromReading(reading({ servings: 4 }), []).payload.servings).toBe(4)
    expect(fromReading(reading({ servings: 40 }), []).payload.servings).toBeNull()
  })

  it('folds steps past the limit into the last one', () => {
    const steps = Array.from({ length: 42 }, (_, n) => ({ group: '', text: `Trin ${n + 1}.`, confidence: 'high' as const, doubts: [] }))
    const { payload } = fromReading(reading({ steps }), [])
    expect(payload.steps).toHaveLength(40)
    expect(payload.steps[39]).toBe('Trin 40. Trin 41. Trin 42.')
  })

  it('keeps the text exactly as written', () => {
    const r = reading({ name: 'Mormors  BOLLER', ingredients: [line({ quantity: '1', unit: 'kop', item: 'Hvedmel', name: 'Hvedmel' })] })
    const { payload } = fromReading(r, [none])
    expect(payload.name).toBe('Mormors BOLLER')
    expect(payload.lines[0]).toEqual({ quantity: 1, unit: null, note: 'kop', written: 'Hvedmel' })
  })
})

describe('doubts', () => {
  it('takes the alternative in place of the word, and forgets a doubt once its word is gone', () => {
    const d = { word: 'fløde', alternative: 'flødeost' }
    expect(accept('100 g fløde', d)).toBe('100 g flødeost')
    expect(openDoubts('100 g creme fraiche', [d])).toEqual([])
    expect(openDoubts('100 g fløde', [d])).toEqual([d])
  })
})

describe('clampBox', () => {
  it('keeps the part of a box on the image, and drops slivers', () => {
    expect(clampBox({ x: -10, y: 20, width: 200, height: 100 }, 150, 1000)).toEqual({ x: 0, y: 20, width: 150, height: 100 })
    expect(clampBox({ x: 140, y: 0, width: 200, height: 200 }, 150, 1000)).toBeNull()
  })
})
