import { describe, expect, it } from 'vitest'
import { ALLERGIES, toggleAllergy, umbrellaLabel, withUmbrellas } from './allergies'

describe('allergies', () => {
  it('lists the 13 allergens without sulphites', () => {
    expect(ALLERGIES.map((a) => a.label)).toEqual(['Gluten', 'Skaldyr', 'Æg', 'Fisk', 'Jordnødder', 'Soja', 'Mælk', 'Nødder', 'Selleri', 'Sennep', 'Sesam', 'Lupin', 'Bløddyr'])
  })
  it('toggles an allergy and keeps on-screen order', () => {
    expect(toggleAllergy(['nuts'], 'gluten')).toEqual(['gluten', 'nuts'])
    expect(toggleAllergy(['gluten', 'nuts'], 'gluten')).toEqual(['nuts'])
  })
})

describe('ingredient umbrellas', () => {
  it('labels general names as every kind', () => {
    expect(umbrellaLabel('nødder')).toBe('Nødder (alle slags)')
    expect(umbrellaLabel('kød')).toBe('Kød (alle slags)')
    expect(umbrellaLabel('hasselnødder')).toBe('Hasselnødder')
  })
  it('puts matching general names first, once, and keeps specific hits', () => {
    expect(withUmbrellas('nød', ['nødder', 'hasselnødder'])).toEqual(['nødder', 'hasselnødder'])
    expect(withUmbrellas('jord', ['jordbær', 'jordnødder'])).toEqual(['jordnødder', 'jordbær'])
    expect(withUmbrellas('o', ['oliven'])).toEqual(['ost', 'oliven'])
    expect(withUmbrellas('', [])).toEqual([])
  })
})
