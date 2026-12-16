import { beforeEach, describe, expect, it, vi } from 'vitest'

const db: { errors: ({ message: string; code?: string } | null)[]; calls: number; names: string[] } = { errors: [], calls: 0, names: [] }
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    from: () => ({ select: async () => ({ data: [], error: null }) }),
    rpc: async (name: string) => {
      if (name === 'household_staples') return { data: [], error: null }
      db.calls++
      db.names.push(name)
      const error = db.errors.shift() ?? null
      return { data: error ? null : [{ id: 'r1', name: 'Lasagne', total: 1 }], error }
    },
  },
}))
import { browse, loadPools, recipeSources } from './api'
import { DEFAULT_PLAN_SETTINGS } from './types'
import { DbError, FAILED_MESSAGE, OFFLINE_MESSAGE, TIMEOUT_MESSAGE, userMessage } from './errors'

const TIMEOUT = { message: 'canceling statement due to statement timeout', code: '57014' }

beforeEach(() => {
  db.errors = []
  db.calls = 0
  db.names = []
})

describe('userMessage', () => {
  it('turns a statement timeout into Danish', () => {
    expect(userMessage(new DbError(TIMEOUT.message, TIMEOUT.code), true)).toBe(TIMEOUT_MESSAGE)
  })
  it('turns a failed fetch into no connection', () => {
    expect(userMessage(new DbError('TypeError: Failed to fetch', ''), true)).toBe(OFFLINE_MESSAGE)
    expect(userMessage(new TypeError('Failed to fetch'), true)).toBe(OFFLINE_MESSAGE)
    expect(userMessage(new DbError('whatever'), false)).toBe(OFFLINE_MESSAGE)
  })
  it('hides other raw database errors', () => {
    expect(userMessage(new DbError('permission denied for table recipes', '42501'), true)).toBe(FAILED_MESSAGE)
  })
  it('keeps the app\'s own messages', () => {
    expect(userMessage(new Error('Fandt ikke en anden ret.'), true)).toBe('Fandt ikke en anden ret.')
  })
})

describe('browse', () => {
  it('tries once more after a timeout', async () => {
    db.errors = [TIMEOUT]
    expect((await browse({})).recipes.map((r) => r.id)).toEqual(['r1'])
    expect(db.calls).toBe(2)
  })
  it('gives up after a second timeout', async () => {
    db.errors = [TIMEOUT, TIMEOUT]
    await expect(browse({})).rejects.toThrow('statement timeout')
    expect(db.calls).toBe(2)
  })
  it('does not retry other errors', async () => {
    db.errors = [{ message: 'invalid filters', code: 'P0001' }]
    await expect(browse({})).rejects.toThrow('invalid filters')
    expect(db.calls).toBe(1)
  })
})

describe('plan_candidates', () => {
  it('tries a pool once more after a timeout', async () => {
    db.errors = [TIMEOUT]
    const pools = await loadPools(DEFAULT_PLAN_SETTINGS, [], 12)
    expect(pools.mains.map((r) => r.id)).toEqual(['r1'])
    expect(db.names).toEqual(['plan_candidates', 'plan_candidates', 'plan_candidates'])
  })
  it('shows the timeout after a second one', async () => {
    db.errors = [TIMEOUT, null, TIMEOUT]
    const failed = await loadPools(DEFAULT_PLAN_SETTINGS, [], 12).catch((e: unknown) => e)
    expect(userMessage(failed, true)).toBe(TIMEOUT_MESSAGE)
    expect(db.calls).toBe(3)
  })
  it('does not retry other errors', async () => {
    db.errors = [{ message: 'too many avoided ingredients', code: 'MP413' }]
    await expect(loadPools(DEFAULT_PLAN_SETTINGS, [], 12)).rejects.toThrow('too many avoided')
    expect(db.calls).toBe(2)
  })
})

describe('recipe_sources', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) })
  })
  it('tries once more after a timeout', async () => {
    db.errors = [TIMEOUT]
    expect(await recipeSources()).toHaveLength(1)
    expect(db.names).toEqual(['recipe_sources', 'recipe_sources'])
  })
  it('does not retry other errors', async () => {
    db.errors = [{ message: 'permission denied', code: '42501' }]
    await expect(recipeSources()).rejects.toThrow('permission denied')
    expect(db.calls).toBe(1)
  })
})
