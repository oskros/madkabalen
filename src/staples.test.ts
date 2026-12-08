import { describe, expect, it } from 'vitest'
import { isStaple } from './staples'

describe('isStaple', () => {
  it.each(['salt', 'sort peber', 'olivenolie', 'rapsolie', 'smør', 'hvedemel', 'sukker', 'æblecidereddike'])('%s counts as had', (key) => {
    expect(isStaple({ key })).toBe(true)
  })

  it.each(['spidskommen', 'hvidløg', 'hønsebouillon', 'gulerødder', 'kikærter', 'fondant'])('%s is asked about', (key) => {
    expect(isStaple({ key })).toBe(false)
  })
})
