import { describe, expect, it } from 'vitest'
import { moved } from './reorder'

describe('moved', () => {
  it('moves an item down and shifts the others up', () => {
    expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
  })
  it('moves an item up and shifts the others down', () => {
    expect(moved(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })
  it('leaves the list alone when the item stays put', () => {
    expect(moved(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })
})
