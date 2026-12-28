import { describe, expect, it } from 'vitest'
import { driedText, servingsFactor, soakGrams, soakNote, type SoakLine } from '../supabase/functions/_shared/soak'

const NOTE = 'Udblød ca. {g} tørrede kikærter i køleskabet i 10-12 timer.'
const soaked: SoakLine = { line_index: 1, soaked: true, dried_grams: 100, note: NOTE }

describe('soak amounts', () => {
  it('rounds as a kitchen scale is read', () => {
    expect([12, 37.5, 104, 125, 312.5, 520, 1240].map(soakGrams)).toEqual(['10 g', '40 g', '100 g', '130 g', '310 g', '520 g', '1,2 kg'])
    expect(soakGrams(2)).toBe('5 g')
  })
  it('gives a soaked line its dried weight, scaled', () => {
    expect(driedText(soaked, 1.5)).toBe('ca. 150 g tørrede')
    expect(driedText({ ...soaked, soaked: false }, 1)).toBeNull()
    expect(driedText({ ...soaked, dried_grams: null }, 1)).toBeNull()
  })
  it('names the total dried weight in the soak note', () => {
    expect(soakNote([soaked, { ...soaked, line_index: 4, soaked: false, dried_grams: 50 }], 2)).toBe('Udblød ca. 300 g tørrede kikærter i køleskabet i 10-12 timer.')
  })
  it('keeps the plain note when a line has no weight or the lines are different legumes', () => {
    expect(soakNote([soaked, { ...soaked, dried_grams: null }], 1)).toBeNull()
    expect(soakNote([soaked, { ...soaked, note: 'Udblød ca. {g} tørrede hvide bønner i køleskabet i 10-12 timer.' }], 1)).toBeNull()
    expect(soakNote([{ ...soaked, note: null }], 1)).toBeNull()
  })
  it('scales only a recipe that states its servings', () => {
    expect(servingsFactor('2', 3)).toBe(1.5)
    expect(servingsFactor('4 personer', 2)).toBe(0.5)
    expect(servingsFactor(null, 3)).toBe(1)
  })
})
