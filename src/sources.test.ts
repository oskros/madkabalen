import { describe, expect, it } from 'vitest'
import { cleanWeights, levelAt, levelOf, levelStep, nudgeLevel, weightsKey, withLevel } from './sources'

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
