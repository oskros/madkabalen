import { describe, expect, it } from 'vitest'
import { firstSetupStep, nextAction, pendingSetup, setupSteps, stepChanged } from './onboarding'

const FRESH = { name: 'Rosendal', avoid_groups: [], allergies: [], avoid: [], dinner_time: '18:00' }

describe('setup steps', () => {
  it('walks a new family through diet, allergies and dinner time, then reminders', () => {
    expect(setupSteps('creator', true)).toEqual(['familie', 'kost', 'allergier', 'middagstid', 'paamindelser'])
    expect(firstSetupStep('creator')).toBe(1)
  })

  it('shows a joiner the family settings, then reminders, starting at the summary', () => {
    expect(setupSteps('joiner', true)).toEqual(['oversigt', 'paamindelser'])
    expect(firstSetupStep('joiner')).toBe(0)
  })

  it('asks about reminders last, and only when the app can send them', () => {
    for (const role of ['creator', 'joiner'] as const) {
      expect(setupSteps(role, true).at(-1)).toBe('paamindelser')
      expect(setupSteps(role, false)).not.toContain('paamindelser')
    }
  })

  it('offers to skip a step until something on it changes', () => {
    expect(nextAction('kost', false, false)).toEqual({ label: 'Spring over', skip: true })
    expect(nextAction('kost', true, false)).toEqual({ label: 'Næste', skip: false })
    expect(nextAction('middagstid', false, true)).toEqual({ label: 'Færdig', skip: false })
  })

  it('goes on from the view-only summary without offering to skip it', () => {
    expect(nextAction('oversigt', false, false)).toEqual({ label: 'Næste', skip: false })
    expect(nextAction('oversigt', false, true)).toEqual({ label: 'Færdig', skip: false })
  })

  it('counts a step as changed only by its own settings', () => {
    expect(stepChanged('kost', FRESH, { ...FRESH, avoid_groups: ['pork'] })).toBe(true)
    expect(stepChanged('kost', FRESH, { ...FRESH, allergies: ['milk'] })).toBe(false)
    expect(stepChanged('allergier', FRESH, { ...FRESH, avoid: ['koriander'] })).toBe(true)
    expect(stepChanged('middagstid', FRESH, { ...FRESH, dinner_time: '17:30' })).toBe(true)
    expect(stepChanged('oversigt', FRESH, { ...FRESH, allergies: ['nuts'] })).toBe(false)
  })
})

describe('who gets setup', () => {
  const me = (creator: boolean) => ({ is_me: true, is_creator: creator })
  const other = (creator: boolean) => ({ is_me: false, is_creator: creator })

  it('shows nothing once the person finished or skipped it', () => {
    expect(pendingSetup(true, [me(true)])).toBeNull()
    expect(pendingSetup(true, [me(false), other(true)])).toBeNull()
  })

  it('resumes the creator steps for the family creator, and the summary for anyone else', () => {
    expect(pendingSetup(false, [me(true), other(false)])).toBe('creator')
    expect(pendingSetup(false, [other(true), me(false)])).toBe('joiner')
  })

  it('falls back to the summary when the members are unknown', () => {
    expect(pendingSetup(false, [])).toBe('joiner')
  })
})
