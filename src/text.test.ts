import { describe, expect, it } from 'vitest'
import { capitalise, formatAmount, itemName, listText, withKnownName } from './text'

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

describe('formatAmount units', () => {
  it('uses the plural unit above one (fuldkornsrugbrød 4 skive)', () => {
    expect(formatAmount(4, 'skive')).toBe('4 skiver')
    expect(formatAmount(1.5, 'skive')).toBe('1½ skiver')
    expect(formatAmount(2, 'dåse')).toBe('2 dåser')
  })
  it('keeps the singular for one or less, and units without a plural', () => {
    expect(formatAmount(1, 'skive')).toBe('1 skive')
    expect(formatAmount(0.5, 'skive')).toBe('½ skive')
    expect(formatAmount(3, 'fed')).toBe('3 fed')
    expect(formatAmount(500, 'g')).toBe('500 g')
  })
})

describe('withKnownName', () => {
  const WORCESTERSHIRE = { shown: 'Worcestershiresauce' }

  it('shows the known name first and the written word in brackets', () => {
    expect(withKnownName('2 spsk engelsk sauce, gerne Lea & Perrins', { at: 7, len: 13, ...WORCESTERSHIRE }))
      .toBe('2 spsk worcestershiresauce (engelsk sauce), gerne Lea & Perrins')
  })

  it('capitalises the known name only where the written word had a capital, and writes the bracketed word lowercase', () => {
    expect(withKnownName('Engelsk Sovs', { at: 0, len: 12, ...WORCESTERSHIRE })).toBe('Worcestershiresauce (engelsk sovs)')
    expect(withKnownName('1 Courgette', { at: 2, len: 9, shown: 'squash' })).toBe('1 Squash (courgette)')
  })

  it('follows the written word whatever the casing of the known name', () => {
    expect(withKnownName('Courgetter i tern', { at: 0, len: 10, shown: 'squash' })).toBe('Squash (courgetter) i tern')
    expect(withKnownName('2 courgetter i tern', { at: 2, len: 10, shown: 'squash' })).toBe('2 squash (courgetter) i tern')
  })

  it('puts the known name in place of the written word in replace mode', () => {
    expect(withKnownName('400 g butter beans, drænede', { at: 6, len: 12, shown: 'Butterbeans', mode: 'replace' })).toBe('400 g butterbeans, drænede')
    expect(withKnownName('2 dåser bønner evt. smørbønner', { at: 20, len: 10, shown: 'Butterbeans', mode: 'replace' })).toBe('2 dåser bønner evt. butterbeans')
    expect(withKnownName('Smørbønner, skyllede', { at: 0, len: 10, shown: 'Butterbeans', mode: 'replace' })).toBe('Butterbeans, skyllede')
    expect(withKnownName('Jordnødder, hakkede', { at: 0, len: 10, shown: 'peanuts', mode: 'replace' })).toBe('Peanuts, hakkede')
    expect(withKnownName('2 dåser smørbønner', { at: 8, len: 10, shown: 'Butterbeans', mode: 'brackets' })).toBe('2 dåser butterbeans (smørbønner)')
  })

  it('leaves the line as written without a note or with one that does not fit', () => {
    expect(withKnownName('2 spsk engelsk sauce', null)).toBe('2 spsk engelsk sauce')
    expect(withKnownName('2 spsk engelsk sauce', undefined)).toBe('2 spsk engelsk sauce')
    expect(withKnownName('kort', { at: 2, len: 13, ...WORCESTERSHIRE })).toBe('kort')
    expect(withKnownName('kort', { at: -1, len: 2, ...WORCESTERSHIRE })).toBe('kort')
  })
})
