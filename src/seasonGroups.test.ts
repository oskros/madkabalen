import { describe, expect, it } from 'vitest'
import { seasonGroups } from './seasonGroups'

describe('seasonGroups', () => {
  it('puts harvested produce first, then stored crops, each by kind in Danish order', () => {
    expect(seasonGroups([
      { name: 'æble', fresh: false, category: 'fruit' },
      { name: 'torsk', fresh: true, category: 'fish' },
      { name: 'rødkål', fresh: false, category: 'vegetable' },
      { name: 'grønkål', fresh: true, category: 'vegetable' },
      { name: 'østers', fresh: true, category: 'fish' },
      { name: 'ærter', fresh: true, category: 'frozen' },
      { name: 'aronia', fresh: true, category: 'fruit' },
      { name: 'åkande', fresh: true, category: 'fruit' },
      { name: 'hestebønner', fresh: true, category: 'legume' },
      { name: 'fasan', fresh: true, category: 'meat' },
      { name: 'kastanje', fresh: true, category: 'nut' },
      { name: 'trompethat', fresh: true, category: null },
    ])).toEqual([
      {
        title: 'Høstet nu',
        count: 10,
        kinds: [
          { kind: 'Grønt', names: ['grønkål', 'hestebønner'] },
          { kind: 'Frugt', names: ['aronia', 'åkande'] },
          { kind: 'Nødder', names: ['kastanje'] },
          { kind: 'Fisk og skaldyr', names: ['torsk', 'østers'] },
          { kind: 'Kød og vildt', names: ['fasan'] },
          { kind: 'Andet', names: ['trompethat', 'ærter'] },
        ],
      },
      {
        title: 'Fra lager',
        count: 2,
        kinds: [
          { kind: 'Grønt', names: ['rødkål'] },
          { kind: 'Frugt', names: ['æble'] },
        ],
      },
    ])
  })

  it('leaves out a group with nothing in it', () => {
    expect(seasonGroups([{ name: 'grønkål', fresh: true, category: 'vegetable' }])?.map((g) => g.title)).toEqual(['Høstet nu'])
  })

  it('gives up on grouping when the database sends names only', () => {
    expect(seasonGroups([{ name: 'grønkål' }, { name: 'rødkål' }])).toBeNull()
    expect(seasonGroups([])).toBeNull()
  })
})
