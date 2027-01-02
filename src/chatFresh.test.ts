import { beforeEach, describe, expect, it, vi } from 'vitest'

const db: { messages: Record<string, unknown>[]; prefs: Record<string, unknown>[]; rpcs: string[]; rpcError: { message: string } | null } = { messages: [], prefs: [], rpcs: [], rpcError: null }
vi.mock('./supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => {} },
    from: (table: string) => ({
      select: () => ({
        order: () => ({ limit: async () => ({ data: table === 'chat_messages' ? [...db.messages] : [], error: null }) }),
        limit: async () => ({ data: table === 'person_prefs' ? db.prefs : [], error: null }),
      }),
    }),
    rpc: async (fn: string) => {
      db.rpcs.push(fn)
      return { data: null, error: db.rpcError }
    },
  },
}))
import { chatMessages, startFreshChat } from './api'

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
const msg = (id: string, hours: number) => ({ id, role: 'user', content: id, changes: [], created_at: ago(hours) })

beforeEach(() => {
  db.messages = []
  db.prefs = []
  db.rpcs = []
  db.rpcError = null
})

describe('chatMessages', () => {
  it('shows the current conversation oldest first, without messages from before a three-hour pause', async () => {
    db.messages = [msg('nyeste', 0.5), msg('før', 1), msg('i går', 20)]
    expect((await chatMessages()).map((m) => m.id)).toEqual(['før', 'nyeste'])
  })

  it('shows the empty start after three quiet hours', async () => {
    db.messages = [msg('sidst', 3.1), msg('før', 3.5)]
    expect(await chatMessages()).toEqual([])
  })

  it('shows nothing from before Ny samtale, on any device', async () => {
    db.messages = [msg('efter', 0.1), msg('før', 0.3)]
    db.prefs = [{ chat_fresh_from: ago(0.2) }]
    expect((await chatMessages()).map((m) => m.id)).toEqual(['efter'])
  })

  it('puts the question before its answer when both were stored in the same instant', async () => {
    const at = ago(0.1)
    const q = { id: 'spørgsmål', role: 'user', content: 'Byt torsdag', changes: [], created_at: at }
    const a = { id: 'svar', role: 'assistant', content: 'Byttet.', changes: [], created_at: at }
    db.messages = [a, q, msg('før', 0.2)]
    expect((await chatMessages()).map((m) => m.id)).toEqual(['før', 'spørgsmål', 'svar'])
    db.messages = [q, a, msg('før', 0.2)]
    expect((await chatMessages()).map((m) => m.id)).toEqual(['før', 'spørgsmål', 'svar'])
  })
})

describe('startFreshChat', () => {
  it('stores the reset on the server', async () => {
    await startFreshChat()
    expect(db.rpcs).toEqual(['start_fresh_chat'])
  })

  it('fails loudly so the chat can restore the conversation', async () => {
    db.rpcError = { message: 'nede' }
    await expect(startFreshChat()).rejects.toThrow('nede')
  })
})
