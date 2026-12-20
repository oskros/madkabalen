import { describe, expect, it } from 'vitest'
import { aheadDays, doAhead, type AheadDish } from './festAhead'

const dish = (name: string, over: Partial<AheadDish>): AheadDish => ({
  name, course: 'Forret', pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: null, post_prep_note: null, total: 30, ...over,
})

describe('festmenu do-ahead list', () => {
  it('puts each wait on its own date, earliest first, with a clock time from the day before', () => {
    const steps = doAhead('2026-12-31', '19:00:00', [
      dish('Risalamande', { course: 'Dessert', post_prep_minutes: 720, post_prep_note: 'Kog grøden, og køl den.' }),
      dish('Sild', { post_prep_minutes: 2 * 1440, post_prep_note: 'Lad sildene trække.' }),
      dish('Gravad laks', { pre_prep_minutes: 240, pre_prep_note: 'Rim laksen.' }),
      dish('Kartoffelsalat', { post_prep_minutes: 600 }),
      dish('Torsk', {}),
    ])
    expect(steps.map((s) => [s.day, s.before, s.time, s.dish, s.text])).toEqual([
      ['2026-12-29', 2, null, 'Sild', 'Lad sildene trække.'],
      ['2026-12-30', 1, 'Kl. 20', 'Risalamande', 'Kog grøden, og køl den.'],
      ['2026-12-31', 0, 'Kl. 8.30', 'Kartoffelsalat', 'Lav retten.'],
      ['2026-12-31', 0, 'Kl. 14.30', 'Gravad laks', 'Rim laksen.'],
    ])
    expect(aheadDays(steps).map((d) => [d.day, d.steps.length])).toEqual([['2026-12-29', 1], ['2026-12-30', 1], ['2026-12-31', 2]])
  })
})
