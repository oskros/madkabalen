import { describe, expect, it } from 'vitest'
import golden from './tagOwnRecipes.golden.json'
import { costOf, estimatedTokens, parse, quote, stageOne, stageTwo, tags, type Answers, type Message, type OwnRecipe, type Params, type Step } from '../supabase/functions/tag-own-recipes/tagging'
import { ERRORS, handle, type Db, type Deps } from '../supabase/functions/tag-own-recipes/handler'
import { tagPriceText } from './adminTagging'

const recipes = golden.recipes as unknown as OwnRecipe[]
const runs = golden.runs as unknown as Record<string, { stage_one: Record<string, Params>; stage_two: Record<string, Params>; answers: Answers; tags: unknown }>

async function digest(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

async function hashed(requests: Partial<Record<Step, Params>>) {
  const out: Record<string, unknown> = {}
  for (const [step, p] of Object.entries(requests)) out[step] = { ...p, system: await Promise.all(p.system.map(async (b) => ({ ...b, text: await digest(b.text) }))) }
  return out
}

const reply = (answer: unknown, stop = 'end_turn'): Message => ({
  stop_reason: stop,
  content: [{ type: 'thinking' }, { type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }],
  usage: { input_tokens: 700, output_tokens: 250, cache_creation_input_tokens: 0, cache_read_input_tokens: 3000 },
})

describe('tagging requests match tag-own-recipes.py', () => {
  for (const r of recipes) {
    it(`builds the requests for ${r.id}`, async () => {
      const run = runs[r.id]
      expect(await hashed(stageOne(r))).toEqual(run.stage_one)
      expect(await hashed(stageTwo(r, run.answers))).toEqual(run.stage_two)
      expect(tags(r, run.answers)).toEqual(run.tags)
    })
  }

  it('parses answers as the CLI does', () => {
    for (const c of golden.parse) {
      const m = reply(c.answer, c.stop_reason)
      if ('error' in c) expect(() => parse(c.step as Step, m, c.role ?? undefined), `${c.step} ${JSON.stringify(c.answer)}`).toThrow()
      else expect(parse(c.step as Step, m, c.role ?? undefined)).toEqual(c.ok)
    }
  })

  it('leaves a recipe untagged while an answer it needs is missing', () => {
    const main = recipes[0]
    const { pairing: _, ...noPairing } = runs[main.id].answers
    expect(tags(main, noPairing)).toBeNull()
    expect(tags(main, { ...runs[main.id].answers, kidlabel: undefined })).toBeNull()
  })
})

describe('price estimate', () => {
  it('quotes as the CLI does without an API key', () => {
    const q = quote(recipes)
    expect(q.requests).toBe(golden.quote.requests)
    expect(q.input_tokens).toBe(golden.quote.input_tokens)
    expect(q.expected).toBeCloseTo(golden.quote.messages[0], 10)
    expect(q.worst).toBeCloseTo(golden.quote.messages[1], 10)
  })

  it('estimates tokens from the text length', () => {
    const p = stageOne(recipes[1]).kidlabel!
    expect(estimatedTokens(p)).toBeGreaterThan(p.system[0].text.length / 4)
  })

  it('prices actual usage per model', () => {
    const u = { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
    expect(costOf('claude-haiku-5-5', u)).toBeCloseTo(0.6)
    expect(costOf('claude-sonnet-5-5', u)).toBeCloseTo(12)
  })

  it('shows the count and the price in kroner', () => {
    expect(tagPriceText(3, 0.0015)).toBe('3 opskrifter, ca. 0,01 kr')
    expect(tagPriceText(1, 0.0036)).toBe('1 opskrift, ca. 0,02 kr')
    expect(tagPriceText(2, 0.0001)).toBe('2 opskrifter, under 0,01 kr')
  })
})

type Call = { fn: string; args?: Record<string, unknown> }

function setup(opts: { admin?: boolean; picked?: OwnRecipe[]; key?: string; fail?: (p: Params) => boolean; writeError?: Record<string, string> } = {}) {
  const calls: Call[] = []
  const inserts: Record<string, unknown>[] = []
  const asked: Params[] = []
  const errors: string[] = []
  const picked = opts.picked ?? recipes.slice(0, 2)
  const userDb: Db = {
    rpc: async (fn, args) => {
      calls.push({ fn, args })
      if (opts.admin === false) return { data: null, error: { code: '42501', message: 'not an admin' } }
      return { data: [...picked.map((r) => ({ ...r, picked: true })), { ...recipes[4], picked: false }], error: null }
    },
    from: () => ({ insert: async () => ({ error: { message: 'user may not insert' } }) }),
  }
  const adminDb: Db = {
    rpc: async (fn, args) => {
      calls.push({ fn, args })
      const code = opts.writeError?.[args!.p_id as string]
      return code ? { data: null, error: { code, message: 'x' } } : { data: args!.p_id, error: null }
    },
    from: (table) => ({ insert: async (rows) => (inserts.push({ table, ...rows[0] }), { error: null }) }),
  }
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const answerFor = (p: Params): unknown => {
    const id = recipes.find((r) => p.messages[0].content.includes(`Navn: ${r.name}`))!.id
    const a = golden.answers[id as keyof typeof golden.answers] as Record<string, unknown>
    const schema = JSON.stringify(p.output_config.format.schema)
    if (p.model === 'claude-sonnet-5-5') return a.dishtype_sonnet ?? { dish_type: [] }
    if (schema.includes('kid_friendly')) return a.kidlabel
    if (schema.includes('dish_type')) return a.dishtype
    if (schema.includes('goes_with')) return a.goes_with
    if (schema.includes('"family"')) return a.families
    return a.pairing
  }
  const deps: Deps = {
    clients: () => ({ userDb, adminDb }),
    apiKey: 'key' in opts ? opts.key : 'sk-test',
    ask: () => async (p) => {
      asked.push(p)
      if (opts.fail?.(p)) throw new Error('overloaded')
      return reply(answerFor(p))
    },
    logError: (what) => errors.push(what),
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  const call = async (body: unknown, auth = 'Bearer jwt') => {
    const res = await handle(new Request('https://x/functions/v1/tag-own-recipes', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(body) }), json, deps)
    return { status: res.status, body: await res.json() }
  }
  return { call, calls, inserts, asked, errors, byId }
}

describe('tag-own-recipes edge function', () => {
  it('refuses anyone but the admin', async () => {
    const s = setup({ admin: false })
    expect(await s.call({ mode: 'run', ids: ['own-main'] })).toEqual({ status: 403, body: { error: ERRORS.admin } })
    expect(s.asked).toHaveLength(0)
    expect((await s.call({ mode: 'run', ids: ['own-main'] }, '')).status).toBe(401)
  })

  it('rejects a bad body and too many recipes', async () => {
    const s = setup()
    expect((await s.call({ mode: 'go', ids: [] })).status).toBe(400)
    expect((await s.call({ mode: 'run', ids: [1] })).status).toBe(400)
    const many = Array.from({ length: 11 }, (_, n) => ({ ...recipes[0], id: `r${n}` }))
    expect(await setup({ picked: many }).call({ mode: 'quote', ids: many.map((r) => r.id) })).toEqual({ status: 422, body: { error: ERRORS.tooMany } })
    expect(await setup({ picked: [] }).call({ mode: 'quote', ids: ['own-bread'] })).toEqual({ status: 422, body: { error: ERRORS.none } })
  })

  it('quotes only the picked recipes and asks nobody', async () => {
    const s = setup()
    const { status, body } = await s.call({ mode: 'quote', ids: ['own-main', 'own-side', 'own-bread'] })
    expect(status).toBe(200)
    expect(body.recipes).toBe(2)
    expect(body.usd).toBeCloseTo(quote(recipes.slice(0, 2)).expected, 10)
    expect(s.asked).toHaveLength(0)
    expect(s.calls).toEqual([{ fn: 'admin_review_recipes', args: { p_ids: ['own-main', 'own-side', 'own-bread'] } }])
  })

  it('tags each picked recipe through own_tags_write and records the run', async () => {
    const s = setup({ picked: recipes.slice(0, 3) })
    const { status, body } = await s.call({ mode: 'run', ids: ['own-main', 'own-side', 'own-sauce'] })
    expect(status).toBe(200)
    expect(body.outcomes).toEqual([{ id: 'own-main', name: 'Kylling i karry' }, { id: 'own-side', name: 'Kartoffelsalat' }, { id: 'own-sauce', name: 'Dildsauce' }])
    const writes = s.calls.filter((c) => c.fn === 'own_tags_write')
    expect(writes.map((w) => w.args)).toEqual(recipes.slice(0, 3).map((r) => ({ p_id: r.id, p_seen: r.updated_at, p: runs[r.id].tags })))
    expect(s.asked).toHaveLength(3 * 3 + 2 + 1 + 2)
    expect(s.asked.every((p) => p.max_tokens <= 4000)).toBe(true)
    const usd = s.asked.reduce((sum, p) => sum + costOf(p.model, reply(null).usage), 0)
    expect(body.usd).toBeCloseTo(usd, 10)
    expect(s.inserts).toEqual([{ table: 'tagging_runs', recipes: 3, tagged: 3, usd: Number(usd.toFixed(6)), input_tokens: 3700 * 14, output_tokens: 250 * 14 }])
  })

  it('leaves a recipe in the queue when Claude fails or the write is refused', async () => {
    const s = setup({ fail: (p) => p.messages[0].content.includes('Kartoffelsalat') && p.output_config.format.schema !== null && JSON.stringify(p.output_config.format.schema).includes('kid_friendly'), writeError: { 'own-main': 'MP409' } })
    const { body } = await s.call({ mode: 'run', ids: ['own-main', 'own-side'] })
    expect(body.outcomes).toEqual([
      { id: 'own-main', name: 'Kylling i karry', error: ERRORS.changed },
      { id: 'own-side', name: 'Kartoffelsalat', error: ERRORS.noAnswer },
    ])
    expect(s.calls.filter((c) => c.fn === 'own_tags_write').map((c) => c.args!.p_id)).toEqual(['own-main'])
    expect(s.inserts[0]).toMatchObject({ recipes: 2, tagged: 0 })
  })

  it('needs the Anthropic key to run but not to quote', async () => {
    expect(await setup({ key: undefined }).call({ mode: 'run', ids: ['own-main'] })).toEqual({ status: 500, body: { error: ERRORS.setup } })
    expect((await setup({ key: undefined }).call({ mode: 'quote', ids: ['own-main'] })).status).toBe(200)
  })
})
