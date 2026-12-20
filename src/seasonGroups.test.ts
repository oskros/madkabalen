import { describe, expect, it } from 'vitest'
import { listedNames, listedUnder, seasonKinds } from './seasonGroups'

describe('seasonKinds', () => {
  it('sorts each kind in Danish order, harvested and stored crops side by side', () => {
    expect(seasonKinds([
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
      { kind: 'Grønt', fresh: ['grønkål', 'hestebønner'], imported: [], stored: ['rødkål'] },
      { kind: 'Frugt', fresh: ['aronia', 'åkande'], imported: [], stored: ['æble'] },
      { kind: 'Nødder', fresh: ['kastanje'], imported: [], stored: [] },
      { kind: 'Fisk og skaldyr', fresh: ['torsk', 'østers'], imported: [], stored: [] },
      { kind: 'Kød og vildt', fresh: ['fasan'], imported: [], stored: [] },
      { kind: 'Andet', fresh: ['trompethat', 'ærter'], imported: [], stored: [] },
    ])
  })

  it('shows each produce once under its own name', () => {
    expect(seasonKinds([
      { name: 'æble', fresh: false, category: 'fruit', members: ['grønt æble', 'madæble', 'rødt æble', 'æble'] },
      { name: 'kartoffel', fresh: false, category: 'vegetable', members: ['blå kartoffel', 'vildmosekartoffel'] },
      { name: 'beder', fresh: true, category: 'vegetable', members: ['beder', 'rødbede'] },
    ])).toEqual([
      { kind: 'Grønt', fresh: ['beder'], imported: [], stored: ['kartoffel'] },
      { kind: 'Frugt', fresh: [], imported: [], stored: ['æble'] },
    ])
  })

  it('lists imported produce in season apart from the Danish harvest', () => {
    expect(seasonKinds([
      { name: 'clementin', fresh: true, category: 'fruit', imported: true },
      { name: 'æble', fresh: false, category: 'fruit' },
      { name: 'aronia', fresh: true, category: 'fruit' },
    ])).toEqual([{ kind: 'Frugt', fresh: ['aronia'], imported: ['clementin'], stored: ['æble'] }])
  })

  it('counts rows without fresh as harvested and leaves out empty kinds', () => {
    expect(seasonKinds([{ name: 'grønkål' }])).toEqual([{ kind: 'Andet', fresh: ['grønkål'], imported: [], stored: [] }])
    expect(seasonKinds([])).toEqual([])
  })
})

describe('listedUnder', () => {
  const items = [
    { name: 'æble', fresh: false, category: 'fruit', members: ['grønt æble', 'æble'] },
    { name: 'kartoffel', fresh: false, category: 'vegetable', members: ['blå kartoffel'] },
    { name: 'grønkål', fresh: true, category: 'vegetable', members: ['grønkål'] },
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
