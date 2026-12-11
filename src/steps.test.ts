import { describe, expect, it } from 'vitest'
import { splitSteps, stepSections } from './steps'
import { stepHeadings } from './text'

const porrer =
  'Rens porrerne godt og del porrerne i 2 på midten. Kog porrerne næsten møre i letsaltet vand - kom slikærterne ved 1 min. før porrerne er færdige - og dryp dem godt af. Vikl en skive skinke om hver porre, læg dem i et ildfast fad og drys slikærterne rundt om. Smelt smørret, rør melet i og tilsæt mælk lidt ad gangen under konstant piskning. Rør osten i og smag til med salt og peber. Hæld saucen over porreruller og ærter og bag dem ved 225 grader i 10-15 min. til overfladen er gylden. Server til fisk, kød eller fjerkræ.'
const texts = (steps: { text: string }[]) => steps.map((s) => s.text)

describe('splitSteps', () => {
  it('splits a one-paragraph method into steps of a couple of sentences', () => {
    const out = texts(splitSteps([porrer]))
    expect(out.length).toBeGreaterThanOrEqual(3)
    expect(out[0]).toBe('Rens porrerne godt og del porrerne i 2 på midten. Kog porrerne næsten møre i letsaltet vand - kom slikærterne ved 1 min. før porrerne er færdige - og dryp dem godt af.')
    expect(out.join(' ')).toBe(porrer)
  })

  it('does not split after abbreviations followed by lowercase or numbers', () => {
    const step = 'Bag i ca. 20 min. ved 200 grader, evt. lidt længere. ' + 'Tilsæt fløde og lad det simre i ca. 5 min. til saucen tykner og får en god, cremet konsistens der hænger ved skeen.'
    const out = texts(splitSteps([step], null, 120))
    expect(out).toEqual(['Bag i ca. 20 min. ved 200 grader, evt. lidt længere.', 'Tilsæt fløde og lad det simre i ca. 5 min. til saucen tykner og får en god, cremet konsistens der hænger ved skeen.'])
  })

  it('keeps short steps as they are and drops empty ones', () => {
    expect(texts(splitSteps(['Tænd ovnen på 200 grader.', '  ', 'Skær løget i tern.']))).toEqual(['Tænd ovnen på 200 grader.', 'Skær løget i tern.'])
  })

  it('gives every chunk of a long step the step’s section', () => {
    const out = splitSteps(['Skyl agurken.', porrer], ['Råsyltet agurk', 'Porrer'])
    expect(out[0]).toEqual({ text: 'Skyl agurken.', group: 'Råsyltet agurk' })
    expect(out.length).toBeGreaterThan(3)
    expect(out.slice(1).every((s) => s.group === 'Porrer')).toBe(true)
  })

  it('ignores groups that do not line up with the steps', () => {
    expect(splitSteps(['A.', 'B.'], ['X']).map((s) => s.group)).toEqual([null, null])
  })
})

describe('stepHeadings', () => {
  it('shows a heading where a new section starts', () => {
    expect(stepHeadings(['A', 'A', 'B', null, 'B'], 5)).toEqual(['A', null, 'B', null, 'B'])
  })

  it('shows none for one section starting at the first step, or without groups', () => {
    expect(stepHeadings(['Pizzastang', 'Pizzastang'], 2)).toEqual([null, null])
    expect(stepHeadings(null, 2)).toEqual([null, null])
    expect(stepHeadings([null, 'Servering'], 2)).toEqual([null, 'Servering'])
  })
})

describe('stepSections', () => {
  it('cuts the burger into its three sections with numbering running on', () => {
    const steps = ['Skyl agurken.', 'Krydr.', 'Blend ærter.', 'Form kødet.', 'Skær gedeost.']
    const groups = ['Råsyltet agurk', 'Råsyltet agurk', 'Ærtepesto', 'Burger med gedeost', 'Burger med gedeost']
    expect(stepSections(steps, groups)).toEqual([
      { heading: 'Råsyltet agurk', start: 0, steps: ['Skyl agurken.', 'Krydr.'] },
      { heading: 'Ærtepesto', start: 2, steps: ['Blend ærter.'] },
      { heading: 'Burger med gedeost', start: 3, steps: ['Form kødet.', 'Skær gedeost.'] },
    ])
  })

  it('is one section without a heading when the recipe has no sections', () => {
    expect(stepSections(['A.', 'B.'], null)).toEqual([{ heading: null, start: 0, steps: ['A.', 'B.'] }])
    expect(stepSections([], null)).toEqual([])
  })
})
