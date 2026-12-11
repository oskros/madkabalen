import { describe, expect, it } from 'vitest'
import { settingsSummary } from './PlanSettings'
import type { PlanSettings } from './types'

const base: PlanSettings = { days: 4, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] }

describe('settingsSummary', () => {
  it('leaves out the default side rule', () => {
    expect(settingsSummary(base)).toBe('')
    expect(settingsSummary({ ...base, sides: 'needed', vegDays: 1 })).not.toContain('tilbehør')
  })
  it('names sides only when chosen for every day', () => {
    expect(settingsSummary({ ...base, sides: 'always' })).toBe('tilbehør hver dag')
  })
})
