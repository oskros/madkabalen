import { describe, expect, it } from 'vitest'
import type { UserDb } from '../supabase/functions/chat/handler'
import { handleVoice, isVoicePath, TRANSCRIBE_MODEL, TRANSCRIBE_URL, VOICE_MAX_BYTES, voiceCost, type VoiceDeps } from '../supabase/functions/chat/voice'

type Call = { fn: string; args?: Record<string, unknown> }

function setup(opts: { started?: number; key?: string | null; openai?: Response | Error; household?: string | null } = {}) {
  const calls: Call[] = []
  const sent: { url: string; form: FormData; auth: string }[] = []
  const rpc = async (fn: string, args?: Record<string, unknown>) => {
    calls.push({ fn, args })
    if (fn === 'my_household') return { data: opts.household === undefined ? 'h1' : opts.household, error: null }
    if (fn === 'begin_llm_request') return { data: opts.started ?? 0, error: null }
    if (fn === 'my_llm_budget') return { data: [{ spent_micro_usd: 600, budget_micro_usd: 100000 }], error: null }
    return { data: null, error: null }
  }
  const from = () => {
    throw new Error('no table reads')
  }
  const userDb = { from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } } as unknown as UserDb
  const logs: unknown[][] = []
  const deps: VoiceDeps = {
    clients: () => ({ userDb, adminDb: { from, rpc } }),
    openaiKey: opts.key === null ? undefined : (opts.key ?? 'sk-test'),
    fetch: async (url, init) => {
      sent.push({ url: String(url), form: init?.body as FormData, auth: new Headers(init?.headers).get('Authorization') ?? '' })
      if (opts.openai instanceof Error) throw opts.openai
      return opts.openai ?? new Response(JSON.stringify({ text: ' To løg og en pakke fløde. ', usage: { type: 'tokens', input_tokens: 50, output_tokens: 9 } }))
    },
    logError: (...a) => void logs.push(a),
  }
  return { calls, sent, deps, logs, fns: () => calls.map((c) => c.fn) }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const audio = (bytes = 2000) => new Uint8Array(bytes).fill(7)
const post = (opts: { type?: string; seconds?: string; body?: Uint8Array<ArrayBuffer>; auth?: boolean } = {}) =>
  new Request(`http://x/chat/transcribe?seconds=${opts.seconds ?? '4.2'}`, {
    method: 'POST',
    headers: { ...(opts.auth === false ? {} : { Authorization: 'Bearer t' }), 'Content-Type': opts.type ?? 'audio/webm;codecs=opus' },
    body: opts.body ?? audio(),
  })

describe('voice route', () => {
  it('is reached under the chat function', () => {
    expect(isVoicePath('https://p.supabase.co/functions/v1/chat/transcribe')).toBe(true)
    expect(isVoicePath('http://x/chat/transcribe/')).toBe(true)
    expect(isVoicePath('http://x/chat')).toBe(false)
  })

  it('tells the app whether voice is set up', async () => {
    expect((await handleVoice(new Request('http://x/chat/transcribe'), json, setup().deps)).status).toBe(200)
    const off = await handleVoice(new Request('http://x/chat/transcribe'), json, setup({ key: null }).deps)
    expect(off.status).toBe(503)
  })

  it('transcribes Danish audio, charges it to the Sous budget and ends the request', async () => {
    const s = setup()
    const res = await handleVoice(post(), json, s.deps)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ text: 'To løg og en pakke fløde.', budget: { spent: 600, budget: 100000 } })
    expect(s.fns()).toEqual(['my_household', 'begin_llm_request', 'record_llm_usage', 'my_llm_budget', 'end_llm_request'])
    expect(s.calls.find((c) => c.fn === 'record_llm_usage')?.args).toEqual({
      p_user: 'u1', p_household: 'h1', p_input: 0, p_output: 0, p_cache_read: 0, p_cache_write: 0, p_cost: 500,
    })
    const [call] = s.sent
    expect(call.url).toBe(TRANSCRIBE_URL)
    expect(call.auth).toBe('Bearer sk-test')
    expect(call.form.get('model')).toBe(TRANSCRIBE_MODEL)
    expect(call.form.get('language')).toBe('da')
    expect(String(call.form.get('prompt'))).toMatch(/indkøbsliste/)
    const file = call.form.get('file') as File
    expect(file.name).toBe('tale.webm')
    expect(file.size).toBe(2000)
  })

  it('names the file after the iOS recording format', async () => {
    const s = setup()
    await handleVoice(post({ type: 'audio/mp4' }), json, s.deps)
    expect((s.sent[0].form.get('file') as File).name).toBe('tale.mp4')
  })

  it('refuses people who are not signed in or not in a household', async () => {
    const s = setup()
    expect((await handleVoice(post({ auth: false }), json, s.deps)).status).toBe(401)
    const lone = setup({ household: null })
    expect((await handleVoice(post(), json, lone.deps)).status).toBe(403)
    expect(lone.fns()).not.toContain('begin_llm_request')
  })

  it('rejects non-audio, too long and too large recordings before admission', async () => {
    for (const [req, status, error] of [
      [post({ type: 'application/json' }), 415, 'Ukendt lydformat.'],
      [post({ seconds: '36' }), 413, 'Optagelsen er for lang.'],
      [post({ seconds: 'x' }), 400, 'Ugyldig optagelse.'],
      [post({ body: audio(VOICE_MAX_BYTES + 1) }), 413, 'Optagelsen er for lang.'],
      [post({ body: new Uint8Array() }), 400, 'Ingen lyd.'],
    ] as const) {
      const s = setup()
      const res = await handleVoice(req, json, s.deps)
      expect(res.status).toBe(status)
      expect((await res.json()).error).toBe(error)
      expect(s.fns()).not.toContain('begin_llm_request')
      expect(s.sent).toEqual([])
    }
  })

  it('answers 503 without a key so the app hides the mic', async () => {
    const s = setup({ key: null })
    const res = await handleVoice(post(), json, s.deps)
    expect(res.status).toBe(503)
    expect(s.fns()).not.toContain('begin_llm_request')
  })

  it('goes through the same admission as chat', async () => {
    for (const [started, status] of [[-1, 403], [-2, 429], [-3, 429], [-4, 409]]) {
      const s = setup({ started })
      const res = await handleVoice(post(), json, s.deps)
      expect(res.status).toBe(status)
      expect(s.sent).toEqual([])
      expect(s.fns()).not.toContain('end_llm_request')
      expect(s.fns()).not.toContain('record_llm_usage')
    }
  })

  it('ends the request and charges nothing when OpenAI fails', async () => {
    for (const openai of [new Response('{"error":{}}', { status: 500 }), new Error('network')]) {
      const s = setup({ openai })
      const res = await handleVoice(post(), json, s.deps)
      expect(res.status).toBe(502)
      expect((await res.json()).error).toBe('Talen blev ikke til tekst. Prøv igen.')
      expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
      expect(s.fns()).not.toContain('record_llm_usage')
    }
  })

  it('charges silence but says nothing was heard', async () => {
    const s = setup({ openai: new Response(JSON.stringify({ text: '' })) })
    const res = await handleVoice(post(), json, s.deps)
    expect(res.status).toBe(422)
    expect((await res.json()).error).toBe('Sous hørte ikke noget.')
    expect(s.fns()).toContain('record_llm_usage')
    expect(s.fns().filter((f) => f === 'end_llm_request')).toHaveLength(1)
  })

  it('never logs audio or transcripts', async () => {
    const s = setup({ openai: new Response('{"error":{"message":"To løg"}}', { status: 400 }) })
    await handleVoice(post(), json, s.deps)
    expect(JSON.stringify(s.logs)).not.toMatch(/løg|\\u0007/)
  })
})

describe('voice cost', () => {
  it('is $0.006 a minute, by whole seconds, at least one', () => {
    expect(voiceCost(60, 1000)).toBe(6000)
    expect(voiceCost(4.2, 1000)).toBe(500)
    expect(voiceCost(0.1, 10)).toBe(100)
  })

  it('does not trust a short claimed duration for a large file', () => {
    expect(voiceCost(1, 720_000)).toBe(3000)
  })
})
