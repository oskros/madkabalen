import { supabase } from './supabase'
import type { FoodGroup } from './diet'
import type { Allergy } from './allergies'
import type { Pools, Recipe, Settings, Slot } from './types'
import { defaultSettings } from './types'
import { splitEvents } from './chatStream'
import { cleanWeights, type SourceWeights } from './sources'
import type { ReviewRow } from './ratings'
import { addDays, dayNo } from './dates'
import { historyDays } from './ratingPrompt'
import { DINNER_DEFAULT, type ChatContext, type ListChange, type RecipeCard, type SettingChange, type StoredContext } from '../supabase/functions/chat/context'
import { EXCLUDE_MAX } from '../supabase/functions/chat/logic'

export type Household = { id: string; name: string; servings: number; adults: number; child_ages: number[]; avoid_groups: FoodGroup[]; avoid: string[]; allergies: Allergy[]; source_weights: SourceWeights; invite_code: string; invite_expires_at: string; llm_enabled: boolean; frozen_fish: boolean; dinner_time: string }
export type Member = { user_id: string; name: string; joined_at: string; is_me: boolean; is_creator: boolean }
export type PlanStatus = 'draft' | 'locked'
/** `freezer` holds the meat ingredients the household takes from its own freezer for this plan. */
export type Plan = { id: string | null; status: PlanStatus; settings: Settings; slots: Slot[]; freezer?: string[] }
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
  const rows = check(await supabase.from('households').select('id, name, servings, adults, child_ages, avoid_groups, avoid, allergies, source_weights, invite_code, invite_expires_at, llm_enabled, frozen_fish, dinner_time').limit(1))
  return rows[0] ? { ...rows[0], dinner_time: String(rows[0].dinner_time ?? DINNER_DEFAULT).slice(0, 5), avoid_groups: rows[0].avoid_groups ?? [], avoid: rows[0].avoid ?? [], allergies: rows[0].allergies ?? [], source_weights: cleanWeights(rows[0].source_weights) } : null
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

export async function updateHousehold(id: string, patch: Partial<Pick<Household, 'name' | 'adults' | 'child_ages' | 'avoid_groups' | 'avoid' | 'allergies' | 'source_weights' | 'frozen_fish' | 'dinner_time'>>) {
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

export async function deletePlan(id: string) {
  check(await supabase.from('plans').delete().eq('id', id))
}

export async function lastSettings(): Promise<Settings> {
  const rows = check(await supabase.from('plans').select('settings').order('created_at', { ascending: false }).limit(1)) as { settings: Partial<Settings> | null }[]
  return { ...withDefaults(rows[0]?.settings), include: [] }
}

function withDefaults(saved: Partial<Settings> | null | undefined, dinners?: number): Settings {
  const s = { ...defaultSettings, ...(saved ?? {}) }
  return { ...s, days: dinners || defaultSettings.days, avoid: s.avoid ?? [], include: s.include ?? [] }
}

type SlotRow = { plan_id: string; date: string; main_id: string | null; side_id: string | null; locked: boolean }
type PlanRow = { id: string; status: PlanStatus; settings: Partial<Settings> | null; freezer: string[] | null }

async function plansFrom(planRows: PlanRow[], slotRows: SlotRow[]): Promise<Plan[]> {
  const cards = await recipeCards([...new Set(slotRows.flatMap((s) => [s.main_id, s.side_id]).filter((x): x is string => Boolean(x)))])
  return planRows
    .map((p) => {
      const rows = slotRows.filter((s) => s.plan_id === p.id).sort((a, b) => a.date.localeCompare(b.date))
      return {
        id: p.id,
        status: p.status,
        settings: withDefaults(p.settings, rows.length),
        freezer: p.freezer ?? [],
        slots: rows.map((s) => ({
          day: dayNo(s.date),
          date: s.date,
          main: s.main_id ? cards.get(s.main_id) ?? null : null,
          side: s.side_id ? cards.get(s.side_id) ?? null : null,
          locked: s.locked,
        })),
      }
    })
    .filter((p) => p.slots.length > 0)
}

const slotColumns = 'plan_id, date, main_id, side_id, locked'

async function plansById(ids: string[]): Promise<Plan[]> {
  if (!ids.length) return []
  const [plans, slots] = await Promise.all([
    supabase.from('plans').select('id, status, settings, freezer').in('id', ids),
    supabase.from('plan_slots').select(slotColumns).in('plan_id', ids).order('date'),
  ])
  return plansFrom(check(plans) as PlanRow[], check(slots) as SlotRow[])
}

/** Every plan with a dinner on or after `since`, whole. */
export async function loadPlans(since: string): Promise<Plan[]> {
  const rows = check(await supabase.from('plan_slots').select('plan_id').gte('date', since).limit(1000)) as { plan_id: string }[]
  return plansById([...new Set(rows.map((r) => r.plan_id))])
}

export async function planById(id: string): Promise<Plan | null> {
  return (await plansById([id]))[0] ?? null
}

/** The newest plans whose dinners are all before `before`. */
export async function pastPlans(before: string, count: number): Promise<{ plans: Plan[]; more: boolean }> {
  const rows = check(await supabase.from('plan_slots').select('plan_id, date').lt('date', before).order('date', { ascending: false }).limit(500)) as { plan_id: string; date: string }[]
  const open = new Set((check(await supabase.from('plan_slots').select('plan_id').gte('date', before).limit(1000)) as { plan_id: string }[]).map((r) => r.plan_id))
  const ids = [...new Set(rows.map((r) => r.plan_id))].filter((id) => !open.has(id))
  const plans = await plansById(ids.slice(0, count))
  const order = new Map(ids.map((id, i) => [id, i]))
  return { plans: plans.sort((a, b) => order.get(a.id!)! - order.get(b.id!)!), more: ids.length > count }
}

export async function saveFreezer(planId: string, names: string[]) {
  check(await supabase.from('plans').update({ freezer: names }).eq('id', planId))
}

export class DateTaken extends Error {
  constructor(readonly dates: string[]) {
    super('En af dagene er optaget.')
  }
}

export class DateLocked extends Error {
  constructor() {
    super('En af dagene ligger i en klar madplan. Ret i den først.')
  }
}

export class DateSkipped extends Error {
  constructor(readonly date: string) {
    super('En af dagene er fri i en anden madplan.')
  }
}

/** Saves the plan and its dinners in one go and gives back its id, or null when it has no dinners left and is gone. */
export async function savePlan(plan: Plan, replace: string[] = []): Promise<string | null> {
  const { days: _days, ...settings } = plan.settings
  const res = await supabase.rpc('save_plan_dinners', {
    p_plan: plan.id,
    p_status: plan.status,
    p_settings: settings,
    p_slots: plan.slots.map((s) => ({ date: s.date, main_id: s.main?.id ?? null, side_id: s.side?.id ?? null, locked: s.locked })),
    p_replace: replace,
  })
  if (res.error?.code === 'MP409') throw new DateTaken((res.error.details ?? '').split(',').filter(Boolean))
  if (res.error?.code === 'MP423') throw new DateLocked()
  if (res.error?.code === 'MP422') throw new DateSkipped(res.error.details ?? '')
  return check(res) as string | null
}

/** Every dinner of the household up to `through`, whichever plan it is in, and the dates this person dismissed or has seen the rating prompt for. */
export async function ratingDinners(through: string): Promise<{ dinners: Slot[]; dismissed: Set<string>; seen: Set<string> }> {
  const from = addDays(through, -historyDays)
  const [slotRes, skipRes, seenRes] = await Promise.all([
    supabase.from('plan_slots').select('date, main_id, side_id').lte('date', through).gte('date', from).not('main_id', 'is', null).order('date', { ascending: false }).limit(500),
    supabase.from('rating_prompt_skips').select('date').gte('date', from),
    supabase.from('rating_prompt_seen').select('date').gte('date', from),
  ])
  const rows = check(slotRes) as { date: string; main_id: string; side_id: string | null }[]
  const dates = (res: typeof skipRes) => new Set((check(res) as { date: string }[]).map((r) => r.date))
  const dismissed = dates(skipRes)
  const seen = dates(seenRes)
  const open = rows.filter((r) => !dismissed.has(r.date))
  const ids = [...new Set(open.flatMap((r) => [r.main_id, r.side_id]).filter((x): x is string => Boolean(x)))]
  const [cards, deletedRes] = await Promise.all([
    recipeCards(ids),
    ids.length ? supabase.from('recipe_ratings').select('recipe_id').not('deleted_at', 'is', null).in('recipe_id', ids) : null,
  ])
  const deleted = new Set(deletedRes ? (check(deletedRes) as { recipe_id: string }[]).map((r) => r.recipe_id) : [])
  deleted.forEach((id) => {
    const c = cards.get(id)
    if (c) cards.set(id, { ...c, review_deleted: true })
  })
  const dinners = open.map((r) => ({
    day: dayNo(r.date),
    date: r.date,
    main: cards.get(r.main_id) ?? null,
    side: r.side_id ? cards.get(r.side_id) ?? null : null,
    locked: true,
  }))
  return { dinners, dismissed, seen }
}

export async function dismissRatings(dates: string[]) {
  if (!dates.length) return
  check(await supabase.from('rating_prompt_skips').upsert(dates.map((date) => ({ date })), { onConflict: 'user_id,household_id,date', ignoreDuplicates: true }))
}

export async function markRatingsSeen(dates: string[]) {
  if (!dates.length) return
  check(await supabase.from('rating_prompt_seen').upsert(dates.map((date) => ({ date })), { onConflict: 'user_id,household_id,date', ignoreDuplicates: true }))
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
      p_exclude: (q.exclude ?? []).slice(-EXCLUDE_MAX),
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

export const shelfCandidates = () => candidates({ limit: 100 })

export type HouseholdRating = { recipe_id: string; meal_type: string | null; rating: number; updated_at: string }

export async function householdRatings(): Promise<HouseholdRating[]> {
  return check(await supabase.rpc('household_recipe_ratings')) as HouseholdRating[]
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

export const ratedEvent = 'madplan:rated'

async function reviewWrite(fn: string, args: Record<string, unknown>) {
  check(await supabase.rpc(fn, args))
  window.dispatchEvent(new Event(ratedEvent))
}

export const postReview = (recipeId: string, rating: number, comment: string | null) =>
  reviewWrite('post_review', { p_recipe: recipeId, p_rating: rating, p_comment: comment })

export const editReview = (recipeId: string, rating: number, comment: string | null) =>
  reviewWrite('edit_review', { p_recipe: recipeId, p_rating: rating, p_comment: comment })

export const deleteReview = (recipeId: string) => reviewWrite('delete_review', { p_recipe: recipeId })

let admin: Promise<boolean> | null = null
supabase.auth.onAuthStateChange(() => {
  admin = null
})

export function isAdmin(): Promise<boolean> {
  admin ??= Promise.resolve(supabase.rpc('is_admin')).then((res) => Boolean(check(res)), () => {
    admin = null
    return false
  })
  return admin
}

export async function setReviewHidden(recipeId: string, author: string, hidden: boolean) {
  check(await supabase.rpc('set_review_hidden', { p_recipe: recipeId, p_author: author, p_hidden: hidden }))
}

export async function ratingsFor(recipeId: string): Promise<ReviewRow[]> {
  return check(await supabase.rpc('recipe_ratings_for', { p_recipe: recipeId })) as ReviewRow[]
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

export type PlanChange = { kind?: undefined; date?: string; part: 'main' | 'side'; recipe_id: string; from: string | null; from_id?: string | null; to: string; plan_id?: string | null }
export type ChatChange = PlanChange | ListChange | SettingChange | RecipeCard
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; changes: ChatChange[]; created_at: string; context?: StoredContext | null; plan_id?: string | null }
export type Budget = { spent: number; budget: number }
export type ChatResult = { reply: string; changes: ChatChange[]; budget: Budget | null }
export const isPlanChange = (c: ChatChange): c is PlanChange => !c.kind

export class ChatError extends Error {
  constructor(message: string, readonly budget: Budget | null) {
    super(message)
  }
}

export async function chatMessages(): Promise<ChatMessage[]> {
  const rows = check(
    await supabase.from('chat_messages').select('id, role, content, changes, created_at, context, plan_id').order('created_at', { ascending: false }).limit(200),
  ) as ChatMessage[]
  return rows.reverse()
}

export async function llmBudget(): Promise<Budget | null> {
  const rows = check(await supabase.rpc('my_llm_budget')) as { spent_micro_usd: number; budget_micro_usd: number }[]
  return rows[0] ? { spent: Number(rows[0].spent_micro_usd), budget: Number(rows[0].budget_micro_usd) } : null
}

const noAnswer = 'Sous svarede ikke. Prøv igen.'

export async function chat(context: ChatContext, text: string, onStatus: (text: string) => void = () => {}): Promise<ChatResult> {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
  const { data: { session } } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${session?.access_token ?? key}` },
      body: JSON.stringify({ context, text }),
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
  household?: boolean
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
      p_household: q.household ?? false,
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
