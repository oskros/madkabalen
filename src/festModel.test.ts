import { describe, expect, it } from 'vitest'
import { focusAllowed, focusFor, type Focus } from './festModel'

const FOCUSES: Focus[] = [
  { focus: 'blandet', position: 1, label: 'Blandet', main_proteins: null, vegetarian: false },
  { focus: 'fisk', position: 2, label: 'Fisk og skaldyr', main_proteins: ['fish'], vegetarian: false },
  { focus: 'koed', position: 3, label: 'Kød', main_proteins: ['poultry', 'pork', 'red_meat'], vegetarian: false },
]
const fisk = FOCUSES[1]
const koed = FOCUSES[2]

describe('focusAllowed', () => {
  it('keeps the fish focus while fish or shellfish is eaten', () => {
    expect(focusAllowed(fisk, ['fish'])).toBe(true)
    expect(focusAllowed(fisk, ['shellfish'])).toBe(true)
    expect(focusAllowed(fisk, ['fish', 'shellfish'])).toBe(false)
  })
  it('keeps the meat focus while any meat is eaten', () => {
    expect(focusAllowed(koed, ['red_meat', 'pork'])).toBe(true)
    expect(focusAllowed(koed, ['red_meat', 'pork', 'poultry'])).toBe(false)
  })
})

describe('focusFor', () => {
  it('falls back to Blandet when Spiser ikke leaves out both fish and shellfish', () => {
    expect(focusFor(FOCUSES, 'fisk', ['fish'])).toBe('fisk')
    expect(focusFor(FOCUSES, 'fisk', ['fish', 'shellfish'])).toBe('blandet')
  })
  it('falls back to Blandet for a focus that no longer exists', () => {
    expect(focusFor(FOCUSES, 'vegetar', [])).toBe('blandet')
  })
})
