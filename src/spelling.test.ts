import { describe, expect, it } from 'vitest'
import { corrections, fixSpelling } from './spelling'

describe('fixSpelling', () => {
  it('corrects known misspellings in a recipe line', () => {
    expect(fixSpelling('2 tsk. chiliflage')).toBe('2 tsk. chiliflager')
    expect(fixSpelling('50 g spæde saltblade')).toBe('50 g spæde salatblade')
  })

  it('keeps the case of the original word', () => {
    expect(fixSpelling('Chiliflage')).toBe('Chiliflager')
    expect(fixSpelling('Saltblade og MOZARELLA')).toBe('Salatblade og MOZZARELLA')
    expect(fixSpelling('Igang med at koge')).toBe('I gang med at koge')
  })

  it('only replaces whole words', () => {
    expect(fixSpelling('1 tsk. chiliflager')).toBe('1 tsk. chiliflager')
    expect(fixSpelling('chiliflagerne')).toBe('chiliflagerne')
    expect(fixSpelling('kikærtemel')).toBe('kikærtemel')
  })

  it('leaves the first half of a hyphenated compound alone', () => {
    expect(fixSpelling('kikærte- og bønnesalat')).toBe('kikærte- og bønnesalat')
  })

  it('handles several corrections and punctuation in one step', () => {
    expect(fixSpelling('Drys med parmasan, chiliflage og honing.')).toBe('Drys med parmesan, chiliflager og honning.')
  })

  it('maps every misspelling to a different word', () => {
    for (const [wrong, right] of Object.entries(corrections)) {
      expect(wrong).toBe(wrong.toLowerCase())
      expect(right).not.toBe(wrong)
      expect(corrections[right]).toBeUndefined()
    }
  })
})
