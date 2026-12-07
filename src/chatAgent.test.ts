import { describe, expect, it } from 'vitest'
import { converse, type Converse, type Where } from '../supabase/functions/chat/agent'
import type { Db } from '../supabase/functions/chat/apptools'
import { noUsage } from '../supabase/functions/chat/logic'

type Row = Record<string, unknown>
type Call = { table: string; op: string; filters: [string, string, unknown][]; payload: unknown }

function fakeDb(tables: Record<string, Row[]>, rpc: Record<string, (args: Row) => unknown> = {}) {
  const calls: Call[] = []
  let n = 0
  const from = (table: string) => {
    const q: Call & { single?: boolean } = { table, op: 'select', filters: [], payload: null }
    const run = () => {
      const rows = tables[table] ?? (tables[table] = [])
      const hit = (r: Row) => q.filters.every(([f, col, v]) =>
        f === 'eq' ? r[col] === v : f === 'in' ? (v as unknown[]).includes(r[col]) : f === 'is' ? (r[col] ?? null) === v : true)
      let out: Row[]
      if (q.op === 'insert') {
        out = (q.payload as Row[]).map((r) => ({ id: `new-${++n}`, checked_at: null, cleared_at: null, ...r }))
        rows.push(...out)
      } else if (q.op === 'update') {
        out = rows.filter(hit)
        for (const r of out) Object.assign(r, q.payload)
      } else {
        out = rows.filter(hit)
      }
      calls.push({ table, op: q.op, filters: q.filters, payload: q.payload })
      return { data: q.single ? out[0] ?? null : out, error: null }
    }
    const chain: Record<string, unknown> = {}
    const ret = () => chain
    Object.assign(chain, {
      select: ret, order: ret, limit: ret, neq: ret, gte: ret, lte: ret, not: ret,
      eq: (col: string, v: unknown) => (q.filters.push(['eq', col, v]), chain),
      in: (col: string, v: unknown) => (q.filters.push(['in', col, v]), chain),
      is: (col: string, v: unknown) => (q.filters.push(['is', col, v]), chain),
      insert: (rows: Row[]) => ((q.op = 'insert'), (q.payload = rows), chain),
      update: (patch: Row) => ((q.op = 'update'), (q.payload = patch), chain),
      maybeSingle: () => ((q.single = true), chain),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    })
    return chain
  }
  const db = {
    from,
    rpc: async (fn: string, args: Row = {}) => {
      calls.push({ table: `rpc:${fn}`, op: 'rpc', filters: [], payload: args })
      return { data: rpc[fn] ? rpc[fn](args) : [], error: null }
    },
  } as unknown as Db
  return { db, calls, tables }
}

type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown }

function fakeClient(turns: Block[][]) {
  const params: Record<string, unknown>[] = []
  return {
    params,
    client: {
      messages: {
        create: async (p: unknown) => {
          params.push(JSON.parse(JSON.stringify(p)))
          const content = turns[params.length - 1] ?? [{ type: 'text', text: 'Færdig.' }]
          return { content, stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }
        },
      },
    },
  }
}

const tool = (name: string, input: unknown, id = name): Block => ({ type: 'tool_use', id, name, input })
const text = (t: string): Block => ({ type: 'text', text: t })
const userId = 'u1'
const household = { dinner_time: '18:00', adults: 2, child_ages: [], frozen_fish: false, avoid_groups: [] as string[], avoid: ['svampe'], allergies: [] as string[] }

function where(p: Partial<Where['context']> = {}, extra: Partial<Where> = {}): Where {
  return { context: { tab: 'lister', listId: null, recipeId: null, planId: null, ...p }, userId, householdId: 'h1', household: { ...household }, ...extra }
}

function base(db: Db, client: Converse['client'], w: Where, msg: string): Converse {
  return { db, client, planId: null, slots: [], today: '2026-12-07', text: msg, settings: { avoid: ['svampe'], offSources: [] }, history: [], usage: { total: noUsage }, where: w }
}

const listsTable = () => [
  { id: 'l1', name: 'Indkøb', kind: 'dagligvarer', is_default: true, private: false, deleted_at: null },
  { id: 'l2', name: 'Fest', kind: 'fest', is_default: false, private: false, deleted_at: null },
]

describe('converse on Lister', () => {
  it('reads the open list, adds only what is missing and records an undoable change', async () => {
    const { db, calls, tables } = fakeDb({
      shopping_lists: listsTable(),
      list_items: [{ id: 'i1', list_id: 'l1', name: 'Mælk', key: 'mælk', qty: null, unit: null, amount_text: null, checked_at: null, have_at: null, pending: false, plan_date: null, recipe_id: null, cleared_at: null }],
    })
    const { client, params } = fakeClient([
      [tool('read_list', {})],
      [tool('add_list_items', { items: [{ name: 'tortillas', amount: '8 stk' }, { name: 'mælk' }, { name: 'Tortillas' }] })],
      [text('Tilføjet tortillas.')],
    ])
    const out = await converse(base(db, client, where({ listId: 'l1' }, { listName: 'Indkøb' }), 'Sæt ting til tacos på'))
    expect(out.reply).toBe('Tilføjet tortillas.')
    expect(out.changes).toEqual([])
    expect(out.extras).toEqual([{ kind: 'list', op: 'add', list_id: 'l1', list: 'Indkøb', ids: ['new-1'], names: ['Tortillas'] }])
    const insert = calls.find((c) => c.op === 'insert')!
    expect(insert.payload).toEqual([{ list_id: 'l1', name: 'Tortillas', qty: 8, unit: 'stk', amount_text: null }])
    expect(tables.list_items).toHaveLength(2)
    const first = (params[0].messages as { content: { text: string }[] }[])[0].content[0].text
    expect(first).toContain('Brugeren er på fanen Lister, åben liste: Indkøb.')
    expect(first).toContain('Madplan-forslag: intet')
    const secondResult = JSON.stringify(params[2].messages)
    expect(secondResult).toContain('Stod der allerede: mælk.')
  })

  it('removes softly and checks items only on the chosen list', async () => {
    const item = (id: string, list: string, name: string) => ({ id, list_id: list, name, key: name.toLowerCase(), qty: null, unit: null, amount_text: null, checked_at: null, have_at: null, pending: false, plan_date: null, recipe_id: null, cleared_at: null })
    const { db, tables } = fakeDb({ shopping_lists: listsTable(), list_items: [item('a', 'l1', 'Chips'), item('b', 'l2', 'Chips'), item('c', 'l1', 'Mælk')] })
    const { client } = fakeClient([
      [tool('remove_list_items', { list: 'Indkøb', names: ['chips', 'banan'] }, 't1'), tool('check_list_items', { names: ['Mælk'] }, 't2')],
      [text('Ok.')],
    ])
    const out = await converse(base(db, client, where(), 'Fjern chips og kryds mælk af'))
    expect(out.extras).toEqual([
      { kind: 'list', op: 'remove', list_id: 'l1', list: 'Indkøb', ids: ['a'], names: ['Chips'] },
      { kind: 'list', op: 'check', list_id: 'l1', list: 'Indkøb', ids: ['c'], names: ['Mælk'] },
    ])
    expect(tables.list_items.find((r) => r.id === 'a')!.cleared_at).toBeTruthy()
    expect(tables.list_items.find((r) => r.id === 'b')!.cleared_at).toBeNull()
    expect(tables.list_items.find((r) => r.id === 'c')).toMatchObject({ checked_by: userId })
  })
})

describe('converse on Opskrifter', () => {
  const browse = () => [
    { id: 'laks-i-ovn', name: 'Laks i ovn', source_url: 'https://www.valdemarsro.dk/laks', active_minutes: 20, passive_minutes: 25, proteins: ['laks'], heroes: [], is_vegetarian: false, is_vegan: false, meal_type: 'main' },
    { id: 'svampe-risotto', name: 'Svampe risotto', source_url: null, active_minutes: 30, proteins: [], heroes: ['svampe'], is_vegetarian: true, is_vegan: false, meal_type: 'main' },
    { id: 'skjult', name: 'Skjult laks', source_url: null, active_minutes: 20, proteins: ['laks'], heroes: [], is_vegetarian: false, is_vegan: false, meal_type: 'main' },
  ]
  it('finds recipes, skips hidden and avoided ones and returns cards', async () => {
    const { db, calls } = fakeDb({ household_hidden_recipes: [{ recipe_id: 'skjult' }] }, { browse_recipes: browse, avoid_hits: (a) => (a.p_ids as string[]).filter((id) => id.includes('svampe')) })
    const { client, params } = fakeClient([
      [tool('find_recipes', { query: 'laks', max_minutes: 30 })],
      [tool('show_recipes', { ids: ['laks-i-ovn', 'made-up'] })],
      [text('Her er et bud.')],
    ])
    const out = await converse(base(db, client, where({ tab: 'opskrifter' }), 'Noget med laks'))
    expect(calls.find((c) => c.table === 'rpc:browse_recipes')!.payload).toMatchObject({ p_query: 'laks', p_max_minutes: 30, p_meal_type: 'main' })
    const found = JSON.stringify(params[1].messages)
    expect(found).toContain('laks-i-ovn | Laks i ovn | valdemarsro.dk | 20 min arbejde, 45 min i alt | pescetar')
    expect(found).not.toContain('svampe-risotto')
    expect(found).not.toContain('Skjult laks')
    expect(out.extras).toEqual([{ kind: 'recipe', id: 'laks-i-ovn', name: 'Laks i ovn', minutes: 45, host: 'valdemarsro.dk', part: 'main' }])
  })
  it('refuses plan tools without a plan', async () => {
    const { db } = fakeDb({})
    const { client, params } = fakeClient([[tool('replace_dish', { date: '2026-12-08', part: 'main', recipe_id: 'x' })], [text('Der er ingen madplan.')]])
    const out = await converse(base(db, client, where({ tab: 'opskrifter' }), 'Sæt den på tirsdag'))
    expect(out.changes).toEqual([])
    expect(JSON.stringify(params[1].messages)).toContain('Der er intet madplan-forslag at rette i.')
  })
})

describe('converse with an open recipe', () => {
  it('puts the recipe in the context and changes nothing', async () => {
    const { db, calls } = fakeDb({})
    const { client, params } = fakeClient([[text('Brug creme fraiche.')]])
    const recipe = { id: 'lasagne', name: 'Lasagne', servings: '4', prep_minutes: 30, cook_minutes: 45, passive_minutes: null, ingredients: [{ item: '2 dl fløde' }], instructions: ['Bag.'] }
    const out = await converse(base(db, client, where({ tab: 'opskrifter', recipeId: 'lasagne' }, { recipe }), 'Kan jeg erstatte fløde?'))
    const first = (params[0].messages as { content: { text: string }[] }[])[0].content[0].text
    expect(first).toContain('åben opskrift: Lasagne')
    expect(first).toContain('Den åbne opskrift:\nLasagne (id lasagne), 4 personer, 75 min arbejde\nIngredienser:\n- 2 dl fløde')
    expect(out.extras).toEqual([])
    expect(calls.filter((c) => c.op !== 'select' && c.op !== 'rpc')).toEqual([])
  })
})

describe('converse on Indstillinger', () => {
  it('updates a setting with the old value kept for undo', async () => {
    const { db, calls } = fakeDb({ households: [{ id: 'h1', dinner_time: '18:00' }] })
    const { client } = fakeClient([[tool('update_settings', { dinner_time: '18:30' })], [text('Gemt.')]])
    const out = await converse(base(db, client, where({ tab: 'indstillinger' }), 'Vi spiser kl 18.30'))
    expect(calls.find((c) => c.op === 'update')).toMatchObject({ table: 'households', payload: { dinner_time: '18:30' }, filters: [['eq', 'id', 'h1']] })
    expect(out.extras).toEqual([{ kind: 'setting', field: 'dinner_time', label: 'Vi spiser kl.', from: '18:00', to: '18:30' }])
  })
  it('saves nothing when a value is invalid', async () => {
    const { db, calls } = fakeDb({ ingredients: [{ name: 'koriander' }] })
    const { client, params } = fakeClient([[tool('update_settings', { avoid_add: ['koriander', 'drager'] })], [text('Kunne ikke.')]])
    const out = await converse(base(db, client, where({ tab: 'indstillinger' }), 'Undgå koriander og drager'))
    expect(calls.some((c) => c.op === 'update')).toBe(false)
    expect(out.extras).toEqual([])
    expect(JSON.stringify(params[1].messages)).toContain('Ukendte ingredienser: drager')
  })
})

describe('prompt caching', () => {
  it('sends the same system prompt and tools from every tab, with context only in the message', async () => {
    const seen: Record<string, unknown>[] = []
    for (const tab of ['madplan', 'lister', 'opskrifter', 'indstillinger'] as const) {
      const { db } = fakeDb({})
      const { client, params } = fakeClient([[text('Hej.')]])
      await converse(base(db, client, where({ tab }), 'Hej'))
      seen.push(params[0])
    }
    for (const p of seen.slice(1)) {
      expect(p.system).toEqual(seen[0].system)
      expect(p.tools).toEqual(seen[0].tools)
      expect(p.model).toEqual(seen[0].model)
    }
    expect(JSON.stringify(seen[0].system)).toContain('Om appen:')
    expect((seen[0].tools as { name: string }[]).map((t) => t.name)).toEqual([
      'search_recipes', 'replace_dish', 'recipe_ratings', 'find_recipes', 'show_recipes', 'recipe_details', 'read_list', 'add_list_items', 'remove_list_items', 'check_list_items', 'update_settings',
    ])
  })
})

describe('converse on Madplan', () => {
  it('still swaps a dish on the plan', async () => {
    const card = (id: string, name: string) => ({ id, name, source_url: 'https://nemlig.com/x', active_minutes: 30, proteins: [], is_vegetarian: false, is_vegan: false })
    const { db } = fakeDb({ household_hidden_recipes: [] }, {
      recipe_cards: () => [card('a', 'Ret a'), card('b', 'Ret b')],
      plan_candidates: () => [card('c', 'Ret c')],
    })
    const { client } = fakeClient([
      [tool('search_recipes', { part: 'main', words: ['karry'] })],
      [tool('replace_dish', { date: '2026-12-09', part: 'main', recipe_id: 'c' })],
      [text('Byttet.')],
    ])
    const out = await converse({
      ...base(db, client, where({ tab: 'madplan', planId: 'p1' }), 'Noget med karry onsdag'),
      planId: 'p1',
      slots: [{ date: '2026-12-08', main_id: 'a', side_id: null, locked: false }, { date: '2026-12-09', main_id: 'b', side_id: null, locked: false }],
    })
    expect(out.changes).toEqual([{ date: '2026-12-09', part: 'main', recipe_id: 'c', from: 'Ret b', from_id: 'b', to: 'Ret c' }])
    expect(out.extras).toEqual([])
  })

  it('tells Sous the time limit counts total time and shows it per recipe', async () => {
    const card = (id: string, name: string, passive: number | null = null) => ({ id, name, source_url: 'https://nemlig.com/x', active_minutes: 15, passive_minutes: passive, proteins: [], is_vegetarian: false, is_vegan: false })
    const { db, calls } = fakeDb({ household_hidden_recipes: [] }, {
      recipe_cards: () => [card('a', 'Ret a', 20), card('b', 'Ret b')],
      plan_candidates: () => [card('c', 'Ret c', 25)],
    })
    const { client, params } = fakeClient([[tool('search_recipes', { part: 'main', words: ['karry'] })], [text('Svar.')]])
    const msg = base(db, client, where({ tab: 'madplan', planId: 'p1' }), 'Noget med karry')
    await converse({ ...msg, settings: { ...msg.settings, maxMinutes: 45 }, planId: 'p1', slots: [{ date: '2026-12-08', main_id: 'a', side_id: null, locked: false }, { date: '2026-12-09', main_id: 'b', side_id: null, locked: false }] })
    expect(calls.find((c) => c.table === 'rpc:plan_candidates')!.payload).toMatchObject({ p_max_minutes: 45 })
    const sent = JSON.stringify(params)
    expect(sent).toContain('højst 45 min i alt (forberedelse dagen før tæller ikke)')
    expect(sent).toContain('Ret a [nemlig.com, 15 min arbejde, 35 min i alt')
    expect(sent).toContain('Ret b [nemlig.com, 15 min i alt')
    expect(sent).toContain('c | Ret c | nemlig.com | 15 min arbejde, 40 min i alt |')
  })

  const card = (id: string, name: string) => ({ id, name, source_url: 'https://nemlig.com/x', active_minutes: 30, proteins: [], is_vegetarian: false, is_vegan: false })
  const twoWeeks = [
    { date: '2026-12-08', main_id: 'a', side_id: null, locked: false },
    { date: '2026-12-09', main_id: 'b', side_id: null, locked: false },
    { date: '2026-12-15', main_id: 'd', side_id: null, locked: false },
  ]
  const swapTo = async (message: string, date: string) => {
    const { db } = fakeDb({ household_hidden_recipes: [] }, {
      recipe_cards: () => [card('a', 'Ret a'), card('b', 'Ret b'), card('d', 'Ret d')],
      plan_candidates: () => [card('c', 'Ret c')],
    })
    const { client, params } = fakeClient([
      [tool('search_recipes', { part: 'main', words: ['karry'] })],
      [tool('replace_dish', { date, part: 'main', recipe_id: 'c' })],
      [text('Svar.')],
    ])
    const out = await converse({ ...base(db, client, where({ tab: 'madplan', planId: 'p1' }), message), planId: 'p1', slots: twoWeeks })
    return { out, toolResult: JSON.stringify((params[2].messages as unknown[]).at(-1)) }
  }

  it('refuses to guess when the message names a dinner number the plan does not have', async () => {
    const { out, toolResult } = await swapTo('Byt dag 4 til noget med karry', '2026-12-09')
    expect(out.changes).toEqual([])
    expect(toolResult).toContain('Ikke byttet. \\"dag 4\\" passer ikke på én middag')
  })

  describe('dinner numbers count the dinners in the plan, not skipped dates', () => {
    const gapWeek = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-11', '2026-12-12']
      .map((date, i) => ({ date, main_id: `m${i + 1}`, side_id: null, locked: false }))
    const swapGap = async (date: string) => {
      const { db } = fakeDb({ household_hidden_recipes: [] }, {
        recipe_cards: () => gapWeek.map((s) => card(s.main_id, `Ret ${s.main_id}`)),
        plan_candidates: () => [card('h', 'Hakkebøf')],
      })
      const { client, params } = fakeClient([
        [tool('search_recipes', { part: 'main', words: ['hakkebøf'] })],
        [tool('replace_dish', { date, part: 'main', recipe_id: 'h' })],
        [text('Svar.')],
      ])
      const out = await converse({ ...base(db, client, where({ tab: 'madplan', planId: 'p1' }), 'Lav dag 4 om til hakkebøf'), planId: 'p1', slots: gapWeek })
      return { out, prompt: JSON.stringify(params[0].messages), toolResult: JSON.stringify((params[2].messages as unknown[]).at(-1)) }
    }

    it('swaps the fourth dinner', async () => {
      const { out, prompt } = await swapGap('2026-12-09')
      expect(out.changes).toEqual([{ date: '2026-12-09', part: 'main', recipe_id: 'h', from: 'Ret m4', from_id: 'm4', to: 'Hakkebøf' }])
      expect(prompt).toContain('Middag 4: ons 9. dec (2026-12-09')
      expect(prompt).toContain('Middag 5: fre 11. dec (2026-12-11')
    })

    it('refuses another dinner', async () => {
      const { out, toolResult } = await swapGap('2026-12-06')
      expect(out.changes).toEqual([])
      expect(toolResult).toContain('Beskeden peger på ons 9. dec, ikke søn 6. dec')
    })
  })

  it('refuses when a weekday appears twice in the plan', async () => {
    const { out, toolResult } = await swapTo('Noget med karry tirsdag', '2026-12-08')
    expect(out.changes).toEqual([])
    expect(toolResult).toContain('passer på flere middage: tir 8. dec, tir 15. dec')
  })

  it('refuses a date that has no dinner and a swap on another day than the one named', async () => {
    expect((await swapTo('Karry den 10. december', '2026-12-09')).out.changes).toEqual([])
    expect((await swapTo('Karry onsdag', '2026-12-08')).toolResult).toContain('Beskeden peger på ons 9. dec, ikke tir 8. dec')
  })

  it('names the date and the replaced dish after a clear swap', async () => {
    const { out, toolResult } = await swapTo('Karry tirsdag den 15. december', '2026-12-15')
    expect(out.changes).toEqual([{ date: '2026-12-15', part: 'main', recipe_id: 'c', from: 'Ret d', from_id: 'd', to: 'Ret c' }])
    expect(toolResult).toContain('Byttet tir 15. dec: Ret d er skiftet ud med Ret c.')
  })

  it('tells the model to ask instead of guessing and to name what it replaced', async () => {
    const { db } = fakeDb({})
    const { client, params } = fakeClient([[text('Hej.')]])
    await converse(base(db, client, where({ tab: 'madplan' }), 'Hej'))
    const system = JSON.stringify(params[0].system)
    expect(system).toContain('spørg hvilken middag der menes')
    expect(system).toContain('Nævn for hvert byt datoen og retten der blev skiftet ud')
  })
})
