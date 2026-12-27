import { describe, expect, it } from 'vitest'
import type { UserDb } from '../supabase/functions/chat/handler'
import { BASE_KEYWORDS } from '../supabase/functions/_shared/voiceHints'
import {
  base64, COMMIT_MIN_BYTES, FINISH_TIMEOUT_MS, jwtFrom, listen, LIVE_MAX_SECONDS, LIVE_MODEL, liveCost, OPEN_TIMEOUT_MS, PCM_BYTES_PER_SECOND,
  type ListenDeps, type Sock,
} from '../supabase/functions/listen/relay'

class FakeSock implements Sock {
  sent: string[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  send(data: string) {
    if (this.closed) throw new Error('closed')
    this.sent.push(data)
  }
  close() {
    this.closed = true
  }
  receive(data: unknown) {
    this.onmessage?.({ data })
  }
  get events() {
    return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>)
  }
}

type Call = { fn: string; args?: Record<string, unknown> }

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
}

function setup(opts: { started?: number; key?: string | null; spent?: number; budget?: number; user?: boolean } = {}) {
  const calls: Call[] = []
  const logs: unknown[][] = []
  const rpc = async (fn: string, args?: Record<string, unknown>) => {
    calls.push({ fn, args })
    if (fn === 'my_household') return { data: 'h1', error: null }
    if (fn === 'begin_llm_request') return { data: opts.started ?? 0, error: null }
    if (fn === 'my_llm_budget') return { data: [{ spent_micro_usd: opts.spent ?? 1000, budget_micro_usd: opts.budget ?? 150000 }], error: null }
    return { data: null, error: null }
  }
  const query = (rows: unknown[]) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok) }
    for (const m of ['select', 'order', 'limit', 'in']) q[m] = () => q
    return q
  }
  const from = (table: string) => query(table === 'list_items' ? [{ name: 'Æbleflæsk' }] : [])
  const userDb = {
    from, rpc,
    auth: { getUser: async () => (opts.user === false ? { data: { user: null }, error: { code: 'bad_jwt' } } : { data: { user: { id: 'u1' } }, error: null }) },
  } as unknown as UserDb
  const upstreams: FakeSock[] = []
  const timers = new Map<number, () => void>()
  let nextTimer = 1
  const auths: string[] = []
  const deps: ListenDeps = {
    clients: (auth) => {
      auths.push(auth)
      return { userDb, adminDb: { from, rpc } }
    },
    openaiKey: opts.key === null ? undefined : (opts.key ?? 'sk-test'),
    upstream: () => {
      const up = new FakeSock()
      upstreams.push(up)
      return up
    },
    logError: (...a) => void logs.push(a),
    setTimer: (fn) => {
      timers.set(nextTimer, fn)
      return nextTimer++
    },
    clearTimer: (id) => void timers.delete(id as number),
  }
  const client = new FakeSock()
  const done = listen(client, 'header.payload.sig', deps)
  const fireTimers = () => {
    const all = [...timers.values()]
    timers.clear()
    for (const fn of all) fn()
  }
  return { calls, logs, deps, client, done, upstreams, auths, fireTimers, fns: () => calls.map((c) => c.fn) }
}

const pcm = (seconds: number) => new Uint8Array(Math.round(seconds * PCM_BYTES_PER_SECOND)).fill(1).buffer

async function opened(s: ReturnType<typeof setup>) {
  await flush()
  const up = s.upstreams[0]
  up.onopen?.()
  await flush()
  return up
}

const upstreamTypes = (up: FakeSock) => up.events.map((e) => e.type)
const clientEvents = (s: ReturnType<typeof setup>) => s.client.events

describe('live voice relay', () => {
  it('reads the session token from the socket protocols only', () => {
    expect(jwtFrom(['madplan-listen', 'jwt-a.b.c'])).toBe('a.b.c')
    expect(jwtFrom(['madplan-listen'])).toBeNull()
    expect(jwtFrom(['madplan-listen', 'jwt-a b'])).toBeNull()
  })

  it('opens a Danish live transcription with the food words and the household words as hints', async () => {
    const s = setup()
    const up = await opened(s)
    expect(s.auths).toEqual(['Bearer header.payload.sig'])
    expect(s.fns().slice(0, 3)).toEqual(['my_household', 'begin_llm_request', 'my_llm_budget'])
    const update = up.events[0] as { type: string; session: { type: string; audio: { input: { format: unknown; transcription: Record<string, unknown>; turn_detection: unknown } } } }
    expect(update.type).toBe('session.update')
    expect(update.session.type).toBe('transcription')
    expect(update.session.audio.input.format).toEqual({ type: 'audio/pcm', rate: 24000 })
    expect(update.session.audio.input.turn_detection).toBeNull()
    const t = update.session.audio.input.transcription
    expect(t.model).toBe(LIVE_MODEL)
    expect(t.languages).toEqual(['da'])
    expect(String(t.prompt)).toMatch(/indkøbsliste/)
    expect((t.keywords as string[]).slice(0, BASE_KEYWORDS.length)).toEqual(BASE_KEYWORDS)
    expect(t.keywords).toContain('Æbleflæsk')
    expect(clientEvents(s)).toEqual([{ type: 'ready' }])
  })

  it('forwards audio sent before OpenAI is ready, once the session is set up', async () => {
    const s = setup()
    s.client.receive(pcm(0.2))
    const up = await opened(s)
    expect(upstreamTypes(up)).toEqual(['session.update', 'input_audio_buffer.append'])
    expect(up.events[1].audio).toBe(base64(new Uint8Array(pcm(0.2))))
  })

  it('passes only audio, commit, finish and cancel through; a client session.update is dropped', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(JSON.stringify({ type: 'session.update', session: { audio: { input: { transcription: { model: 'gpt-4o-transcribe' } } } } }))
    s.client.receive(JSON.stringify({ type: 'input_audio_buffer.append', audio: 'AAAA' }))
    s.client.receive('{not json')
    expect(upstreamTypes(up)).toEqual(['session.update'])
  })

  it('commits a phrase only when it holds enough audio', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(new Uint8Array(COMMIT_MIN_BYTES - 2).buffer)
    s.client.receive(JSON.stringify({ type: 'commit' }))
    expect(upstreamTypes(up)).toEqual(['session.update', 'input_audio_buffer.append'])
    s.client.receive(new Uint8Array(2).buffer)
    s.client.receive(JSON.stringify({ type: 'commit' }))
    expect(upstreamTypes(up)).toEqual(['session.update', 'input_audio_buffer.append', 'input_audio_buffer.append', 'input_audio_buffer.commit'])
  })

  it('relays words as they come and the final text per phrase, without OpenAI details', async () => {
    const s = setup()
    const up = await opened(s)
    up.receive(JSON.stringify({ type: 'conversation.item.input_audio_transcription.delta', item_id: 'i1', content_index: 0, delta: 'Vi mangler ' }))
    up.receive(JSON.stringify({ type: 'input_audio_buffer.committed', item_id: 'i1', previous_item_id: null, event_id: 'e9' }))
    up.receive(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i1', transcript: 'Vi mangler rødkål.', usage: { type: 'duration', seconds: 2 } }))
    up.receive(JSON.stringify({ type: 'session.updated', session: {} }))
    expect(clientEvents(s).slice(1)).toEqual([
      { type: 'delta', item: 'i1', text: 'Vi mangler ' },
      { type: 'committed', item: 'i1', previous: null },
      { type: 'final', item: 'i1', text: 'Vi mangler rødkål.' },
    ])
  })

  it('on finish commits the tail, waits for its text, charges the seconds streamed and ends the Sous request once', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(pcm(15))
    s.client.receive(JSON.stringify({ type: 'finish' }))
    expect(upstreamTypes(up).at(-1)).toBe('input_audio_buffer.commit')
    expect(s.fns()).not.toContain('end_llm_request')
    up.receive(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i1', transcript: 'To liter letmælk.', usage: { type: 'duration', seconds: 14.2 } }))
    await s.done
    const usage = s.calls.find((c) => c.fn === 'record_llm_usage')?.args
    expect(usage).toEqual({ p_user: 'u1', p_household: 'h1', p_input: 0, p_output: 0, p_cache_read: 0, p_cache_write: 0, p_cost: liveCost(15), p_voice_seconds: 15 })
    expect(liveCost(15)).toBe(4250)
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
    expect(s.fns().indexOf('record_llm_usage')).toBeLessThan(s.fns().indexOf('end_llm_request'))
    expect(clientEvents(s).at(-1)).toEqual({ type: 'done', budget: { spent: 1000, budget: 150000 } })
    expect(s.client.closed).toBe(true)
    expect(up.closed).toBe(true)
  })

  it('charges what OpenAI reports when it is more than the audio sent', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(pcm(2))
    s.client.receive(JSON.stringify({ type: 'finish' }))
    up.receive(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'i1', transcript: 'Ja.', usage: { type: 'duration', seconds: 3.4 } }))
    await s.done
    expect(s.calls.find((c) => c.fn === 'record_llm_usage')?.args?.p_voice_seconds).toBe(4)
  })

  it('stops waiting for the last text after a timeout and still ends the request', async () => {
    const s = setup()
    await opened(s)
    s.client.receive(pcm(1))
    s.client.receive(JSON.stringify({ type: 'finish' }))
    await flush()
    expect(s.fns()).not.toContain('end_llm_request')
    expect(FINISH_TIMEOUT_MS).toBeGreaterThan(0)
    s.fireTimers()
    await s.done
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
  })

  it('cuts the audio at the cap, tells the app and finishes', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(pcm(LIVE_MAX_SECONDS + 3))
    s.client.receive(pcm(1))
    const sentBytes = up.events.filter((e) => e.type === 'input_audio_buffer.append').reduce((n, e) => n + atob(String(e.audio)).length, 0)
    expect(sentBytes).toBe(LIVE_MAX_SECONDS * PCM_BYTES_PER_SECOND)
    expect(clientEvents(s)).toContainEqual({ type: 'cap' })
    expect(upstreamTypes(up).at(-1)).toBe('input_audio_buffer.commit')
  })

  it('shortens the cap to what is left of the day budget', async () => {
    const s = setup({ spent: 150000 - liveCost(4), budget: 150000 })
    const up = await opened(s)
    s.client.receive(pcm(10))
    const sentBytes = up.events.filter((e) => e.type === 'input_audio_buffer.append').reduce((n, e) => n + atob(String(e.audio)).length, 0)
    expect(sentBytes).toBe(4 * PCM_BYTES_PER_SECOND)
  })

  it('on cancel closes OpenAI at once and charges what was streamed', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(pcm(3))
    s.client.receive(JSON.stringify({ type: 'cancel' }))
    await s.done
    expect(up.closed).toBe(true)
    expect(s.calls.find((c) => c.fn === 'record_llm_usage')?.args?.p_voice_seconds).toBe(3)
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
  })

  it('ends the request when the app goes away mid-sentence', async () => {
    const s = setup()
    await opened(s)
    s.client.receive(pcm(1))
    s.client.onclose?.()
    await s.done
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
  })

  it('tells the app when OpenAI drops the stream, and still ends the request', async () => {
    const s = setup()
    const up = await opened(s)
    up.onclose?.()
    await s.done
    expect(clientEvents(s)).toContainEqual({ type: 'error' })
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
  })

  it('gives up when OpenAI does not open in time', async () => {
    const s = setup()
    await flush()
    expect(OPEN_TIMEOUT_MS).toBeGreaterThan(0)
    s.fireTimers()
    await s.done
    expect(clientEvents(s)).toContainEqual({ type: 'error' })
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
  })

  it.each([
    [-1, 403, 'Sous er ikke slået til for jeres familie.'],
    [-3, 429, 'Sous har fri resten af dagen.'],
    [-4, 409, 'Sous svarer allerede.'],
  ])('refuses admission %i without opening OpenAI or ending a request it never began', async (started, status, error) => {
    const s = setup({ started })
    await s.done
    expect(s.upstreams).toHaveLength(0)
    expect(clientEvents(s)[0]).toMatchObject({ type: 'refused', status, error })
    expect(s.fns()).not.toContain('end_llm_request')
    expect(s.fns()).not.toContain('record_llm_usage')
  })

  it('refuses without a session or without a key, before admission', async () => {
    const noUser = setup({ user: false })
    await noUser.done
    expect(clientEvents(noUser)[0]).toMatchObject({ type: 'refused', status: 401 })
    const noKey = setup({ key: null })
    await noKey.done
    expect(clientEvents(noKey)[0]).toMatchObject({ type: 'refused', status: 503 })
    expect(noKey.fns()).not.toContain('begin_llm_request')
  })

  it('logs no transcript, audio or words', async () => {
    const s = setup()
    const up = await opened(s)
    s.client.receive(pcm(1))
    up.receive(JSON.stringify({ type: 'conversation.item.input_audio_transcription.failed', item_id: 'i1', error: { code: 'x', message: 'Vi mangler rødkål' } }))
    up.receive(JSON.stringify({ type: 'error', error: { code: 'invalid_value', message: 'keyword Rødkål' } }))
    up.onclose?.()
    await s.done
    expect(JSON.stringify(s.logs)).not.toMatch(/rødkål|Rødkål|AQEB/)
  })
})
