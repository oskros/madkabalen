import { describe, expect, it, vi } from 'vitest'
import { settingsSummary } from './PlanSettings'
import type { PlanSettings } from './types'

vi.mock('./api', () => ({}))

const base: PlanSettings = { days: 4, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] }

describe('settingsSummary', () => {
  it('is empty for a plan with no rules', () => {
    expect(settingsSummary(base)).toBe('')
  })
})
