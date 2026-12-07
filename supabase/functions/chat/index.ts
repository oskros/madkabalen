import Anthropic from 'npm:@anthropic-ai/sdk@1.17.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import { addDays, today as todayInCopenhagen } from '../_shared/dates.ts'
import { NEIGHBOUR_DAYS, noUsage, offSources, snapshot, type ChatLine, type Change, type Snap, type Usage } from './logic.ts'
import { converse, NEIGHBOURS_MAX, persist, Refused, SLOTS_MAX, TooLong, type Neighbour, type SlotRow } from './agent.ts'
import type { Db } from './apptools.ts'
import { DINNER_DEFAULT, fitChanges, MAX_BODY, MAX_TEXT, parseContext, readBody, storedContext, textList, type HouseholdSettings, type RecipeDetailRow } from './context.ts'

const ORIGINS = ['https://oskros.github.io', 'http://localhost:5173', 'http://localhost:5180', 'http://localhost:4173']

type Cors = Record<string, string>
type Reply = (status: number, body: unknown) => Response

function corsFor(req: Request): Cors {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

const jsonWith = (cors: Cors): Reply => (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  const cors = corsFor(req)
  const json = jsonWith(cors)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Kun POST.' })
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY) return json(413, { error: 'Beskeden er for lang.' })
  try {
    return await handle(req, cors, json)
  } catch (e) {
    logError('chat failed', e)
    const f = failure(e)
    return json(f.status, { error: f.error })
  }
})

function logError(what: string, e: unknown) {
  const err = (e && typeof e === 'object' ? e : {}) as { name?: unknown; code?: unknown; status?: unknown; message?: unknown }
  console.error(what, String(err.code ?? err.status ?? err.name ?? ''), typeof err.message === 'string' ? err.message.slice(0, 300) : String(e).slice(0, 300))
}

function failure(e: unknown): { status: number; error: string } {
  if (e instanceof TooLong) return { status: 422, error: 'Der er for meget at læse for Claude.' }
  if (e instanceof Refused) return { status: 422, error: 'Claude ville ikke svare på det. Prøv at skrive det anderledes.' }
  if (e instanceof Anthropic.RateLimitError) return { status: 503, error: 'Claude har travlt. Prøv igen om lidt.' }
  if (e instanceof Anthropic.AuthenticationError) return { status: 500, error: 'Claude er ikke sat op endnu.' }
  if (e instanceof Anthropic.APIError) return { status: 502, error: 'Claude svarede ikke. Prøv igen.' }
  return { status: 500, error: 'Det gik galt. Prøv at skrive det anderledes.' }
}

async function budgetOf(db: SupabaseClient) {
  const { data } = await db.rpc('my_llm_budget')
  const row = Array.isArray(data) ? data[0] : null
  return row ? { spent: Number(row.spent_micro_usd), budget: Number(row.budget_micro_usd) } : null
}

async function handle(req: Request, cors: Cors, json: Reply) {
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'Log ind igen.' })
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  })
  const adminDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: userData, error: userError } = await userDb.auth.getUser()
  if (userError || !userData?.user) return json(401, { error: 'Log ind igen.' })
  const userId = userData.user.id
  const { data: household, error: householdError } = await userDb.rpc('my_household')
  if (householdError) return json(401, { error: 'Log ind igen.' })
  if (!household) return json(403, { error: 'Du er ikke med i en familie.' })

  const raw = await readBody(req)
  if (raw === null) return json(413, { error: 'Beskeden er for lang.' })
  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return json(400, { error: 'Ugyldig besked.' })
  }
  if (!body || typeof body !== 'object') return json(400, { error: 'Ugyldig besked.' })
  const ctx = parseContext(body)
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_TEXT) : ''
  if (!text) return json(400, { error: 'Skriv en besked.' })
  const db = userDb as unknown as Db

  let slots: SlotRow[] = []
  let neighbours: Neighbour[] = []
  let planSettings: Record<string, unknown> = {}
  if (ctx.planId) {
    const { data: plan, error: planError } = await userDb.from('plans').select('id, household_id, settings, freezer').eq('id', ctx.planId).maybeSingle()
    if (planError) throw planError
    if (!plan || plan.household_id !== household) {
      ctx.planId = null
    } else {
      planSettings = { ...(plan.settings ?? {}), freezer: plan.freezer ?? [] }
      const { data: slotRows, error: slotsError } = await userDb.from('plan_slots').select('date, main_id, side_id, locked').eq('plan_id', ctx.planId).order('date').limit(SLOTS_MAX)
      if (slotsError) throw slotsError
      slots = (slotRows ?? []) as SlotRow[]
      if (slots.length) {
        const { data: near, error: nearError } = await userDb.from('plan_slots').select('date, main_id').neq('plan_id', ctx.planId)
          .gte('date', addDays(slots[0].date, -NEIGHBOUR_DAYS)).lte('date', addDays(slots[slots.length - 1].date, NEIGHBOUR_DAYS)).order('date').limit(NEIGHBOURS_MAX)
        if (nearError) throw nearError
        neighbours = (near ?? []) as Neighbour[]
      }
    }
  }
  const today = todayInCopenhagen()

  let listName: string | null = null
  if (ctx.listId) {
    const { data: list } = await userDb.from('shopping_lists').select('name').eq('id', ctx.listId).is('deleted_at', null).maybeSingle()
    listName = list?.name ?? null
    if (!list) ctx.listId = null
  }
  let recipe: RecipeDetailRow | null = null
  if (ctx.recipeId) {
    const { data } = await userDb.from('recipes').select('id, name, servings, prep_minutes, cook_minutes, passive_minutes, ingredients, instructions, source_url')
      .eq('id', ctx.recipeId).maybeSingle()
    recipe = (data as RecipeDetailRow | null) ?? null
    if (!recipe) ctx.recipeId = null
  }

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json(503, { error: 'Claude er ikke sat op endnu.' })

  const { data: started, error: startError } = await adminDb.rpc('begin_llm_request', { p_user: userId, p_household: household })
  if (startError) throw startError
  if (started === -1) return json(403, { error: 'Claude er ikke slået til for jeres familie.' })
  if (started === -2) return json(429, { error: 'Claude er brugt meget i dag. Prøv igen i morgen.', budget: await budgetOf(userDb) })
  if (started === -3) return json(429, { error: 'Du har brugt dagens Claude-forbrug. Prøv igen i morgen.', budget: await budgetOf(userDb) })

  const { data: home } = await userDb.from('households').select('avoid, avoid_groups, allergies, source_weights, dinner_time, adults, child_ages, frozen_fish').eq('id', household).maybeSingle()
  const homeSettings: HouseholdSettings = {
    dinner_time: String(home?.dinner_time ?? DINNER_DEFAULT).slice(0, 5),
    adults: Number(home?.adults ?? 2),
    child_ages: Array.isArray(home?.child_ages) ? home.child_ages : [],
    frozen_fish: Boolean(home?.frozen_fish),
    avoid: Array.isArray(home?.avoid) ? home.avoid : [],
    avoid_groups: Array.isArray(home?.avoid_groups) ? home.avoid_groups : [],
    allergies: Array.isArray(home?.allergies) ? home.allergies : [],
  }
  const settings = {
    ...planSettings,
    avoid: [...new Set([...textList(homeSettings.avoid), ...textList(planSettings.avoid)])],
    offSources: offSources(home?.source_weights),
    avoidGroups: homeSettings.avoid_groups,
    allergies: homeSettings.allergies,
  }

  const { data: past } = await userDb.from('chat_messages').select('role, content, changes, context').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(10)
  const history = ((past ?? []) as ChatLine[]).reverse()
  let before: unknown = null
  if (ctx.planId) {
    const { data: lastReply } = await userDb.from('chat_messages').select('plan_after').eq('plan_id', ctx.planId).eq('role', 'assistant')
      .not('plan_after', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
    before = lastReply?.plan_after ?? null
  }
  const client = new Anthropic({ apiKey, maxRetries: 1 })
  const where = { context: ctx, userId, householdId: household as string, household: homeSettings, listName, recipe }
  const context = storedContext(ctx, recipe?.name ?? listName ?? null)

  const recordUsage = async (u: Usage, cost: number) => {
    try {
      const { error } = await adminDb.rpc('record_llm_usage', {
        p_user: userId, p_household: household, p_input: u.input, p_output: u.output, p_cache_read: u.cacheRead, p_cache_write: u.cacheWrite, p_cost: cost,
      })
      if (error) logError('usage not recorded', error)
    } catch (e) {
      logError('usage not recorded', e)
    }
  }

  const work = async (onStatus: (text: string) => void) => {
    const usage = { total: noUsage }
    const out = await converse({ db, client, planId: ctx.planId, slots, today, neighbours, text, settings, history, before, usage, onUsage: recordUsage, where, onStatus })
    if (ctx.planId) await persist(db, ctx.planId, out.week, out.changes)
    const result: { reply: string; changes: Change[]; extras: unknown[]; after: Snap[] | null } = {
      reply: out.reply, changes: out.changes, extras: out.extras, after: ctx.planId ? snapshot(out.week) : null,
    }
    const planChanges = result.changes.map((c) => ({ ...c, plan_id: ctx.planId }))
    const stored = fitChanges<unknown>([...planChanges, ...result.extras])
    const { error: insertError } = await adminDb.from('chat_messages').insert([
      { plan_id: ctx.planId, household_id: household, user_id: userId, role: 'user', content: text, changes: [], context },
      { plan_id: ctx.planId, household_id: household, user_id: userId, role: 'assistant', content: result.reply, changes: stored, plan_after: result.after, context },
    ])
    if (insertError) throw insertError
    return { reply: result.reply, changes: stored, budget: await budgetOf(userDb) }
  }

  const encoder = new TextEncoder()
  let listening = true
  let done: Promise<void> = Promise.resolve()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: Record<string, unknown>) => {
        if (!listening) return
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        } catch {
          listening = false
        }
      }
      done = (async () => {
        try {
          const res = await work((status) => send({ type: 'status', text: status }))
          send({ type: 'done', ...res })
        } catch (e) {
          logError('chat failed', e)
          send({ type: 'error', error: failure(e).error, budget: await budgetOf(userDb).catch(() => null) })
        } finally {
          if (listening) {
            try {
              controller.close()
            } catch {
              listening = false
            }
          }
        }
      })()
    },
    cancel() {
      listening = false
    },
  })
  ;(globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(done)
  return new Response(stream, { headers: { ...cors, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache' } })
}
