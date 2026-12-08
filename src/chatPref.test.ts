import { beforeEach, describe, expect, it, vi } from 'vitest'

const db: { read: (rows: { chat_off: boolean }[]) => void; upsertError: { message: string } | null } = { read: () => {}, upsertError: null }
vi.mock('./supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        limit: () => new Promise((resolve) => {
          db.read = (rows) => resolve({ data: rows, error: null })
        }),
      }),
      upsert: async () => ({ error: db.upsertError }),
    }),
  },
}))
import { chatOffNow, loadChatPref, resetChatPref, setChatOff } from './chatPref'

const tick = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  resetChatPref()
  db.upsertError = null
})

describe('Chat med Sous', () => {
  it('takes the saved choice when nobody toggled', async () => {
    loadChatPref()
    db.read([{ chat_off: true }])
    await tick()
    expect(chatOffNow()).toBe(true)
  })

  it('keeps a toggle made before the saved choice arrives', async () => {
    loadChatPref()
    await setChatOff(true)
    db.read([{ chat_off: false }])
    await tick()
    expect(chatOffNow()).toBe(true)
  })

  it('puts the toggle back when saving fails', async () => {
    db.upsertError = { message: 'nope' }
    await expect(setChatOff(true)).rejects.toThrow()
    expect(chatOffNow()).toBe(false)
  })
})
