import { describe, expect, it } from 'vitest'
import { cleanWeights, groupLevel, levelAt, levelOf, levelStep, nudgeLevel, otherSources, weightsKey, withLevel, withLevels } from './sources'

describe('source weights', () => {
  it('reads a missing host as normal', () => {
    expect(levelOf({ 'mummum.dk': 'aldrig' }, 'mummum.dk')).toBe('aldrig')
    expect(levelOf({ 'mummum.dk': 'aldrig' }, 'nemlig.com')).toBe('normal')
  })

  it('stores normal by dropping the host', () => {
    expect(withLevel({ 'mummum.dk': 'aldrig', 'nemlig.com': 'mere' }, 'mummum.dk', 'normal')).toEqual({ 'nemlig.com': 'mere' })
    expect(withLevel({}, 'nemlig.com', 'mindre')).toEqual({ 'nemlig.com': 'mindre' })
    expect(withLevel({ 'nemlig.com': 'mindre' }, 'nemlig.com', 'mere')).toEqual({ 'nemlig.com': 'mere' })
  })

  it('reads the meter from where it was tapped', () => {
    expect(levelAt(0)).toBe('aldrig')
    expect(levelAt(0.3)).toBe('mindre')
    expect(levelAt(0.6)).toBe('normal')
    expect(levelAt(0.99)).toBe('mere')
    expect(levelAt(1.4)).toBe('mere')
    expect(levelAt(-0.2)).toBe('aldrig')
  })

  it('steps the meter one level at a time and stops at the ends', () => {
    expect(nudgeLevel('normal', 1)).toBe('mere')
    expect(nudgeLevel('mere', 1)).toBe('mere')
    expect(nudgeLevel('mindre', -1)).toBe('aldrig')
    expect(nudgeLevel('aldrig', -1)).toBe('aldrig')
    expect([levelStep('aldrig'), levelStep('normal'), levelStep('mere')]).toEqual([1, 3, 4])
  })

  it('drops anything the database would reject', () => {
    expect(cleanWeights(null)).toEqual({})
    expect(cleanWeights([])).toEqual({})
    expect(cleanWeights({ a: 'aldrig', b: 'normal', c: 2, d: 'mere' })).toEqual({ a: 'aldrig', d: 'mere' })
  })

  it('keys weights independent of order', () => {
    expect(weightsKey({ b: 'mere', a: 'aldrig' })).toBe(weightsKey({ a: 'aldrig', b: 'mere' }))
    expect(weightsKey({ a: 'aldrig' })).not.toBe(weightsKey({ a: 'mindre' }))
  })
})

describe('other sources', () => {
  const big = [{ host: 'valdemarsro.dk', recipes: 40000 }, { host: 'arla.dk', recipes: 30000 }]

  it('groups the sources that read under 1 % at Normal', () => {
    const sources = [...big, { host: 'egne', recipes: 1 }, { host: 'a.com', recipes: 1 }, { host: 'b.com', recipes: 2 }, { host: 'c.com', recipes: 100 }]
    expect(otherSources(sources)).toEqual(['a.com', 'b.com'])
  })

  it('keeps a lone small source in its own row', () => {
    expect(otherSources([...big, { host: 'a.com', recipes: 1 }])).toEqual([])
    expect(otherSources([...big, { host: 'egne', recipes: 1 }, { host: 'a.com', recipes: 1 }])).toEqual([])
  })

  it('keeps a source that reads ca. 1 % in its own row', () => {
    const sources = [...big, { host: 'a.com', recipes: 1 }, { host: 'b.com', recipes: 3 }, { host: 'c.com', recipes: 4 }]
    expect(otherSources(sources)).toEqual(['a.com', 'b.com'])
  })

  it('shows the level most of the group is at, Normal on a tie', () => {
    expect(groupLevel({ a: 'aldrig', b: 'aldrig', c: 'mere' }, ['a', 'b', 'c'])).toBe('aldrig')
    expect(groupLevel({ a: 'aldrig', b: 'mere' }, ['a', 'b', 'c', 'd'])).toBe('normal')
    expect(groupLevel({ a: 'aldrig' }, ['a', 'b'])).toBe('normal')
  })

  it('sets every host in the group in one change', () => {
    expect(withLevels({ a: 'mere', x: 'mindre' }, ['a', 'b'], 'aldrig')).toEqual({ a: 'aldrig', b: 'aldrig', x: 'mindre' })
    expect(withLevels({ a: 'mere', b: 'aldrig', x: 'mindre' }, ['a', 'b'], 'normal')).toEqual({ x: 'mindre' })
  })
})
