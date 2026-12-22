import { describe, expect, it } from 'vitest'
import { buildList, formatAmounts } from './grocery'
import { componentShare, componentShareLabel, recipeText } from '../supabase/functions/chat/context'
import { line } from './testFixtures'

describe('a dish that uses part of another recipe', () => {
  it('buys the share of the component the dish uses, scaled to the household', () => {
    const lines = [
      line('bof', 0, '500 g hakket oksekød', { name: 'hakket oksekød', recipe_servings: '2' }),
      line('bof', 10700, '250 g smør', { name: 'smør', recipe_servings: '2', scale: 2 / 3 }),
    ]
    const list = buildList(lines, 4, new Map([['bof', 1]]))
    expect(formatAmounts(list.find((i) => i.name === 'smør')!.amounts)).toBe('350 g')
    expect(formatAmounts(list.find((i) => i.name === 'hakket oksekød')!.amounts)).toBe('1000 g')
  })

  it('names the share in words', () => {
    expect(componentShare(1)).toBeNull()
    expect(componentShare(0.6667)).toBe('⅔ af opskriften')
    expect(componentShare(0.5)).toBe('½ af opskriften')
    expect(componentShare(1.5)).toBe('1½ gange opskriften')
    expect(componentShare(2.0001)).toBe('2 gange opskriften')
    expect(componentShareLabel(0.6667 * 3 / 2)).toBe('hele opskriften')
    expect(componentShare(0.25)).toBe('¼ af opskriften')
  })

  it('gives Sous the component\'s lines after the dish\'s own', () => {
    const text = recipeText({
      id: 'bof', name: 'Herregårdsbøffer', servings: '2', prep_minutes: 40, cook_minutes: null, passive_minutes: 15,
      ingredients: [{ item: '500 g hakket oksekød' }, { item: 'Se opskriften via linket.' }], instructions: ['Steg.'],
      components: [{ idx: 1, id: 'bearnaise', name: 'Bearnaise', factor: 0.6667, servings: '3', active_minutes: 25, passive_minutes: 15, ingredients: [{ item: '250 g smør' }] }],
    })
    expect(text).toBe('Herregårdsbøffer (id bof), 2 personer, 40 min arbejde, 15 min ventetid\nIngredienser:\n- 500 g hakket oksekød\n- Se opskriften via linket.\n'
      + 'Bearnaise (opskrift id bearnaise, ⅔ af opskriften, i stedet for linje 2):\n- 250 g smør\nFremgangsmåde:\n1. Steg.')
  })
})
