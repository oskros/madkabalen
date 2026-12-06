import { describe, expect, it } from 'vitest'
import { isStaple } from './staples'

describe('isStaple', () => {
  it.each([
    ['spidskommen', 'spice'],
    ['olivenolie', 'oil'],
    ['honning', 'other'],
    ['hvidløg', 'vegetable'],
    ['tahin', 'other'],
    ['balsamico', 'other'],
    ['æblecidereddike', 'other'],
    ['hønsebouillon', 'other'],
    ['kalvefond', 'other'],
  ])('%s is something you check at home', (key, category) => {
    expect(isStaple({ key, category })).toBe(true)
  })

  it.each([
    ['gulerødder', 'vegetable'],
    ['hakket oksekød', 'meat'],
    ['fondant', 'other'],
    ['kikærter', 'legume'],
  ])('%s goes on the shopping list', (key, category) => {
    expect(isStaple({ key, category })).toBe(false)
  })
})
