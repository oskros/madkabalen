import { describe, expect, it } from 'vitest'
import { splitSteps } from './steps'

const porrer =
  '[fjernet]'

describe('splitSteps', () => {
  it('splits a one-paragraph method into steps of a couple of sentences', () => {
    const out = splitSteps([porrer])
    expect(out.length).toBeGreaterThanOrEqual(3)
    expect(out[0]).toBe('[fjernet]')
    expect(out.join(' ')).toBe(porrer)
  })

  it('does not split after abbreviations followed by lowercase or numbers', () => {
    const step = 'Bag i ca. 20 min. ved 200 grader, evt. lidt længere. ' + '[fjernet]'
    const out = splitSteps([step], 120)
    expect(out).toEqual(['Bag i ca. 20 min. ved 200 grader, evt. lidt længere.', '[fjernet]'])
  })

  it('keeps short steps as they are and drops empty ones', () => {
    expect(splitSteps(['Tænd ovnen på 200 grader.', '  ', 'Skær løget i tern.'])).toEqual(['Tænd ovnen på 200 grader.', 'Skær løget i tern.'])
  })
})
