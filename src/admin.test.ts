import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { fn: string; args: unknown }[] = []
let answer: { data: unknown; error: { message: string; code?: string } | null } = { data: null, error: null }
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async (fn: string, args?: unknown) => {
      calls.push({ fn, args })
      return answer
    },
  },
}))
import { allowEmail, allowlist, disallowEmail, familyStats, isAdmin, userStats } from './api'
import { emailProblem, normalizeEmail, numericDate, shortDate } from './admin'

beforeEach(() => {
  calls.length = 0
  answer = { data: null, error: null }
})

describe('admin api', () => {
  it('asks the database whether the account is an admin', async () => {
    answer = { data: true, error: null }
    expect(await isAdmin()).toBe(true)
    expect(calls).toEqual([{ fn: 'is_admin', args: undefined }])
  })

  it('reads the allowlist, the user counts and the family counts', async () => {
    answer = { data: [{ email: 'a@example.test', added_at: '2026-12-01T10:00:00Z', has_account: true }], error: null }
    expect(await allowlist()).toHaveLength(1)
    answer = { data: [], error: null }
    expect(await userStats()).toEqual([])
    expect(await familyStats()).toEqual([])
    expect(calls.map((c) => c.fn)).toEqual(['admin_allowlist', 'admin_user_stats', 'admin_family_stats'])
  })

  it('adds and removes an email', async () => {
    await allowEmail('new@example.test')
    await disallowEmail('old@example.test')
    expect(calls).toEqual([
      { fn: 'admin_allowlist_add', args: { p_email: 'new@example.test' } },
      { fn: 'admin_allowlist_remove', args: { p_email: 'old@example.test' } },
    ])
  })

  it.each([
    ['MP409', 'Står allerede på listen.'],
    ['MP422', 'Ugyldig e-mail.'],
    ['MP413', 'Listen er fuld.'],
  ])('says what %s means when adding', async (code, text) => {
    answer = { data: null, error: { message: 'x', code } }
    await expect(allowEmail('a@example.test')).rejects.toThrow(text)
  })

  it('passes a refused call on', async () => {
    answer = { data: null, error: { message: 'not an app admin', code: '42501' } }
    await expect(allowlist()).rejects.toThrow('not an app admin')
    await expect(disallowEmail('a@example.test')).rejects.toThrow('not an app admin')
  })
})

describe('allowlist input', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ny@Example.TEST ')).toBe('ny@example.test')
  })

  it.each(['', 'nope', 'a@b', 'a b@c.dk', '@c.dk', 'a@@c.dk', 'a@c.'])('rejects %j', (email) => {
    expect(emailProblem(email, [])).toBe('Ugyldig e-mail.')
  })

  it('rejects an email already listed, whatever its case', () => {
    expect(emailProblem(' A@Example.test', ['a@example.test'])).toBe('Står allerede på listen.')
    expect(emailProblem('b@example.test', ['a@example.test'])).toBeNull()
  })

  it('shows the year only outside the current one', () => {
    const now = new Date('2026-12-14T12:00:00Z')
    expect(shortDate('2026-12-03T12:00:00Z', now)).toBe('3. dec.')
    expect(shortDate('2025-11-03T12:00:00Z', now)).toBe('3. nov. 2025')
    expect(shortDate(null, now)).toBe('aldrig')
    expect(numericDate('2026-12-03T12:00:00Z', now)).toBe('3.12.')
    expect(numericDate('2025-11-03T12:00:00Z', now)).toBe('3.11.2025')
  })
})
