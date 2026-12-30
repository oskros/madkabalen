import { describe, expect, it } from 'vitest'
import { splitSteps, stepSections } from './steps'
import { stepHeadings } from './text'

const gratin =
  'Skær blomkålen i små buketter og skræl stokken. Kog buketterne næsten møre i letsaltet vand - kom bønnerne i ca. 2 min. før kålen er færdig - og lad dem dryppe godt af. Læg grøntsagerne i et smurt ildfast fad og fordel skinketernene imellem. Smelt smørret i en gryde, pisk melet i og spæd op med mælk lidt efter lidt. Rør det meste af osten i og smag saucen til med muskat, salt og peber. Hæld saucen over grøntsagerne, drys resten af osten på og bag fadet ved 220 grader i 15-20 min. til det er gyldent. Spis gratinen som den er eller til en bøf.'
const texts = (steps: { text: string }[]) => steps.map((s) => s.text)

describe('splitSteps', () => {
  it('splits a one-paragraph method into steps of a couple of sentences', () => {
    const out = texts(splitSteps([gratin]))
    expect(out.length).toBeGreaterThanOrEqual(3)
    expect(out[0]).toBe('Skær blomkålen i små buketter og skræl stokken. Kog buketterne næsten møre i letsaltet vand - kom bønnerne i ca. 2 min. før kålen er færdig - og lad dem dryppe godt af.')
    expect(out.join(' ')).toBe(gratin)
  })

  it('does not split after abbreviations followed by lowercase or numbers', () => {
    const step = 'Bag i ca. 20 min. ved 200 grader, evt. lidt længere. ' + 'Hæld fløden i og lad sovsen koge ved svag varme i ca. 5 min. til den er tyk nok til at dække bagsiden af en ske.'
    const out = texts(splitSteps([step], null, null, 120))
    expect(out).toEqual(['Bag i ca. 20 min. ved 200 grader, evt. lidt længere.', 'Hæld fløden i og lad sovsen koge ved svag varme i ca. 5 min. til den er tyk nok til at dække bagsiden af en ske.'])
  })

  it('keeps short steps as they are and drops empty ones', () => {
    expect(texts(splitSteps(['Tænd ovnen på 200 grader.', '  ', 'Skær løget i tern.']))).toEqual(['Tænd ovnen på 200 grader.', 'Skær løget i tern.'])
  })

  it('gives every chunk of a long step the step’s section', () => {
    const out = splitSteps(['Skyl agurken.', gratin], ['Råsyltet agurk', 'Gratin'])
    expect(out[0]).toEqual({ text: 'Skyl agurken.', group: 'Råsyltet agurk', tip: false, idx: 0 })
    expect(out.length).toBeGreaterThan(3)
    expect(out.slice(1).every((s) => s.group === 'Gratin')).toBe(true)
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
      { heading: 'Råsyltet agurk', items: [{ text: 'Skyl agurken.', num: 1 }, { text: 'Krydr.', num: 2 }] },
      { heading: 'Ærtepesto', items: [{ text: 'Blend ærter.', num: 3 }] },
      { heading: 'Burger med gedeost', items: [{ text: 'Form kødet.', num: 4 }, { text: 'Skær gedeost.', num: 5 }] },
    ])
  })

  it('is one section without a heading when the recipe has no sections', () => {
    expect(stepSections(['A.', 'B.'], null)).toEqual([{ heading: null, items: [{ text: 'A.', num: 1 }, { text: 'B.', num: 2 }] }])
    expect(stepSections([], null)).toEqual([])
  })

  it('keeps a tip in its place, unnumbered, and numbers the steps around it', () => {
    const steps = ['Tip: Steg få stykker ad gangen, så olien holder varmen.', 'Skær kylling.', 'Varm olien.', 'OBS: Olien skal være varm.', 'Steg.']
    expect(stepSections(steps, null, ['tip', null, null, 'tip', null])[0].items).toEqual([
      { text: 'Tip: Steg få stykker ad gangen, så olien holder varmen.', num: null },
      { text: 'Skær kylling.', num: 1 },
      { text: 'Varm olien.', num: 2 },
      { text: 'OBS: Olien skal være varm.', num: null },
      { text: 'Steg.', num: 3 },
    ])
  })

  it('joins a bare tip label to its tip and never splits a long tip', () => {
    const items = stepSections(['TIP:', 'Pancettaen kan erstattes med bacon.', 'Steg.', `Fif: ${gratin}`], null, ['tip_label', 'tip', null, 'tip'])[0].items
    expect(items).toEqual([
      { text: 'TIP: Pancettaen kan erstattes med bacon.', num: null },
      { text: 'Steg.', num: 1 },
      { text: `Fif: ${gratin}`, num: null },
    ])
  })

  it('marks a corrected step on its last part, after a joined tip label too', () => {
    const items = stepSections(['TIP:', 'Brug bacon.', 'Skær løg.', gratin], null, ['tip_label', 'tip', null, null], new Set([1, 3]))[0].items
    expect(items[0].marked).toBe(1)
    expect(items[1].marked).toBeUndefined()
    expect(items.filter((s) => s.marked === 3)).toHaveLength(1)
    expect(items.at(-1)!.marked).toBe(3)
  })

  it('ignores kinds that do not line up with the steps', () => {
    expect(stepSections(['Tip: A.', 'B.'], null, ['tip'])[0].items.map((s) => s.num)).toEqual([1, 2])
  })
})

describe('step reasons', () => {
  it('puts a reason on its step, on the last part of a long step, and never on a tip', () => {
    const long = `${'Kog risene. '.repeat(30)}Sluk.`
    const sections = stepSections(['Skyl risene.', long, 'Brug en stor gryde.'], null, [null, null, 'tip'], undefined, ['Fjerner klid.', 'Lader dem dampe.', 'Ikke vist.'])
    const items = sections.flatMap((s) => s.items)
    expect(items[0].reason).toBe('Fjerner klid.')
    expect(items.slice(1, -2).every((i) => i.reason === undefined)).toBe(true)
    expect(items[items.length - 2].reason).toBe('Lader dem dampe.')
    expect(items[items.length - 1].reason).toBeUndefined()
  })

  it('ignores reasons that do not line up with the steps', () => {
    expect(stepSections(['Skyl.', 'Kog.'], null, null, undefined, ['Fjerner klid.'])[0].items[0].reason).toBeUndefined()
  })
})
