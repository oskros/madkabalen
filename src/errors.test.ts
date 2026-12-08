import { beforeEach, describe, expect, it, vi } from 'vitest'

const db: { errors: ({ message: string; code?: string } | null)[]; calls: number } = { errors: [], calls: 0 }
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    rpc: async () => {
      db.calls++
      const error = db.errors.shift() ?? null
      return { data: error ? null : [{ id: 'r1', name: 'Lasagne', total: 1 }], error }
    },
  },
}))
import { browse } from './api'
import { DbError, FAILED_MESSAGE, OFFLINE_MESSAGE, TIMEOUT_MESSAGE, userMessage } from './errors'

const TIMEOUT = { message: 'canceling statement due to statement timeout', code: '57014' }

beforeEach(() => {
  db.errors = []
  db.calls = 0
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
