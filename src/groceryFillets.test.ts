import { describe, expect, it } from 'vitest'
import { describeAmounts } from './grocery'
import { factsFor } from './testFixtures'

describe('describeAmounts', () => {
  it('turns a count of salmon into fillets with a weight to ask for', () => {
    expect(describeAmounts([{ qty: 3, unit: 'stk' }], factsFor('laks'))).toBe('3 fileter, ca. 400 g')
  })
  it('turns a count of anchovies into fillets and tins', () => {
    expect(describeAmounts([{ qty: 8, unit: null }], factsFor('ansjos'))).toBe('8 fileter, ca. 1 dåse')
    expect(describeAmounts([{ qty: 15, unit: null }], factsFor('ansjos'))).toBe('15 fileter, ca. 2 dåser')
  })
  it('keeps weights as they are', () => {
    expect(describeAmounts([{ qty: 500, unit: 'g' }], factsFor('laks'))).toBe('500 g')
    expect(describeAmounts([{ qty: 2, unit: 'stk' }, { qty: 200, unit: 'g' }], factsFor('laks'))).toBe('2 fileter, ca. 250 g + 200 g')
  })
  it('leaves other items alone', () => {
    expect(describeAmounts([{ qty: 2, unit: 'stk' }], factsFor('løg'))).toBe('2 stk')
  })

  it('adds loose weight to whole tins of the same thing', () => {
    expect(describeAmounts([{ qty: 1, unit: 'dåse' }, { qty: 300, unit: 'g' }], factsFor('hakkede tomater'))).toBe('2 dåser, ca. 700 g')
    expect(describeAmounts([{ qty: 1, unit: 'dåse' }, { qty: 400, unit: 'g' }], factsFor('hakkede tomater'))).toBe('2 dåser')
    expect(describeAmounts([{ qty: 1, unit: 'dåse' }, { qty: 20, unit: 'g' }], factsFor('tomatpuré'))).toBe('2 dåser, ca. 90 g')
    expect(describeAmounts([{ qty: 1, unit: 'dåse' }, { qty: 2, unit: 'dl' }], factsFor('kokosmælk'))).toBe('2 dåser, ca. 6 dl')
  })
  it('leaves loose weight alone when there is no tin to add it to', () => {
    expect(describeAmounts([{ qty: 75, unit: 'g' }], factsFor('kikærter'))).toBe('75 g')
  })
})
