import { describe, expect, it } from 'vitest'
import { listedNames, listedUnder, seasonGroups } from './seasonGroups'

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
          { kind: 'Grønt', entries: [{ name: 'grønkål', varieties: [] }, { name: 'hestebønner', varieties: [] }] },
          { kind: 'Frugt', entries: [{ name: 'aronia', varieties: [] }, { name: 'åkande', varieties: [] }] },
          { kind: 'Nødder', entries: [{ name: 'kastanje', varieties: [] }] },
          { kind: 'Fisk og skaldyr', entries: [{ name: 'torsk', varieties: [] }, { name: 'østers', varieties: [] }] },
          { kind: 'Kød og vildt', entries: [{ name: 'fasan', varieties: [] }] },
          { kind: 'Andet', entries: [{ name: 'trompethat', varieties: [] }, { name: 'ærter', varieties: [] }] },
        ],
      },
      {
        title: 'Fra lager',
        count: 2,
        kinds: [
          { kind: 'Grønt', entries: [{ name: 'rødkål', varieties: [] }] },
          { kind: 'Frugt', entries: [{ name: 'æble', varieties: [] }] },
        ],
      },
    ])
  })

  it('shows each produce once with its varieties under it, counting what is shown', () => {
    const groups = seasonGroups([
      { name: 'æble', fresh: false, category: 'fruit', varieties: ['grønt', 'madæble', 'rødt'], members: ['grønt æble', 'madæble', 'rødt æble', 'æble'] },
      { name: 'kartoffel', fresh: false, category: 'vegetable', varieties: ['blå', 'vildmose'], members: ['blå kartoffel', 'vildmosekartoffel'] },
      { name: 'beder', fresh: true, category: 'vegetable', varieties: ['rød'], members: ['beder', 'rødbede'] },
    ])
    expect(groups).toEqual([
      { title: 'Høstet nu', count: 1, kinds: [{ kind: 'Grønt', entries: [{ name: 'beder', varieties: ['rød'] }] }] },
      {
        title: 'Fra lager',
        count: 2,
        kinds: [
          { kind: 'Grønt', entries: [{ name: 'kartoffel', varieties: ['blå', 'vildmose'] }] },
          { kind: 'Frugt', entries: [{ name: 'æble', varieties: ['grønt', 'madæble', 'rødt'] }] },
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

describe('listedUnder', () => {
  const items = [
    { name: 'æble', fresh: false, category: 'fruit', varieties: ['grønt'], members: ['grønt æble', 'æble'] },
    { name: 'kartoffel', fresh: false, category: 'vegetable', varieties: ['blå'], members: ['blå kartoffel'] },
    { name: 'grønkål', fresh: true, category: 'vegetable', varieties: [], members: ['grønkål'] },
  ]

  it('names a variety by its produce and drops umbrella names the list leaves out', () => {
    const under = listedUnder(items)
    expect(['grønt æble', 'æble', 'blå kartoffel', 'grønkål', 'rodfrugt'].map(under)).toEqual(['æble', 'æble', 'kartoffel', 'grønkål', null])
    expect(listedNames(['grønt æble', 'rodfrugt', 'blå kartoffel', 'æble', 'grønkål'], under)).toEqual(['æble', 'kartoffel', 'grønkål'])
  })

  it('keeps every name as it is when the database sends rows without members', () => {
    const under = listedUnder([{ name: 'æble', fresh: false, category: 'fruit' }, { name: 'grønt æble', fresh: false, category: 'fruit' }])
    expect(listedNames(['grønt æble', 'rodfrugt', 'æble'], under)).toEqual(['grønt æble', 'rodfrugt', 'æble'])
    expect(listedNames(['rødbede'], listedUnder([]))).toEqual(['rødbede'])
  })
})
