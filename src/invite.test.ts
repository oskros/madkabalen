import { describe, expect, it } from 'vitest'
import { inviteLink, joinCodeIn } from './invite'

describe('invite links', () => {
  it('puts the code in the hash', () => {
    expect(inviteLink('https://example.test/madplan/', 'ab12cd34ef')).toBe('https://example.test/madplan/#join=ab12cd34ef')
  })

  it('reads the code from new and old links', () => {
    expect(joinCodeIn('', '#join=ab12cd34ef')).toBe('ab12cd34ef')
    expect(joinCodeIn('?join=ab12cd34ef', '')).toBe('ab12cd34ef')
    expect(joinCodeIn('?code=xyz', '#join=ab12')).toBe('ab12')
  })

  it('finds no code in other addresses', () => {
    expect(joinCodeIn('', '#madplan')).toBeNull()
    expect(joinCodeIn('?code=xyz', '#lister/abc')).toBeNull()
    expect(joinCodeIn('', '#join=')).toBeNull()
  })
})
