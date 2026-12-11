import { describe, expect, it, vi } from 'vitest'
import { enableSetupReminders, pendingSetup, setupSteps, SETUP_MUTED } from './onboarding'

describe('reminders turned on in setup', () => {
  it('keeps thawing, prep and cooking on and stores every other kind as muted', async () => {
    const save = vi.fn(async () => {})
    expect(await enableSetupReminders(async () => 'on', save)).toEqual({ state: 'on', pending: false })
    expect(save).toHaveBeenCalledWith(['start', 'plan', 'rating', 'list'])
    expect(SETUP_MUTED).toEqual(['start', 'plan', 'rating', 'list'])
  })

  it('stores no mutes when the device did not turn reminders on', async () => {
    const save = vi.fn(async () => {})
    for (const state of ['off', 'blocked', 'unsupported'] as const) {
      expect(await enableSetupReminders(async () => state, save)).toEqual({ state, pending: false })
    }
    expect(save).not.toHaveBeenCalled()
  })

  it('reports the mutes as still owed when saving them fails after subscribing', async () => {
    const result = await enableSetupReminders(async () => 'on', async () => { throw new Error('offline') })
    expect(result).toEqual({ state: 'on', pending: true })
  })
})

describe('setup steps', () => {
  it('walks a new family through diet, allergies and dinner time, then reminders', () => {
    expect(setupSteps('creator', true)).toEqual(['kost', 'allergier', 'middagstid', 'paamindelser'])
  })

  it('shows a joiner the family settings, then reminders', () => {
    expect(setupSteps('joiner', true)).toEqual(['oversigt', 'paamindelser'])
  })

  it('asks about reminders last, and only when the app can send them', () => {
    for (const role of ['creator', 'joiner'] as const) {
      expect(setupSteps(role, true).at(-1)).toBe('paamindelser')
      expect(setupSteps(role, false)).not.toContain('paamindelser')
    }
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
