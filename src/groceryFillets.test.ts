import { describe, expect, it } from 'vitest'
import { describeAmounts } from './grocery'

describe('describeAmounts', () => {
  it('turns a count of salmon into fillets with a weight to ask for', () => {
    expect(describeAmounts('laks', [{ qty: 3, unit: 'stk' }])).toBe('3 fileter, ca. 400 g')
  })
  it('turns a count of anchovies into fillets and tins', () => {
    expect(describeAmounts('ansjos', [{ qty: 8, unit: null }])).toBe('8 fileter, ca. 1 dåse')
    expect(describeAmounts('ansjos', [{ qty: 15, unit: null }])).toBe('15 fileter, ca. 2 dåser')
  })
  it('keeps weights as they are', () => {
    expect(describeAmounts('laks', [{ qty: 500, unit: 'g' }])).toBe('500 g')
    expect(describeAmounts('laks', [{ qty: 2, unit: 'stk' }, { qty: 200, unit: 'g' }])).toBe('2 fileter, ca. 250 g + 200 g')
  })
  it('leaves other items alone', () => {
    expect(describeAmounts('løg', [{ qty: 2, unit: 'stk' }])).toBe('2 stk')
  })
})
