import { addDays, today as todayInCopenhagen } from '../_shared/dates.ts'
import { NEIGHBOUR_DAYS } from '../_shared/planning.ts'
import { kcalText, withoutSide, type KcalRow } from '../_shared/kcal.ts'
import { CHAT_HISTORY_MAX, currentConversation, NO_USAGE, offSources, snapshot, type ChatLine, type Change, type Snap, type Usage } from './logic.ts'
import { converse, NEIGHBOURS_MAX, persist, SLOTS_MAX, type Converse, type Neighbour, type DinnerRow } from './agent.ts'
import type { Db } from './apptools.ts'
import { budgetFrom, DINNER_DEFAULT, fitChanges, MAX_TEXT, parseContext, readBody, storedContext, textList, type ChatContext, type HouseholdSettings, type RecipeDetailRow } from './context.ts'

export type Cors = Record<string, string>
export type Reply = (status: number, body: unknown) => Response
type Rows = any
export type Client = { from(table: string): Rows; rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: Rows; error: Rows }> }
export type UserDb = Client & { auth: { getUser(): PromiseLike<{ data: { user: { id: string } | null } | null; error: unknown }> } }
export type Deps = {
  clients(auth: string): { userDb: UserDb; adminDb: Client }
  apiKey: string | undefined
  model(apiKey: string): Converse['client']
  failure(e: unknown): { status: number; error: string }
  logError(what: string, e: unknown): void
  waitUntil(p: Promise<unknown>): void
}

export async function budgetOf(db: Client) {
  const { data } = await db.rpc('my_llm_budget')
  return budgetFrom(Array.isArray(data) ? data[0] : null)
}

export async function handle(req: Request, cors: Cors, json: Reply, deps: Deps) {
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'Log ind igen.' })
  const { userDb, adminDb } = deps.clients(auth)
  const { logError } = deps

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
  const apiKey = deps.apiKey
  if (!apiKey) return json(503, { error: 'Sous er ikke sat op endnu.' })

  const { data: started, error: startError } = await adminDb.rpc('begin_llm_request', { p_user: userId, p_household: household })
  if (startError) throw startError
  if (started === -1) return json(403, { error: 'Sous er ikke slået til for jeres familie.' })
  if (started === -2) return json(429, { error: 'Sous har fri resten af dagen.', budget: await budgetOf(userDb) })
  if (started === -3) return json(429, { error: 'Sous har fri resten af dagen.', budget: await budgetOf(userDb) })
  if (started === -4) return json(409, { error: 'Sous svarer allerede.' })

  const end = async () => {
    try {
      const { error } = await adminDb.rpc('end_llm_request', { p_user: userId })
      if (error) logError('request not ended', error)
    } catch (e) {
      logError('request not ended', e)
    }
  }
  try {
    return await answer({ userDb, adminDb, userId, household: household as string, ctx, text, apiKey }, cors, end, deps)
  } catch (e) {
    await end()
    throw e
  }
}

/** The stored estimate of a recipe shown alone, as the recipe sheet words it. */
async function kcalOf(db: Client, id: string): Promise<string | null> {
  const [{ data: rows }, { data: cards }] = await Promise.all([
    db.from('recipe_kcal').select('recipe_id, kcal, kcal_100g, yield_unit, servings_real').eq('recipe_id', id).limit(1),
    db.rpc('recipe_cards', { p_ids: [id] }),
  ])
  const row = (rows as KcalRow[] | null)?.[0] ?? null
  const card = Array.isArray(cards) ? cards.find((c) => c.id === id) : null
  return card ? kcalText(row?.kcal ?? null, withoutSide(card), card.meal_type, row) : null
}

type Ask = { userDb: UserDb; adminDb: Client; userId: string; household: string; ctx: ChatContext; text: string; apiKey: string }

async function answer(ask: Ask, cors: Cors, end: () => Promise<void>, deps: Deps): Promise<Response> {
  const { userDb, adminDb, userId, household, ctx, text, apiKey } = ask
  const { failure, logError } = deps
  const db = userDb as unknown as Db

  let slots: DinnerRow[] = []
  let neighbours: Neighbour[] = []
  let planSettings: Record<string, unknown> = {}
  let planSaved = false
  if (ctx.planId) {
    const { data: plan, error: planError } = await userDb.from('plans').select('id, household_id, status, settings, freezer').eq('id', ctx.planId).maybeSingle()
    if (planError) throw planError
    if (!plan || plan.household_id !== household) {
      ctx.planId = null
    } else {
      planSettings = { ...(plan.settings ?? {}), freezer: plan.freezer ?? [] }
      planSaved = plan.status === 'locked'
      const { data: slotRows, error: slotsError } = await userDb.from('plan_slots').select('date, main_id, side_id, locked, staple_id').eq('plan_id', ctx.planId).order('date').limit(SLOTS_MAX)
      if (slotsError) throw slotsError
      slots = (slotRows ?? []) as DinnerRow[]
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
    const { data } = await userDb.from('recipes').select('id, name, servings, prep_minutes, cook_minutes, passive_minutes, ingredients, instructions, step_groups, step_kinds, source_url')
      .eq('id', ctx.recipeId).maybeSingle()
    recipe = (data as RecipeDetailRow | null) ?? null
    if (!recipe) ctx.recipeId = null
  }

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

  const [{ data: past }, { data: prefs }] = await Promise.all([
    userDb.from('chat_messages').select('role, content, changes, context, created_at').eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(CHAT_HISTORY_MAX),
    userDb.from('person_prefs').select('chat_fresh_from, show_kcal').eq('user_id', userId).maybeSingle(),
  ])
  const showKcal = prefs?.show_kcal === true
  const recipeKcal = showKcal && recipe ? await kcalOf(userDb, recipe.id) : null
  const history = currentConversation(((past ?? []) as (ChatLine & { created_at: string })[]).reverse(), prefs?.chat_fresh_from ?? null)
  let before: unknown = null
  if (ctx.planId) {
    const { data: lastReply } = await userDb.from('chat_messages').select('plan_after').eq('plan_id', ctx.planId).eq('role', 'assistant')
      .not('plan_after', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
    before = lastReply?.plan_after ?? null
  }
  const client = deps.model(apiKey)
  const where = { context: ctx, userId, householdId: household, household: homeSettings, listName, recipe, kcal: { show: showKcal, recipe: recipeKcal } }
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
    const usage = { total: NO_USAGE }
    const out = await converse({
      db, client, planId: ctx.planId, slots, today, neighbours, text, settings, history, before, usage, onUsage: recordUsage, where, onStatus, saved: planSaved,
      onError: (e, what) => logError(what ? `tool failed ${what}` : 'tool failed', e),
    })
    const proposing = planSaved
    const saved = !ctx.planId ? { changes: [], error: null } : proposing ? { changes: out.changes, error: null } : await persist(db, ctx.planId, out.dinners, out.changes)
    if (saved.error) logError('plan not saved', saved.error)
    const result: { reply: string; changes: Change[]; extras: unknown[]; after: Snap[] | null } = {
      reply: saved.error ? `${out.reply}\n\nNogle byt blev ikke gemt.` : out.reply,
      changes: saved.changes, extras: out.extras, after: ctx.planId && !saved.error && !proposing ? snapshot(out.dinners) : null,
    }
    const planChanges = result.changes.map((c) => ({ ...c, plan_id: ctx.planId, ...(proposing ? { proposed: true } : {}) }))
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
        let last: Record<string, unknown>
        try {
          last = { type: 'done', ...await work((status) => send({ type: 'status', text: status })) }
        } catch (e) {
          logError('chat failed', e)
          last = { type: 'error', error: failure(e).error, budget: await budgetOf(userDb).catch(() => null) }
        } finally {
          await end()
        }
        send(last)
        if (listening) {
          try {
            controller.close()
          } catch {
            listening = false
          }
        }
      })()
    },
    cancel() {
      listening = false
    },
  })
  deps.waitUntil(done)
  return new Response(stream, { headers: { ...cors, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache' } })
}
