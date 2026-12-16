import { describe, expect, it } from 'vitest'
import { dropRow, shownOf, stepRow, type Sectioned } from './rowOrder'

const rows = (spec: string): Sectioned[] =>
  spec.split(' ').map((s) => {
    const [key, group] = s.split(':')
    return { key, group: group ?? null }
  })
const spec = (xs: Sectioned[] | null) => xs && xs.map((x) => (x.group === null ? x.key : `${x.key}:${x.group}`)).join(' ')

describe('dropRow', () => {
  it('moves a row in a list without sections', () => {
    expect(spec(dropRow(rows('a b c d'), 'a', 2))).toBe('b c a d')
    expect(spec(dropRow(rows('a b c d'), 'd', 0))).toBe('d a b c')
  })

  it('keeps the empty last row last', () => {
    expect(spec(dropRow(rows('a b c t'), 'a', 9, true))).toBe('b c a t')
    expect(dropRow(rows('a b c t'), 't', 0, true).map((x) => x.key)).toEqual(['a', 'b', 'c', 't'])
  })

  it('joins the section of the heading above where it lands', () => {
    const xs = rows('a:Dej b:Dej c:Fyld d:Fyld')
    expect(shownOf(xs)).toEqual([{ head: 'Dej' }, { row: 'a' }, { row: 'b' }, { head: 'Fyld' }, { row: 'c' }, { row: 'd' }])
    expect(spec(dropRow(xs, 'a', 3))).toBe('b:Dej a:Fyld c:Fyld d:Fyld')
    expect(spec(dropRow(xs, 'a', 4))).toBe('b:Dej c:Fyld a:Fyld d:Fyld')
    expect(spec(dropRow(xs, 'a', 2))).toBe('b:Dej a:Dej c:Fyld d:Fyld')
    expect(spec(dropRow(xs, 'd', 3))).toBe('a:Dej b:Dej d:Dej c:Fyld')
  })

  it('never lands above the first heading', () => {
    expect(spec(dropRow(rows('a:Dej b:Dej c:Fyld'), 'c', 0))).toBe('c:Dej a:Dej b:Dej')
  })

  it('returns the same list when nothing moves', () => {
    const xs = rows('a:Dej b:Dej c:Fyld')
    expect(dropRow(xs, 'b', 2)).toBe(xs)
  })
})

describe('stepRow', () => {
  it('swaps with a neighbour in the same section', () => {
    expect(spec(stepRow(rows('a b c'), 'b', -1))).toBe('b a c')
    expect(spec(stepRow(rows('a b c'), 'b', 1))).toBe('a c b')
  })

  it('crosses a heading one step at a time', () => {
    const xs = rows('a:Dej b:Dej c:Fyld d:Fyld')
    expect(spec(stepRow(xs, 'b', 1))).toBe('a:Dej b:Fyld c:Fyld d:Fyld')
    expect(spec(stepRow(xs, 'c', -1))).toBe('a:Dej b:Dej c:Dej d:Fyld')
  })

  it('stops at the ends and above the empty last row', () => {
    expect(stepRow(rows('a b'), 'a', -1)).toBeNull()
    expect(stepRow(rows('a b'), 'b', 1)).toBeNull()
    expect(stepRow(rows('a:Dej b:Dej'), 'a', -1)).toBeNull()
    expect(stepRow(rows('a b t'), 'b', 1, true)).toBeNull()
  })
})
