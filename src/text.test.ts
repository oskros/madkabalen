import { describe, expect, it } from 'vitest'
import { capitalise, formatAmount, itemName, listText } from './text'

describe('capitalise', () => {
  it('uppercases the first letter only', () => {
    expect(capitalise('æbler og pærer')).toBe('Æbler og pærer')
    expect(capitalise('Mælk')).toBe('Mælk')
    expect(capitalise('')).toBe('')
  })
})

describe('itemName', () => {
  it('lowercases the first letter of a plainly written name', () => {
    expect(itemName('Citron')).toBe('citron')
    expect(itemName('Rød peberfrugt')).toBe('rød peberfrugt')
    expect(itemName('Æg')).toBe('æg')
    expect(itemName('Ø')).toBe('ø')
  })
  it('keeps names with capitals inside', () => {
    expect(itemName('Earl Grey')).toBe('Earl Grey')
    expect(itemName('PH')).toBe('PH')
    expect(itemName('iPhone-oplader')).toBe('iPhone-oplader')
  })
  it('leaves lowercase and empty names alone', () => {
    expect(itemName('smør')).toBe('smør')
    expect(itemName('')).toBe('')
  })
})

describe('listText', () => {
  it('joins with commas and a final word', () => {
    expect(listText([])).toBe('')
    expect(listText(['fisk'])).toBe('fisk')
    expect(listText(['fisk', 'kød'])).toBe('fisk og kød')
    expect(listText(['1', '2', '3'])).toBe('1, 2 og 3')
    expect(listText(['laks', 'torsk'], 'eller')).toBe('laks eller torsk')
  })
})

describe('formatAmount', () => {
  it('writes quantity and unit the Danish way', () => {
    expect(formatAmount(null, 'kg')).toBe('')
    expect(formatAmount(2, null)).toBe('2')
    expect(formatAmount(1.5, 'kg')).toBe('1½ kg')
    expect(formatAmount(0.25, 'l')).toBe('¼ l')
    expect(formatAmount(1.2, 'dl')).toBe('1,2 dl')
  })
})
