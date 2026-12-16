import { describe, expect, it, vi } from 'vitest'
import { ERRORS, handle, type Db, type Deps } from '../supabase/functions/recipe-from-photo/handler'
import { MODEL, readAnswer, SCHEMA, type Message, type Params } from '../supabase/functions/recipe-from-photo/reading'

const IMAGE = { data: 'QUJD', type: 'image/jpeg', width: 1176, height: 1568 }

const ANSWER = {
  page_rotation_degrees: 0, name: 'Pizzasnegle', name_confidence: 'high', name_doubts: [], servings: null, servings_text: '', meal_type: 'main',
  times: { active_minutes: null, passive_minutes: 30, pre_prep: 'none', source_text: 'Lad dejen hæve i 30 min' },
  ingredients: [
    { group: 'DEJ', quantity: '50', unit: 'g', item: 'gær', name: 'gær', note: '', confidence: 'high', doubts: [] },
    { group: 'FYLD', quantity: '1', unit: 'ds.', item: 'tomatpuré (ca. 140g)', name: 'tomatpuré', note: 'ca. 140g', confidence: 'medium', doubts: [{ word: 'puré', alternative: 'pure' }] },
  ],
  steps: [{ group: 'Sådan bages de:', text: 'Bag ved 200 grader.', confidence: 'high', doubts: [] }],
  other_text: [{ text: 'Velbekomme', kind: 'signoff' }],
  dish_photos: [{ x: 10, y: 20, width: 300, height: 200, shows: 'finished_dish' }],
  dish_photo_pick: 0,
}

const reply = (answer: unknown, stop = 'end_turn'): Message => ({
  stop_reason: stop,
  content: [{ type: 'thinking' }, { type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }],
  usage: { input_tokens: 5000, output_tokens: 1500 },
})

type Call = { fn: string; args?: Record<string, unknown> }

function setup(opts: { begin?: { data: unknown; error: { code?: string } | null }; answer?: Message | Error; apiKey?: string | undefined } = {}) {
  const calls: { user: Call[]; admin: Call[]; claude: Params[] } = { user: [], admin: [], claude: [] }
  const db = (log: Call[], result: (fn: string) => { data: unknown; error: { code?: string } | null }): Db => ({
    rpc: (fn, args) => {
      log.push({ fn, args })
      return Promise.resolve(result(fn))
    },
  })
  const deps: Deps = {
    clients: () => ({
      userDb: db(calls.user, () => opts.begin ?? { data: 'imp-1', error: null }),
      adminDb: db(calls.admin, () => ({ data: null, error: null })),
    }),
    apiKey: 'apiKey' in opts ? opts.apiKey : 'sk-test',
    ask: () => async (p) => {
      calls.claude.push(p)
      if (opts.answer instanceof Error) throw opts.answer
      return opts.answer ?? reply(ANSWER)
    },
    logError: vi.fn(),
  }
  return { deps, calls }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const post = (body: unknown, auth = true) => new Request('http://x/recipe-from-photo', {
  method: 'POST', headers: auth ? { Authorization: 'Bearer t' } : {}, body: JSON.stringify(body),
})
const run = async (req: Request, deps: Deps) => {
  const res = await handle(req, json, deps)
  return { status: res.status, body: await res.json() }
}

describe('recipe-from-photo', () => {
  it('reads a page and records its cost', async () => {
    const { deps, calls } = setup()
    const out = await run(post({ page: IMAGE }), deps)
    expect(out.status).toBe(200)
    expect(out.body.reading.name).toBe('Pizzasnegle')
    expect(out.body.reading.ingredients[1]).toMatchObject({ group: 'FYLD', name: 'tomatpuré', doubts: [{ word: 'puré', alternative: 'pure' }] })
    expect(calls.user).toEqual([{ fn: 'begin_recipe_import', args: { p_pages: 1 } }])
    expect(calls.admin).toEqual([{ fn: 'finish_recipe_import', args: { p_id: 'imp-1', p_outcome: 'read', p_input: 5000, p_output: 1500, p_cost_micro_usd: 50000 } }])
    expect(out.body.usd).toBeCloseTo(0.05)
  })

  it('asks Opus 5.5 at its default effort, images before the text, the dish page with its size', async () => {
    const { deps, calls } = setup()
    await run(post({ page: IMAGE, dish: { ...IMAGE, width: 1568, height: 1176 } }), deps)
    const p = calls.claude[0] as unknown as Record<string, unknown> & { messages: { content: { type: string; source?: { data: string } ; text?: string }[] }[] }
    expect(p.model).toBe(MODEL)
    expect(p).not.toHaveProperty('thinking')
    expect(p).not.toHaveProperty('temperature')
    expect((p.output_config as { effort?: string }).effort).toBeUndefined()
    const content = p.messages[0].content
    expect(content.map((b) => b.type)).toEqual(['image', 'image', 'text'])
    expect(content[2].text).toContain('1568')
    expect(calls.user[0].args).toEqual({ p_pages: 2 })
  })

  it('answers refusals, cut-off answers and nonsense with a short Danish error, and records them', async () => {
    for (const [answer, outcome, error] of [
      [reply('', 'refusal'), 'refused', ERRORS.refused],
      [reply('{"name":', 'max_tokens'), 'too_long', ERRORS.tooLong],
      [reply('ikke json'), 'unreadable', ERRORS.unreadable],
    ] as const) {
      const { deps, calls } = setup({ answer })
      const out = await run(post({ page: IMAGE }), deps)
      expect(out).toEqual({ status: 422, body: { error, outcome } })
      expect(calls.admin[0].args).toMatchObject({ p_outcome: outcome })
    }
  })

  it('records a failed call to Claude without its message', async () => {
    const { deps, calls } = setup({ answer: new Error('overloaded') })
    const out = await run(post({ page: IMAGE }), deps)
    expect(out).toEqual({ status: 502, body: { error: ERRORS.failed } })
    expect(calls.admin[0].args).toMatchObject({ p_outcome: 'failed', p_cost_micro_usd: 0 })
  })

  it('stops at the daily cap before calling Claude', async () => {
    const { deps, calls } = setup({ begin: { data: null, error: { code: 'MP413' } } })
    expect(await run(post({ page: IMAGE }), deps)).toEqual({ status: 429, body: { error: ERRORS.cap } })
    expect(calls.claude).toHaveLength(0)
  })

  it('refuses before calling Claude when Sous is off for the family or the member', async () => {
    const { deps, calls } = setup({ begin: { data: null, error: { code: 'MP403' } } })
    expect(await run(post({ page: IMAGE }), deps)).toEqual({ status: 403, body: { error: ERRORS.sousOff } })
    expect(calls.claude).toHaveLength(0)
    expect(calls.admin).toHaveLength(0)
  })

  it('turns away the signed out, bad bodies and a missing key, before counting', async () => {
    const signedOut = setup({ begin: { data: null, error: { code: '42501' } } })
    expect((await run(post({ page: IMAGE }), signedOut.deps)).status).toBe(401)
    const { deps, calls } = setup()
    expect((await run(post({ page: IMAGE }, false), deps)).status).toBe(401)
    expect((await run(post({ page: { ...IMAGE, width: 3000 } }), deps)).status).toBe(400)
    expect((await run(post({ page: { ...IMAGE, data: 'not base64!' } }), deps)).status).toBe(400)
    expect((await run(post({ page: IMAGE, dish: { data: '' } }), deps)).status).toBe(400)
    expect((await run(post({ page: { ...IMAGE, type: 'image/gif' } }), deps)).status).toBe(400)
    expect((await run(new Request('http://x', { method: 'GET' }), deps)).status).toBe(405)
    expect(calls.user).toHaveLength(0)
    const noKey = setup({ apiKey: undefined })
    expect(await run(post({ page: IMAGE }), noKey.deps)).toEqual({ status: 500, body: { error: ERRORS.setup } })
  })
})

describe('readAnswer', () => {
  it('reads every meal type and falls back to a main for one it does not know', () => {
    const type = (meal_type: string) => { const read = readAnswer(reply({ ...ANSWER, meal_type })); return read.ok && read.reading.meal_type }
    expect(type('baking')).toBe('baking')
    expect(type('condiment')).toBe('condiment')
    expect(type('brunch')).toBe('main')
  })

  it('keeps the dish pick only when it points at a photo', () => {
    const read = readAnswer(reply({ ...ANSWER, dish_photo_pick: 3 }))
    expect(read.ok && read.reading.dish_photo_pick).toBeNull()
  })

  it('caps what it keeps', () => {
    const many = Array.from({ length: 80 }, () => ANSWER.ingredients[0])
    const read = readAnswer(reply({ ...ANSWER, ingredients: many, name: 'x'.repeat(5000) }))
    expect(read.ok && read.reading.ingredients).toHaveLength(60)
    expect(read.ok && read.reading.name).toHaveLength(1000)
  })
})

describe('the answer schema', () => {
  it('is strict at every level, as structured outputs needs', () => {
    const walk = (s: Record<string, unknown>, path: string) => {
      if (s.type === 'object' || (Array.isArray(s.type) && s.type.includes('object'))) {
        expect(s.additionalProperties, path).toBe(false)
        expect([...(s.required as string[])].sort(), path).toEqual(Object.keys(s.properties as object).sort())
        for (const [k, v] of Object.entries(s.properties as Record<string, Record<string, unknown>>)) walk(v, `${path}.${k}`)
      }
      if (s.items) walk(s.items as Record<string, unknown>, `${path}[]`)
    }
    walk(SCHEMA as unknown as Record<string, unknown>, 'answer')
  })
})
