import { describe, expect, it } from 'vitest'
import { planLoads } from './planLoads'

describe('planLoads', () => {
  it('drops a reload that started before Skub en dag saved, so the plan keeps its new last evening', () => {
    const loads = planLoads()
    const before = loads.start()!
    loads.saveStarted()
    expect(loads.saveEnded()).toBe(false)
    expect(loads.fresh(before)).toBe(false)
  })

  it('holds a reload asked for during a save and runs it once the last save is done', () => {
    const loads = planLoads()
    loads.saveStarted()
    loads.saveStarted()
    expect(loads.start()).toBeNull()
    expect(loads.saveEnded()).toBe(false)
    expect(loads.saveEnded()).toBe(true)
    const after = loads.start()!
    expect(loads.fresh(after)).toBe(true)
  })

  it('keeps only the newest of two reloads', () => {
    const loads = planLoads()
    const first = loads.start()!
    const second = loads.start()!
    expect(loads.fresh(first)).toBe(false)
    expect(loads.fresh(second)).toBe(true)
  })
})
