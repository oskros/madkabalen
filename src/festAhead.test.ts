import { describe, expect, it } from 'vitest'
import { doAhead, type AheadDish } from './festAhead'

const dish = (name: string, over: Partial<AheadDish>): AheadDish => ({
  name, course: 'Forret', pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: null, post_prep_note: null, total: 30, ...over,
})

describe('festmenu do-ahead list', () => {
  it('sorts the waits into days before, the day before and the day itself, earliest first', () => {
    const steps = doAhead('2026-12-31', '19:00:00', [
      dish('Risalamande', { course: 'Dessert', post_prep_minutes: 720, post_prep_note: 'Kog grøden, og køl den.' }),
      dish('Sild', { post_prep_minutes: 2 * 1440, post_prep_note: 'Lad sildene trække.' }),
      dish('Gravad laks', { pre_prep_minutes: 240, pre_prep_note: 'Rim laksen.' }),
      dish('Kartoffelsalat', { post_prep_minutes: 600 }),
      dish('Torsk', {}),
    ])
    expect(steps.map((s) => [s.group, s.when, s.dish, s.text])).toEqual([
      ['dage', '2 dage før', 'Sild', 'Lad sildene trække.'],
      ['dagen', 'Kl. 20', 'Risalamande', 'Kog grøden, og køl den.'],
      ['morgen', 'Kl. 8.30', 'Kartoffelsalat', 'Lav retten.'],
      ['senere', 'Kl. 14.30', 'Gravad laks', 'Rim laksen.'],
    ])
  })
})
