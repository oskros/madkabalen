import { describe, expect, it } from 'vitest'
import { handle, type Deps, type UserDb } from '../supabase/functions/chat/handler'

type Row = Record<string, unknown>
type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown }

const plan = '0f8b2c3e-1d4a-4b5c-9e6f-7a8b9c0d1e2f'
const list = '1f8b2c3e-1d4a-4b5c-9e6f-7a8b9c0d1e2f'

function setup(opts: { started?: number; tables?: Record<string, Row[]>; failTable?: string; turns?: (Block[] | Error)[]; rpcs?: Record<string, unknown> } = {}) {
  const log: string[] = []
  const tables: Record<string, Row[]> = {
    shopping_lists: [{ id: 'l1', name: 'Indkøb', kind: 'dagligvarer', is_default: true, private: false, deleted_at: null }],
    list_items: [],
    ...opts.tables,
  }
  let n = 0
  const from = (who: string) => (table: string) => {
    const q: { op: string; payload: unknown; single: boolean } = { op: 'select', payload: null, single: false }
    const chain: Record<string, unknown> = {}
    const ret = () => chain
    const run = () => {
      log.push(`${who}:${q.op}:${table}`)
      if (table === opts.failTable) return { data: null, error: { message: `${table} failed` } }
      const rows = tables[table] ?? (tables[table] = [])
      if (q.op === 'insert') {
        const out = (q.payload as Row[]).map((r) => ({ id: `new-${++n}`, ...r }))
        rows.push(...out)
        return { data: out, error: null }
      }
      if (q.op === 'update') {
        log.push(`${who}:update:${table}:${JSON.stringify(q.payload)}`)
        return { data: [], error: null }
      }
      return { data: q.single ? rows[0] ?? null : rows, error: null }
    }
    Object.assign(chain, {
      select: ret, order: ret, limit: ret, neq: ret, gte: ret, lte: ret, not: ret, eq: ret, in: ret, is: ret,
      insert: (rows: Row[]) => ((q.op = 'insert'), (q.payload = rows), chain),
      update: (patch: Row) => ((q.op = 'update'), (q.payload = patch), chain),
      maybeSingle: () => ((q.single = true), chain),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    })
    return chain
  }
  const rpc = (who: string) => async (fn: string) => {
    log.push(`${who}:rpc:${fn}`)
    if (fn === 'my_household') return { data: 'h1', error: null }
    if (fn === 'begin_llm_request') return { data: opts.started ?? 0, error: null }
    if (fn === 'my_llm_budget') return { data: [{ spent_micro_usd: 10, budget_micro_usd: 100 }], error: null }
    return { data: opts.rpcs?.[fn] ?? [], error: null }
  }
  const userDb = { from: from('user'), rpc: rpc('user'), auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } } as unknown as UserDb
  const adminDb = { from: from('admin'), rpc: rpc('admin') }
  let turn = 0
  const prompts: string[] = []
  const waits: Promise<unknown>[] = []
  const deps: Deps = {
    clients: () => ({ userDb, adminDb }),
    apiKey: 'key',
    model: () => ({
      messages: {
        create: async (params: unknown) => {
          log.push('model')
          prompts.push(JSON.stringify(params))
          const t = opts.turns?.[turn++] ?? [{ type: 'text', text: 'Ok.' }]
          if (t instanceof Error) throw t
          return { content: t, stop_reason: t.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }
        },
      },
    }),
    failure: () => ({ status: 500, error: 'Det gik galt.' }),
    logError: () => {},
    waitUntil: (p) => void waits.push(p),
  }
  return { log, tables, deps, prompts }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const post = (body: unknown) => new Request('http://x/chat', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(body) })

async function events(res: Response): Promise<Row[]> {
  const text = await res.text()
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l))
}

const contextTables = ['plans', 'plan_slots', 'shopping_lists', 'recipe_detail', 'households', 'chat_messages']

describe('chat request admission', () => {
  it('answers 409 while a request from the same person is running, before reading any context', async () => {
    const { log, deps } = setup({ started: -4 })
    const res = await handle(post({ text: 'Hej', context: { tab: 'madplan', planId: plan, listId: list, recipeId: 'lasagne' } }), {}, json, deps)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'Sous svarer allerede.' })
    expect(log.filter((l) => contextTables.some((t) => l.endsWith(`:${t}`)))).toEqual([])
    expect(log).not.toContain('admin:rpc:end_llm_request')
  })

  it('refuses an exhausted budget without reading any context', async () => {
    for (const [started, status] of [[-1, 403], [-2, 429], [-3, 429]]) {
      const { log, deps } = setup({ started })
      const res = await handle(post({ text: 'Hej', context: { tab: 'madplan', planId: plan, listId: list, recipeId: 'lasagne' } }), {}, json, deps)
      expect(res.status).toBe(status)
      expect((await res.json()).error).toMatch(/Sous/)
      expect(log.filter((l) => contextTables.some((t) => l.endsWith(`:${t}`)))).toEqual([])
      expect(log).not.toContain('admin:rpc:end_llm_request')
    }
  })

  it('ends the request before the answer reaches the app', async () => {
    const { log, deps } = setup()
    const res = await handle(post({ text: 'Hej' }), {}, json, deps)
    const all = await events(res)
    expect(all.at(-1)).toMatchObject({ type: 'done', reply: 'Ok.' })
    expect(log.filter((l) => l === 'admin:rpc:end_llm_request')).toHaveLength(1)
    expect(log.indexOf('admin:rpc:end_llm_request')).toBeGreaterThan(log.indexOf('admin:insert:chat_messages'))
  })

  it('ends the request when reading the context fails', async () => {
    const { log, deps } = setup({ failTable: 'plans' })
    await expect(handle(post({ text: 'Hej', context: { tab: 'madplan', planId: plan } }), {}, json, deps)).rejects.toMatchObject({ message: 'plans failed' })
    expect(log.filter((l) => l === 'admin:rpc:end_llm_request')).toHaveLength(1)
  })

  it('ends the request when the model fails', async () => {
    const { log, deps } = setup({ turns: [new Error('overloaded')] })
    const all = await events(await handle(post({ text: 'Hej' }), {}, json, deps))
    expect(all.at(-1)).toMatchObject({ type: 'error', error: 'Det gik galt.' })
    expect(log.filter((l) => l === 'admin:rpc:end_llm_request')).toHaveLength(1)
    expect(log).not.toContain('admin:insert:chat_messages')
  })
})

describe('partial answers', () => {
  it('keeps list changes made before the model failed, with their undo cards', async () => {
    const { tables, deps } = setup({
      turns: [[{ type: 'tool_use', id: 't1', name: 'add_list_items', input: { items: [{ name: 'Mælk' }] } }], new Error('overloaded')],
    })
    const all = await events(await handle(post({ text: 'Sæt mælk på Indkøb' }), {}, json, deps))
    const done = all.at(-1)!
    expect(done).toMatchObject({ type: 'done', reply: expect.stringContaining('Jeg nåede kun en del af det.') })
    expect(done.changes).toEqual([{ kind: 'list', op: 'add', list_id: 'l1', list: 'Indkøb', ids: ['new-1'], names: ['mælk'] }])
    expect(tables.chat_messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(tables.chat_messages[1].changes).toEqual(done.changes)
  })

  it('reports one failing tool to the model and keeps the rest of the answer', async () => {
    const { tables, deps } = setup({
      failTable: 'ingredients',
      turns: [
        [{ type: 'tool_use', id: 't1', name: 'add_list_items', input: { items: [{ name: 'Mælk' }] } }, { type: 'tool_use', id: 't2', name: 'update_settings', input: { avoid_add: ['svampe'] } }],
        [{ type: 'text', text: 'Mælk er på. Indstillingen kunne ikke gemmes.' }],
      ],
    })
    const all = await events(await handle(post({ text: 'Sæt mælk på og undgå svampe' }), {}, json, deps))
    expect(all.at(-1)).toMatchObject({ type: 'done', reply: 'Mælk er på. Indstillingen kunne ikke gemmes.' })
    expect((all.at(-1)!.changes as Row[]).map((c) => c.kind)).toEqual(['list'])
    expect(tables.chat_messages).toHaveLength(2)
  })
})

describe('conversation history', () => {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
  const line = (content: string, hours: number) => ({ user_id: 'u1', role: 'user', content, changes: [], context: {}, created_at: ago(hours) })
  const ask = async (tables: Record<string, Row[]>) => {
    const { deps, prompts } = setup({ tables })
    await events(await handle(post({ text: 'Hej' }), {}, json, deps))
    return prompts[0]
  }

  it('sends the messages of the current conversation', async () => {
    const prompt = await ask({ chat_messages: [line('Nyeste', 1), line('Lidt før', 2.5), line('Gammel', 6)] })
    expect(prompt).toContain('Lidt før')
    expect(prompt).toContain('Nyeste')
    expect(prompt).not.toContain('Gammel')
  })

  it('sends a turn question first when its answer was stored in the same instant', async () => {
    const at = ago(0.5)
    const prompt = await ask({ chat_messages: [
      { ...line('Byt torsdag', 0.5), created_at: at },
      { ...line('Byttet til fiskefilet.', 0.5), role: 'assistant', created_at: at },
    ] })
    expect(prompt.indexOf('Byt torsdag')).toBeLessThan(prompt.indexOf('Byttet til fiskefilet.'))
  })

  it('sends no history after three quiet hours', async () => {
    const prompt = await ask({ chat_messages: [line('I går', 3.2), line('Før det', 3.5)] })
    expect(prompt).not.toContain('I går')
    expect(prompt).toContain('(ingen)')
  })

  it('sends nothing from before Ny samtale', async () => {
    const prompt = await ask({ chat_messages: [line('Efter', 0.1), line('Før', 0.5)], person_prefs: [{ user_id: 'u1', chat_fresh_from: ago(0.2) }] })
    expect(prompt).toContain('Efter')
    expect(prompt).not.toContain('Før')
  })
})

describe('a saved plan', () => {
  const card = (id: string, name: string) => ({ id, name, source_url: 'https://nemlig.com/x', active_minutes: 25, proteins: [], is_vegetarian: false, is_vegan: false })
  const swap = (status: string) => setup({
    tables: {
      plans: [{ id: plan, household_id: 'h1', status, settings: {}, freezer: [] }],
      plan_slots: [{ date: '2099-01-01', main_id: 'a', side_id: null, locked: true }, { date: '2099-01-02', main_id: 'b', side_id: null, locked: false }],
    },
    rpcs: { recipe_cards: [card('a', 'Ret a'), card('b', 'Ret b')], plan_candidates: [card('c', 'Kylling i karry')] },
    turns: [
      [{ type: 'tool_use', id: 't1', name: 'search_recipes', input: { part: 'main', words: ['kylling'], date: '2099-01-02', max_minutes: 30 } }],
      [{ type: 'tool_use', id: 't2', name: 'replace_dish', input: { date: '2099-01-02', part: 'main', recipe_id: 'c' } }],
      [{ type: 'text', text: 'Forslag til fredag: Kylling i karry.' }],
    ],
  })

  it('gets a proposal back and leaves the plan untouched until Byt', async () => {
    const { log, tables, deps } = swap('locked')
    const done = (await events(await handle(post({ text: 'Byt fredag til noget med kylling under en halv time', context: { tab: 'madplan', planId: plan } }), {}, json, deps))).at(-1)!
    const proposal = { date: '2099-01-02', part: 'main', recipe_id: 'c', from: 'Ret b', from_id: 'b', to: 'Kylling i karry', plan_id: plan, proposed: true }
    expect(done).toMatchObject({ type: 'done', reply: 'Forslag til fredag: Kylling i karry.', changes: [proposal] })
    expect(log.filter((l) => l.includes(':update:'))).toEqual([])
    expect(tables.chat_messages[1]).toMatchObject({ changes: [proposal], plan_after: null })
  })

  it('still writes a draft at once, with no confirm step', async () => {
    const { log, deps } = swap('draft')
    const done = (await events(await handle(post({ text: 'Byt fredag til noget med kylling under en halv time', context: { tab: 'madplan', planId: plan } }), {}, json, deps))).at(-1)!
    expect(done.changes).toEqual([{ date: '2099-01-02', part: 'main', recipe_id: 'c', from: 'Ret b', from_id: 'b', to: 'Kylling i karry', plan_id: plan }])
    expect(log).toContain('user:update:plan_slots:{"main_id":"c","side_id":null,"staple_id":null,"topping_id":null,"locked":false}')
  })
})

describe('calories', () => {
  const recipeRow = { id: 'lasagne', name: 'Lasagne', servings: '4', prep_minutes: 20, cook_minutes: 40, passive_minutes: null, ingredients: [], instructions: [], source_url: null }
  const ask = async (prefs: Row[]) => {
    const { deps, prompts, log } = setup({
      tables: { recipes: [recipeRow], person_prefs: prefs, recipe_kcal: [{ recipe_id: 'lasagne', kcal: 640 }] },
      rpcs: { recipe_cards: [{ id: 'lasagne', needs_side: true, pairing: null, meal_type: 'main' }], recipe_detail: recipeRow },
    })
    await events(await handle(post({ text: 'Hvor mange kalorier er der i den?', context: { tab: 'opskrifter', recipeId: 'lasagne' } }), {}, json, deps))
    return { prompt: prompts[0], log }
  }

  it('gives no number and points to Vis kalorier for a person who has not switched it on', async () => {
    for (const prefs of [[], [{ user_id: 'u1', chat_fresh_from: null, show_kcal: false }]]) {
      const { prompt, log } = await ask(prefs)
      expect(prompt).toContain('Kalorier: slået fra for brugeren. Nævn ingen kalorietal.')
      expect(prompt).toContain('Indstillinger, Appen, Vis kalorier')
      expect(prompt).not.toMatch(/\d\s?kcal/)
      expect(log).not.toContain('user:select:recipe_kcal')
    }
  })

  it('adds the stored estimate of the open recipe for a person who switched it on', async () => {
    const { prompt } = await ask([{ user_id: 'u1', chat_fresh_from: null, show_kcal: true }])
    expect(prompt).toContain('Kalorier: slået til. Den åbne opskrift: ca. 650\u00a0kcal pr. person, uden tilbehør (skøn).')
  })
})
