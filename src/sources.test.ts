import { describe, expect, it } from 'vitest'
import { cleanWeights, levelOf, weightsKey, withLevel } from './sources'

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
