import { describe, expect, it } from 'vitest'
import type { Household } from './api'
import { existingSetup, firstSetupStep, markSetupSeen, nextLabel, onboardedKey, settingsEmpty, setupSeen, setupSteps, stepChanged } from './onboarding'

const FRESH = {
  id: 'h1', name: 'Rosendal', servings: 4, adults: 2, child_ages: [], avoid_groups: [], avoid: [], allergies: [], source_weights: {},
  invite_code: 'abc', invite_expires_at: '2030-01-01T00:00:00Z', llm_enabled: false, frozen_fish: false, dinner_time: '18:00', max_minutes: null, store_order: [],
} as unknown as Household

const memory = (entries: [string, string][] = []) => {
  const data = new Map(entries)
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

describe('setup steps', () => {
  it('walks a new family through diet, allergies and dinner time, then reminders', () => {
    expect(setupSteps('creator', true)).toEqual(['familie', 'kost', 'allergier', 'middagstid', 'paamindelser'])
    expect(firstSetupStep('creator')).toBe(1)
  })

  it('shows a joiner the family settings instead of asking for them', () => {
    expect(setupSteps('joiner', true)).toEqual(['familie', 'oversigt', 'paamindelser'])
    expect(firstSetupStep('joiner')).toBe(1)
  })

  it('leaves the family step out for families that already exist', () => {
    expect(setupSteps('existing', true)).toEqual(['kost', 'allergier', 'middagstid', 'paamindelser'])
    expect(firstSetupStep('existing')).toBe(0)
  })

  it('asks about reminders last, and only when the app can send them', () => {
    for (const role of ['creator', 'joiner', 'existing'] as const) {
      expect(setupSteps(role, true).at(-1)).toBe('paamindelser')
      expect(setupSteps(role, false)).not.toContain('paamindelser')
    }
  })

  it('offers to skip a step until something on it changes', () => {
    expect(nextLabel(false, false)).toBe('Spring over')
    expect(nextLabel(true, false)).toBe('Næste')
    expect(nextLabel(false, true)).toBe('Færdig')
    expect(nextLabel(true, true)).toBe('Færdig')
  })

  it('counts a step as changed only by its own settings', () => {
    expect(stepChanged('kost', FRESH, { ...FRESH, avoid_groups: ['pork'] })).toBe(true)
    expect(stepChanged('kost', FRESH, { ...FRESH, allergies: ['milk'] })).toBe(false)
    expect(stepChanged('allergier', FRESH, { ...FRESH, avoid: ['koriander'] })).toBe(true)
    expect(stepChanged('middagstid', FRESH, { ...FRESH, max_minutes: 45 })).toBe(true)
    expect(stepChanged('oversigt', FRESH, { ...FRESH, allergies: ['nuts'] })).toBe(true)
    expect(stepChanged('paamindelser', FRESH, { ...FRESH, name: 'Andet' })).toBe(false)
  })
})

describe('setup for families from before it existed', () => {
  it('treats a family as empty while every Madplan setting holds its starting value', () => {
    expect(settingsEmpty(FRESH)).toBe(true)
    const bigger: Household = { ...FRESH, adults: 4, child_ages: [3] }
    expect(settingsEmpty(bigger)).toBe(true)
  })

  it('treats any Madplan setting as a family that has set things up', () => {
    expect(settingsEmpty({ ...FRESH, avoid_groups: ['pork'] })).toBe(false)
    expect(settingsEmpty({ ...FRESH, avoid: ['koriander'] })).toBe(false)
    expect(settingsEmpty({ ...FRESH, allergies: ['milk'] })).toBe(false)
    expect(settingsEmpty({ ...FRESH, dinner_time: '17:30' })).toBe(false)
    expect(settingsEmpty({ ...FRESH, max_minutes: 30 })).toBe(false)
    expect(settingsEmpty({ ...FRESH, frozen_fish: true })).toBe(false)
    expect(settingsEmpty({ ...FRESH, source_weights: { 'valdemarsro.dk': 'mere' } })).toBe(false)
  })

  it('shows setup once, and only to an empty family', () => {
    const storage = memory()
    expect(existingSetup(FRESH, setupSeen(storage, 'u1'))).toBe('existing')
    markSetupSeen(storage, 'u1')
    expect(storage.data.has(onboardedKey('u1'))).toBe(true)
    expect(existingSetup(FRESH, setupSeen(storage, 'u1'))).toBeNull()
    expect(existingSetup(FRESH, setupSeen(storage, 'u2'))).toBe('existing')
    expect(existingSetup({ ...FRESH, allergies: ['milk'] }, false)).toBeNull()
  })

  it('does not show setup when storage cannot be read', () => {
    const broken = { getItem: () => { throw new Error('blocked') } }
    expect(setupSeen(broken, 'u1')).toBe(true)
    expect(() => markSetupSeen({ setItem: () => { throw new Error('full') } }, 'u1')).not.toThrow()
  })
})
