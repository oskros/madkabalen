import { describe, expect, it } from 'vitest'
import { splitSteps } from './steps'

const porrer =
  'Rens porrerne godt og del porrerne i 2 på midten. Kog porrerne næsten møre i letsaltet vand - kom slikærterne ved 1 min. før porrerne er færdige - og dryp dem godt af. Vikl en skive skinke om hver porre, læg dem i et ildfast fad og drys slikærterne rundt om. Smelt smørret, rør melet i og tilsæt mælk lidt ad gangen under konstant piskning. Rør osten i og smag til med salt og peber. Hæld saucen over porreruller og ærter og bag dem ved 225 grader i 10-15 min. til overfladen er gylden. Server til fisk, kød eller fjerkræ.'

describe('splitSteps', () => {
  it('splits a one-paragraph method into steps of a couple of sentences', () => {
    const out = splitSteps([porrer])
    expect(out.length).toBeGreaterThanOrEqual(3)
    expect(out[0]).toBe('Rens porrerne godt og del porrerne i 2 på midten. Kog porrerne næsten møre i letsaltet vand - kom slikærterne ved 1 min. før porrerne er færdige - og dryp dem godt af.')
    expect(out.join(' ')).toBe(porrer)
  })

  it('does not split after abbreviations followed by lowercase or numbers', () => {
    const step = 'Bag i ca. 20 min. ved 200 grader, evt. lidt længere. ' + 'Tilsæt fløde og lad det simre i ca. 5 min. til saucen tykner og får en god, cremet konsistens der hænger ved skeen.'
    const out = splitSteps([step], 120)
    expect(out).toEqual(['Bag i ca. 20 min. ved 200 grader, evt. lidt længere.', 'Tilsæt fløde og lad det simre i ca. 5 min. til saucen tykner og får en god, cremet konsistens der hænger ved skeen.'])
  })

  it('keeps short steps as they are and drops empty ones', () => {
    expect(splitSteps(['Tænd ovnen på 200 grader.', '  ', 'Skær løget i tern.'])).toEqual(['Tænd ovnen på 200 grader.', 'Skær løget i tern.'])
  })
})
