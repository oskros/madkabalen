import { supabase } from './supabase'
import type { Pools, Recipe, Settings, Slot } from './types'
import { defaultSettings } from './types'
import { splitEvents } from './chatStream'
import { cleanWeights, type SourceWeights } from './sources'
import type { RatingRow } from './ratings'

export type Household = { id: string; name: string; servings: number; adults: number; child_ages: number[]; avoid: string[]; source_weights: SourceWeights; invite_code: string; invite_expires_at: string; llm_enabled: boolean; frozen_fish: boolean }
export type Member = { user_id: string; name: string; joined_at: string; is_me: boolean; is_creator: boolean }
export type PlanStatus = 'draft' | 'locked'
export type Plan = { id: string | null; week: string; status: PlanStatus; settings: Settings; slots: Slot[] }
export type RecipeDetail = {
  id: string
  name: string
  source_url: string | null
  servings: string | null
  prep_minutes: number | null
  cook_minutes: number | null
  passive_minutes: number | null
  ingredients: { item: string; group?: string }[] | null
  instructions: string[] | null
  image_url: string | null
  pre_prep_minutes: number | null
  pre_prep_note: string | null
}
export type { Line as GroceryLine } from './grocery'
import type { Line as GroceryLine } from './grocery'

function check<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message)
  return res.data as NonNullable<T>
}

export async function myHousehold(): Promise<Household | null> {
  const rows = check(await supabase.from('households').select('id, name, servings, adults, child_ages, avoid, source_weights, invite_code, invite_expires_at, llm_enabled, frozen_fish').limit(1))
  return rows[0] ? { ...rows[0], avoid: rows[0].avoid ?? [], source_weights: cleanWeights(rows[0].source_weights) } : null
}

export async function members(): Promise<Member[]> {
  return check(await supabase.rpc('household_people')) as Member[]
}

export async function createHousehold(name: string) {
  check(await supabase.rpc('create_household', { p_name: name }))
}

export async function joinHousehold(code: string) {
  check(await supabase.rpc('join_household', { p_code: code }))
}

export async function removeMember(userId: string) {
  check(await supabase.rpc('remove_member', { p_user: userId }))
}

export async function leaveHousehold() {
  check(await supabase.rpc('leave_household'))
}

export async function newInviteCode(): Promise<string> {
  return check(await supabase.rpc('new_invite_code'))
}

export async function updateHousehold(id: string, patch: Partial<Pick<Household, 'name' | 'adults' | 'child_ages' | 'avoid' | 'source_weights' | 'frozen_fish'>>) {
  check(await supabase.from('households').update(patch).eq('id', id))
}

export async function recipeCards(ids: string[]): Promise<Map<string, Recipe>> {
  if (ids.length === 0) return new Map()
  const rows = check(await supabase.rpc('recipe_cards', { p_ids: ids })) as Recipe[]
  return new Map(rows.map((r) => [r.id, r]))
}

export async function hadBefore(recipeId: string, before: string): Promise<boolean> {
  const rows = check(
    await supabase
      .from('plan_slots')
      .select('plan_id')
      .or(`main_id.eq.${recipeId},side_id.eq.${recipeId}`)
      .lt('date', before)
      .limit(1),
  )
  return rows.length > 0
}

export async function savedWeeks(): Promise<{ week: string; status: PlanStatus }[]> {
  return check(await supabase.from('plans').select('week, status').not('week', 'is', null).order('week', { ascending: false }))
}

export async function deletePlan(id: string) {
  check(await supabase.from('plans').delete().eq('id', id))
}

export async function lastSettings(): Promise<Settings> {
  const rows = check(await supabase.from('plans').select('settings, plan_slots(count)').order('week', { ascending: false }).limit(1)) as { settings: Partial<Settings> | null; plan_slots: { count: number }[] }[]
  return { ...withDefaults(rows[0]?.settings, rows[0]?.plan_slots[0]?.count), include: [] }
}

function withDefaults(saved: Partial<Settings> | null | undefined, dinners?: number): Settings {
  const s = { ...defaultSettings, ...(saved ?? {}) }
  return { ...s, days: dinners || defaultSettings.days, avoid: s.avoid ?? [], include: s.include ?? [] }
}

export async function loadPlan(week: string): Promise<Plan> {
  const plans = check(await supabase.from('plans').select('id, week, status, settings').eq('week', week).order('created_at').limit(1))
  const plan = plans[0]
  if (!plan) return { id: null, week, status: 'draft', settings: defaultSettings, slots: [] }
  const rows = check(
    await supabase.from('plan_slots').select('date, main_id, side_id, locked').eq('plan_id', plan.id).order('date'),
  )
  const cards = await recipeCards(rows.flatMap((s) => [s.main_id, s.side_id]).filter((x): x is string => Boolean(x)))
  return {
    id: plan.id,
    week,
    status: plan.status,
    settings: withDefaults(plan.settings, rows.length),
    slots: rows.map((s, i) => ({
      day: i + 1,
      date: s.date,
      main: s.main_id ? cards.get(s.main_id) ?? null : null,
      side: s.side_id ? cards.get(s.side_id) ?? null : null,
      locked: s.locked,
    })),
  }
}

export class DateTaken extends Error {
  constructor() {
    super('Der er allerede en middag på en af dagene.')
  }
}

export async function savePlan(householdId: string, plan: Plan): Promise<string> {
  const slots = plan.slots.map((s) => {
    if (!s.date) throw new Error(`Dag ${s.day} mangler en dato.`)
    return { household_id: householdId, date: s.date, day: s.day, main_id: s.main?.id ?? null, side_id: s.side?.id ?? null, locked: s.locked }
  })
  const { days: _days, ...settings } = plan.settings
  const row = { household_id: householdId, week: plan.week, status: plan.status, settings, updated_at: new Date().toISOString() }
  const id = plan.id
    ? (check(await supabase.from('plans').update(row).eq('id', plan.id).select('id').single()) as { id: string }).id
    : (check(await supabase.from('plans').insert(row).select('id').single()) as { id: string }).id
  const saved = await supabase.from('plan_slots').upsert(slots.map((s) => ({ ...s, plan_id: id })), { onConflict: 'plan_id,date' })
  if (saved.error) {
    if (!plan.id) await supabase.from('plans').delete().eq('id', id)
    if (saved.error.code === '23505') throw new DateTaken()
    throw new Error(saved.error.message)
  }
  const dropped = supabase.from('plan_slots').delete().eq('plan_id', id)
  check(await (slots.length ? dropped.not('date', 'in', `(${slots.map((s) => s.date).join(',')})`) : dropped))
  return id
}

type CandidateQuery = {
  mealType?: 'main' | 'side'
  maxMinutes?: number | null
  vegetarian?: boolean
  vegan?: boolean
  pescetarian?: boolean
  avoid?: string[]
  dish?: string[]
  include?: string[]
  keywords?: string[]
  exclude?: string[]
  require?: string
  limit?: number
}

async function candidates(q: CandidateQuery): Promise<Recipe[]> {
  return check(
    await supabase.rpc('plan_candidates', {
      p_meal_type: q.mealType ?? 'main',
      p_max_minutes: q.maxMinutes ?? null,
      p_vegetarian: q.vegetarian ?? false,
      p_vegan: q.vegan ?? false,
      p_avoid: q.avoid?.length ? q.avoid : null,
      p_dish: q.dish?.length ? q.dish : null,
      p_include: q.include?.length ? q.include : null,
      p_keywords: q.keywords?.length ? q.keywords : null,
      p_exclude: q.exclude ?? [],
      p_month: new Date().getMonth() + 1,
      p_limit: q.limit ?? 150,
      p_require: q.require ?? null,
      p_pescetarian: q.pescetarian ?? false,
    }),
  ) as Recipe[]
}

export async function loadPools(settings: Settings, exclude: string[] = []): Promise<Pools> {
  const { maxMinutes, avoid, include, days, vegDays, veganDays, pescDays } = settings
  const allDiet = {
    vegan: veganDays >= days,
    vegetarian: vegDays + veganDays >= days,
    pescetarian: pescDays >= days,
  }
  const none = Promise.resolve([] as Recipe[])
  const [mains, veg, vegan, pesc, sides, ...required] = await Promise.all([
    candidates({ maxMinutes, avoid, include, exclude }),
    vegDays > 0 ? candidates({ maxMinutes, avoid, include, vegetarian: true, exclude, limit: 80 }) : none,
    veganDays > 0 ? candidates({ maxMinutes, avoid, include, vegan: true, exclude, limit: 60 }) : none,
    pescDays > 0 ? candidates({ maxMinutes, avoid, include, pescetarian: true, exclude, limit: 60 }) : none,
    candidates({ mealType: 'side', maxMinutes: 30, avoid, include, exclude, limit: 60 }),
    ...include.flatMap((name) => [
      candidates({ maxMinutes, avoid, ...allDiet, require: name, exclude, limit: 40 }),
      candidates({ mealType: 'side', maxMinutes: 30, avoid, require: name, exclude, limit: 20 }),
    ]),
  ])
  const byIngredient = Object.fromEntries(include.map((name, i) => [name, { mains: required[2 * i], sides: required[2 * i + 1] }]))
  return { mains, veg, vegan, pesc, sides, include: byIngredient }
}

export async function recipeDetail(id: string): Promise<RecipeDetail> {
  const detail = check(
    await supabase
      .from('recipes')
      .select('id, name, source_url, servings, prep_minutes, cook_minutes, passive_minutes, ingredients, instructions, image_url, pre_prep_minutes, pre_prep_note')
      .eq('id', id)
      .single(),
  )
  images.set(id, detail.image_url)
  return detail
}

const images = new Map<string, string | null>()

export function knownImage(id: string): string | null | undefined {
  return images.get(id)
}

export async function prefetchImages(ids: string[]) {
  const missing = [...new Set(ids)].filter((id) => !images.has(id))
  if (missing.length === 0) return
  const rows = check(await supabase.from('recipes').select('id, image_url').in('id', missing)) as { id: string; image_url: string | null }[]
  rows.forEach((r) => images.set(r.id, r.image_url))
}

export async function prePrep(ids: string[]): Promise<Record<string, number>> {
  if (ids.length === 0) return {}
  const rows = check(await supabase.from('recipes').select('id, pre_prep_minutes').in('id', ids).gt('pre_prep_minutes', 0)) as { id: string; pre_prep_minutes: number }[]
  return Object.fromEntries(rows.map((r) => [r.id, r.pre_prep_minutes]))
}

export async function groceryLines(planId: string): Promise<GroceryLine[]> {
  return check(await supabase.rpc('grocery_items', { p_plan_id: planId })) as GroceryLine[]
}

export async function rate(recipeId: string, rating: number | null, comment?: string | null) {
  if (rating == null) {
    check(await supabase.from('recipe_ratings').delete().eq('recipe_id', recipeId))
    return
  }
  check(
    await supabase
      .from('recipe_ratings')
      .upsert({ recipe_id: recipeId, rating, ...(comment !== undefined ? { comment } : {}) }, { onConflict: 'user_id,recipe_id' }),
  )
}

export async function ratingsFor(recipeId: string): Promise<RatingRow[]> {
  return check(await supabase.rpc('recipe_ratings_for', { p_recipe: recipeId })) as RatingRow[]
}

export async function hiddenForUs(recipeId: string): Promise<boolean> {
  const rows = check(await supabase.from('household_hidden_recipes').select('recipe_id').eq('recipe_id', recipeId).limit(1))
  return rows.length > 0
}

export async function hiddenRecipes(): Promise<{ id: string; name: string }[]> {
  const rows = check(await supabase.from('household_hidden_recipes').select('recipe_id, recipes(name)').order('created_at', { ascending: false })) as unknown as { recipe_id: string; recipes: { name: string } | null }[]
  return rows.map((r) => ({ id: r.recipe_id, name: r.recipes?.name ?? r.recipe_id }))
}

export async function setHidden(recipeId: string, hidden: boolean) {
  if (hidden) check(await supabase.from('household_hidden_recipes').upsert({ recipe_id: recipeId }, { onConflict: 'household_id,recipe_id', ignoreDuplicates: true }))
  else check(await supabase.from('household_hidden_recipes').delete().eq('recipe_id', recipeId))
}

export type ChatChange = { day: number; part: 'main' | 'side'; recipe_id: string; from: string | null; from_id?: string | null; to: string }
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; changes: ChatChange[]; created_at: string }
export type Budget = { spent: number; budget: number }
export type ChatResult = { reply: string; changes: ChatChange[]; budget: Budget | null }

export class ChatError extends Error {
  constructor(message: string, readonly budget: Budget | null) {
    super(message)
  }
}

export async function chatMessages(planId: string): Promise<ChatMessage[]> {
  return check(
    await supabase.from('chat_messages').select('id, role, content, changes, created_at').eq('plan_id', planId).order('created_at').limit(200),
  ) as ChatMessage[]
}

export async function llmBudget(): Promise<Budget | null> {
  const rows = check(await supabase.rpc('my_llm_budget')) as { spent_micro_usd: number; budget_micro_usd: number }[]
  return rows[0] ? { spent: Number(rows[0].spent_micro_usd), budget: Number(rows[0].budget_micro_usd) } : null
}

const noAnswer = 'Claude svarede ikke. Prøv igen.'

export async function chat(planId: string, text: string, onStatus: (text: string) => void = () => {}): Promise<ChatResult> {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
  const { data: { session } } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${session?.access_token ?? key}` },
      body: JSON.stringify({ plan_id: planId, text }),
    })
  } catch {
    throw new ChatError(noAnswer, null)
  }
  if (!res.ok || (res.headers.get('Content-Type') ?? '').includes('application/json')) {
    const body = await res.json().catch(() => null)
    if (!res.ok || !body) throw new ChatError(body?.error ?? noAnswer, body?.budget ?? null)
    return body as ChatResult
  }
  if (!res.body) throw new ChatError(noAnswer, null)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }))
    const { events, rest } = splitEvents(done ? `${buffer}\n` : buffer + (value ?? ''))
    buffer = rest
    for (const e of events) {
      if (e.type === 'status') onStatus(e.text)
      if (e.type === 'error') throw new ChatError(e.error || noAnswer, (e.budget as Budget | null) ?? null)
      if (e.type === 'done') {
        reader.cancel().catch(() => {})
        return { reply: e.reply, changes: e.changes as ChatChange[], budget: (e.budget as Budget | null) ?? null }
      }
    }
    if (done) throw new ChatError(noAnswer, null)
  }
}

export type BrowseQuery = {
  query?: string
  ingredients?: string[]
  source?: string
  mealType?: string
  maxMinutes?: number | null
  vegetarian?: boolean
  vegan?: boolean
  dish?: string
  sort?: 'suggested' | 'name' | 'time' | 'rating'
}

export async function browse(q: BrowseQuery, offset = 0, limit = 48): Promise<{ recipes: Recipe[]; total: number }> {
  const rows = check(
    await supabase.rpc('browse_recipes', {
      p_query: q.query || null,
      p_ingredients: q.ingredients?.length ? q.ingredients : null,
      p_source: q.source || null,
      p_meal_type: q.mealType || null,
      p_max_minutes: q.maxMinutes ?? null,
      p_vegetarian: q.vegetarian ?? false,
      p_vegan: q.vegan ?? false,
      p_dish: q.dish || null,
      p_sort: q.sort ?? 'suggested',
      p_limit: limit,
      p_offset: offset,
    }),
  ) as (Recipe & { total: number })[]
  return { recipes: rows, total: rows[0]?.total ?? 0 }
}

export async function recipeSources(): Promise<{ host: string; recipes: number }[]> {
  return check(await supabase.rpc('recipe_sources')) as { host: string; recipes: number }[]
}

export async function includeSuggestions(limit = 16): Promise<{ name: string; in_season: boolean }[]> {
  return check(await supabase.rpc('include_suggestions', { p_limit: limit })) as { name: string; in_season: boolean }[]
}

type CatalogRow = { name: string; recipes: number; family: string | null }

export async function ingredientCatalog(): Promise<CatalogRow[]> {
  const page = 1000
  const rows: CatalogRow[] = []
  for (;;) {
    const got = check(await supabase.rpc('ingredient_catalog').range(rows.length, rows.length + page - 1)) as CatalogRow[]
    rows.push(...got)
    if (got.length < page) return rows
  }
}

export async function ingredientCatalogVersion(): Promise<string> {
  return check(await supabase.rpc('ingredient_catalog_version')) as string
}

export async function ingredientNames(prefix: string, limit = 12): Promise<string[]> {
  const rows = check(await supabase.rpc('ingredient_search', { p_prefix: prefix.trim().slice(0, 40), p_limit: limit })) as { name: string }[]
  return rows.map((r) => r.name)
}

export async function avoidHits(ids: string[], avoid: string[]): Promise<Set<string>> {
  const rows = check(await supabase.rpc('avoid_hits', { p_ids: ids, p_avoid: avoid })) as string[]
  return new Set(rows)
}
