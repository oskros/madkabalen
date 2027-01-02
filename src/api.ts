import { supabase } from './supabase'
import { DbError, isTimeout, userMessage } from './errors'
import type { FoodGroup } from './diet'
import type { Allergy } from './allergies'
import type { DayLimit, Pools, Protein, Recipe, PlanSettings, Dinner, Waits } from './types'
import type { Staple, StapleKit, StapleRank, ToppingRank } from '../supabase/functions/_shared/staples'
import type { KcalRow } from '../supabase/functions/_shared/kcal'
import type { AddonFacts, AddonKit } from '../supabase/functions/_shared/addons'
import type { SoakLine } from '../supabase/functions/_shared/soak'
import { DEFAULT_PLAN_SETTINGS } from './types'
import { isSideStub, limitsFor } from './planner'
import { splitEvents } from './chatStream'
import { cleanWeights, type SourceWeights } from './sources'
import { cachedSources, SOURCES_KEY, type RecipeSource } from './sourceCache'
import type { OwnRecipe, OwnTag } from './ownRecipe'
import type { Match, Reading } from './fromPhoto'
import type { ReviewRow } from './reviewRules'
import { sauceKit, type SauceKit } from '../supabase/functions/_shared/sauces'
import { COMPOSE_LIMITS, composeArgs, composeKey, type Composed } from '../supabase/functions/_shared/composer'
import type { Diet } from '../supabase/functions/_shared/diet'
import { addDays, dayNo, today } from './dates'
import { HISTORY_DAYS } from './ratingPrompt'
import { LISTEN_PROTOCOL } from '../supabase/functions/listen/relay'
import { budgetFrom, DINNER_DEFAULT, type Budget, type ChatContext, type RecipeDetailRow, type StoredContext } from '../supabase/functions/chat/context'
import { currentConversation, isPlanChange, isProposal, rowIds, turnOrder, type AnyChange as ChatChange } from '../supabase/functions/chat/logic'
import { favouriteIds, type FavouriteHeart } from '../supabase/functions/_shared/favourites'
import { CANDIDATE_LIMITS, candidateArgs, POOL_LIMITS, seasonMonth, WORD_MAX, type CandidateQuery } from '../supabase/functions/_shared/planning'

export type { Budget }
export { isPlanChange, isProposal }

export type Household = { id: string; name: string; servings: number; adults: number; child_ages: number[]; avoid_groups: FoodGroup[]; avoid: string[]; allergies: Allergy[]; source_weights: SourceWeights; invite_code: string; invite_expires_at: string; llm_enabled: boolean; frozen_fish: boolean; dinner_time: string; max_minutes: DayLimit; store_order: StoreOrder; store_chain: string | null }
export type Member = { user_id: string; name: string; joined_at: string; is_me: boolean; is_creator: boolean }
export type PlanStatus = 'draft' | 'locked'
/** `freezer` holds the ingredient keys of the meat and fish the household takes from its own freezer for this plan. */
/** `savedOnce`: the plan has been saved at least once, so it goes to the trash instead of being discarded. */
export type Plan = { id: string | null; status: PlanStatus; settings: PlanSettings; dinners: Dinner[]; freezer?: string[]; savedOnce?: boolean; createdOn?: string }
export type RecipeDetail = RecipeDetailRow & {
  source_url: string | null
  image_url: string | null
  pre_prep_minutes: number | null
  pre_prep_note: string | null
  post_prep_minutes?: number | null
  post_prep_note?: string | null
  meal_type?: string | null
  /** Written by Madkabalen, not taken from a source. */
  house?: boolean
  /** Why each step in instructions is done, same length, null where a step has none. */
  step_reasons?: (string | null)[] | null
  photo?: HousePhoto | null
  /** The page a house recipe is made from, credited in place of Madkabalen. */
  credit_url?: string | null
}
/** A house recipe's stock photo, served by the app below its base; `licence` is set when its terms require the credit. */
export type HousePhoto = { file: string; photographer: string; site: string; page_url: string; licence: string | null; licence_url: string | null }
export type { Line as GroceryLine } from './grocery'
import type { Line as GroceryLine } from './grocery'
import type { ShopItem } from './addSearch'
import type { ShopFactsRow } from './shopFacts'
import { cleanOrder, type StoreOrder } from './shoppingLists'

async function againOnTimeout<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (e) {
    if (!isTimeout(e)) throw e
    return call()
  }
}

export function check<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw new DbError(res.error.message, res.error.code)
  return res.data as NonNullable<T>
}

export async function myHousehold(): Promise<Household | null> {
  const rows = check(await supabase.from('households').select('id, name, servings, adults, child_ages, avoid_groups, avoid, allergies, source_weights, invite_code, invite_expires_at, llm_enabled, frozen_fish, dinner_time, max_minutes, store_order, store_chain').limit(1))
  return rows[0] ? { ...rows[0], dinner_time: String(rows[0].dinner_time ?? DINNER_DEFAULT).slice(0, 5), avoid_groups: rows[0].avoid_groups ?? [], avoid: rows[0].avoid ?? [], allergies: rows[0].allergies ?? [], source_weights: cleanWeights(rows[0].source_weights), store_order: cleanOrder(rows[0].store_order) } : null
}

export async function householdMembers(): Promise<Member[]> {
  return check(await supabase.rpc('household_people')) as Member[]
}

export async function createHousehold(name: string) {
  check(await supabase.rpc('create_household', { p_name: name }))
}

export async function joinHousehold(code: string) {
  check(await supabase.rpc('join_household', { p_code: code }))
}

/** When the signed-in person finished or skipped setup; null while it is still ahead. */
export async function onboardedAt(): Promise<string | null> {
  const rows = check(await supabase.from('person_prefs').select('onboarded_at').limit(1)) as { onboarded_at: string | null }[]
  return rows[0]?.onboarded_at ?? null
}

export async function markOnboarded() {
  const now = new Date().toISOString()
  check(await supabase.from('person_prefs').upsert({ onboarded_at: now, updated_at: now }, { onConflict: 'user_id' }))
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

export async function updateHousehold(id: string, patch: Partial<Pick<Household, 'name' | 'adults' | 'child_ages' | 'avoid_groups' | 'avoid' | 'allergies' | 'source_weights' | 'frozen_fish' | 'dinner_time' | 'max_minutes' | 'store_order' | 'store_chain'>>) {
  check(await supabase.from('households').update(patch).eq('id', id))
}

/** A supermarket chain and the order a family walks through a typical store of it. */
export type StoreChain = { id: string; name: string; store_order: string[] }

export async function storeChains(): Promise<StoreChain[]> {
  return check(await supabase.from('store_chains').select('id, name, store_order').order('sort')) as StoreChain[]
}

export async function recipeCards(ids: string[]): Promise<Map<string, Recipe>> {
  if (ids.length === 0) return new Map()
  const rows = check(await supabase.rpc('recipe_cards', { p_ids: ids })) as Recipe[]
  return new Map(rows.map((r) => [r.id, r]))
}

export async function sauces(avoid: string[] = []): Promise<SauceKit> {
  return sauceKit(check(await supabase.rpc('sauce_kit', { p_avoid: avoid.length ? avoid : null })))
}

export async function hadBefore(recipeId: string, before: string): Promise<boolean> {
  if (!/^[a-z0-9-]+$/.test(recipeId)) return false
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


export async function lastPlanSettings(): Promise<PlanSettings> {
  const rows = check(await supabase.from('plans').select('settings').order('created_at', { ascending: false }).limit(1)) as { settings: Partial<PlanSettings> | null }[]
  return { ...withDefaults(rows[0]?.settings), include: [], limits: {} }
}

type SavedSettings = Partial<PlanSettings> & { maxMinutes?: number | null }

/** Plans saved before limits were per evening hold one `maxMinutes` for every date. */
function withDefaults(saved: SavedSettings | null | undefined, dates: string[] = []): PlanSettings {
  const { maxMinutes, ...s } = { ...DEFAULT_PLAN_SETTINGS, ...(saved ?? {}) }
  const limits = s.limits ?? (maxMinutes ? Object.fromEntries(dates.map((d) => [d, maxMinutes])) : {})
  return { ...s, limits, days: dates.length || DEFAULT_PLAN_SETTINGS.days, avoid: s.avoid ?? [], include: s.include ?? [] }
}

type DinnerRow = { plan_id: string; date: string; main_id: string | null; side_id: string | null; locked: boolean; staple_id?: string | null; topping_id?: string | null; addon_id?: string | null; addon_added?: boolean; sauce_id?: string | null; sauce_added?: boolean; sauce_bought?: boolean | null }
type PlanRow = { id: string; status: PlanStatus; settings: SavedSettings | null; freezer: string[] | null; saved_once: boolean; created_at: string }

const kits = new Map<string, Promise<StapleKit>>()
supabase.auth.onAuthStateChange(() => kits.clear())

/** Forgets the staples as judged by the household's old rules. */
export const clearStapleKits = () => kits.clear()

/** Every staple and topping with the household's rules and these avoided ingredients applied, the cuisines' rankings, and the side families a dish that wants a side takes. */
export function stapleKit(avoid: string[] = []): Promise<StapleKit> {
  const key = [...avoid].sort().join('|')
  const known = kits.get(key)
  if (known) return known
  const loading = Promise.all([
    supabase.rpc('household_staples', { p_avoid: avoid.length ? avoid : null }),
    supabase.from('staple_cuisines').select('cuisine, staple_id, rank, soup'),
    supabase.from('soup_toppings').select('cuisine, staple_id, rank'),
  ]).then(([staples, ranks, toppings]) => ({
    staples: (check(staples) as Staple[]).map((s) => ({ ...s, per_person: Number(s.per_person) })),
    ranks: check(ranks) as StapleRank[],
    toppings: check(toppings) as ToppingRank[],
  }))
  kits.set(key, loading)
  loading.catch(() => kits.delete(key))
  return loading
}

const addonKits = new Map<string, Promise<AddonKit>>()
supabase.auth.onAuthStateChange(() => addonKits.clear())

/** The protein add-ons with the household's rules and these avoided ingredients applied, and each staple's protein per person. */
export function addonKit(avoid: string[] = []): Promise<AddonKit> {
  const key = [...avoid].sort().join('|')
  const known = addonKits.get(key)
  if (known) return known
  const loading = Promise.resolve(supabase.rpc('addon_kit', { p_avoid: avoid.length ? avoid : null })).then((res) => {
    const kit = (check(res) as AddonKit | null) ?? { addons: [], staples: {} }
    return { addons: kit.addons.map((a) => ({ ...a, per_person: Number(a.per_person), protein: Number(a.protein), kcal: a.kcal == null ? null : Number(a.kcal) })), staples: kit.staples }
  })
  addonKits.set(key, loading)
  loading.catch(() => addonKits.delete(key))
  return loading
}

const addonFactsCache = new Map<string, Promise<AddonFacts | null>>()
supabase.auth.onAuthStateChange(() => addonFactsCache.clear())

/** Protein per portion, the guards' facts and the ranked tips of these recipes; a recipe with no measured lines is absent. */
export async function addonFacts(ids: string[]): Promise<AddonFacts[]> {
  const missing = ids.filter((id) => !addonFactsCache.has(id))
  if (missing.length) {
    const loading = Promise.resolve(supabase.rpc('recipe_addon_facts', { p_ids: missing })).then((res) => {
      const num = (x: unknown) => Number(x ?? 0)
      const rows = (check(res) as AddonFacts[]).map((r) => ({ ...r, protein: r.protein == null ? null : Number(r.protein), egg_g: num(r.egg_g), cheese_g: num(r.cheese_g), plant_g: num(r.plant_g), pork_g: num(r.pork_g), fish_g: num(r.fish_g) }))
      return new Map(rows.map((r) => [r.recipe_id, r]))
    })
    for (const id of missing) {
      const one = loading.then((m) => m.get(id) ?? null)
      addonFactsCache.set(id, one)
      one.catch(() => addonFactsCache.delete(id))
    }
  }
  const rows = await Promise.all(ids.map((id) => addonFactsCache.get(id)!))
  return rows.filter((r): r is AddonFacts => r !== null)
}

async function plansFrom(planRows: PlanRow[], dinnerRows: DinnerRow[]): Promise<Plan[]> {
  const [cards, kit] = await Promise.all([
    recipeCards([...new Set([...rowIds(dinnerRows), ...dinnerRows.flatMap((s) => (s.sauce_added && s.sauce_id ? [s.sauce_id] : []))])]),
    dinnerRows.some((s) => s.staple_id || s.topping_id) ? stapleKit() : null,
  ])
  const staple = (id: string | null | undefined) => (id && kit?.staples.find((s) => s.id === id)) || null
  return planRows
    .map((p) => {
      const rows = dinnerRows.filter((s) => s.plan_id === p.id).sort((a, b) => a.date.localeCompare(b.date))
      return {
        id: p.id,
        status: p.status,
        settings: withDefaults(p.settings, rows.map((s) => s.date)),
        freezer: p.freezer ?? [],
        savedOnce: p.saved_once,
        createdOn: today(new Date(p.created_at)),
        dinners: rows.map((s) => ({
          day: dayNo(s.date),
          date: s.date,
          main: s.main_id ? cards.get(s.main_id) ?? null : null,
          side: s.side_id ? cards.get(s.side_id) ?? null : null,
          staple: staple(s.staple_id),
          topping: staple(s.topping_id),
          addonId: s.addon_id ?? null,
          addonAdded: Boolean(s.addon_added),
          sauceId: s.sauce_id ?? null,
          sauceAdded: Boolean(s.sauce_added && s.sauce_id && cards.has(s.sauce_id)),
          sauce: s.sauce_added && s.sauce_id ? cards.get(s.sauce_id) ?? null : null,
          sauceBought: Boolean(s.sauce_bought),
          kept: s.locked && p.status !== 'draft',
        })),
      }
    })
    .filter((p) => p.dinners.length > 0)
}

const DINNER_COLUMNS = 'plan_id, date, main_id, side_id, locked, staple_id, topping_id, addon_id, addon_added, sauce_id, sauce_added, sauce_bought'

async function plansById(ids: string[]): Promise<Plan[]> {
  if (!ids.length) return []
  const [plans, dinners] = await Promise.all([
    supabase.from('plans').select('id, status, settings, freezer, saved_once, created_at').in('id', ids),
    supabase.from('plan_slots').select(DINNER_COLUMNS).in('plan_id', ids).order('date'),
  ])
  return plansFrom(check(plans) as PlanRow[], check(dinners) as DinnerRow[])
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

export async function saveFreezer(planId: string, keys: string[]) {
  check(await supabase.from('plans').update({ freezer: keys }).eq('id', planId))
}

const PLAN_ERRORS: Record<string, string> = {
  MP409: 'En af dagene er optaget.',
  MP423: 'En af dagene er i en gemt madplan. Redigér den først.',
  MP422: 'En af dagene er fri i en anden madplan.',
}

export async function trashPlan(id: string) {
  check(await supabase.rpc('trash_plan', { p_plan: id }))
}

export async function discardDraft(id: string) {
  check(await supabase.rpc('discard_draft', { p_plan: id }))
}

export async function restorePlan(id: string) {
  const res = await supabase.rpc('restore_plan', { p_plan: id })
  const known = res.error && PLAN_ERRORS[res.error.code]
  if (known) throw new Error(known)
  check(res)
}

export type TrashedPlan = { id: string; deleted_at: string; status: PlanStatus; first: string | null; last: string | null; dinners: number }

export async function trashedPlans(): Promise<TrashedPlan[]> {
  return check(await supabase.rpc('trashed_plans')) as TrashedPlan[]
}

/** Saves the plan and its dinners in one go and gives back its id, or null when it has no dinners left and is gone. */
export async function savePlan(plan: Plan, replace: string[] = []): Promise<string | null> {
  const { days: _days, ...rest } = plan.settings
  const settings = { ...rest, limits: limitsFor(plan.dinners, rest.limits ?? {}) }
  const res = await supabase.rpc('save_plan_dinners', {
    p_plan: plan.id,
    p_status: plan.status,
    p_settings: settings,
    p_slots: plan.dinners.map((s) => ({ date: s.date, main_id: s.main?.id ?? null, side_id: s.side?.id ?? null, staple_id: s.main ? s.staple?.id ?? null : null, topping_id: s.main ? s.topping?.id ?? null : null, addon_id: s.main ? s.addonId ?? null : null, addon_added: Boolean(s.main && s.addonId && s.addonAdded), sauce_id: s.main ? s.sauceId ?? null : null, sauce_added: Boolean(s.main && s.sauceId && s.sauceAdded), sauce_bought: Boolean(s.main && s.sauceId && s.sauceAdded && s.sauceBought), locked: s.kept })),
    p_replace: replace,
  })
  const known = res.error && PLAN_ERRORS[res.error.code]
  if (known) throw new Error(known)
  return check(res) as string | null
}

/** Every dinner of the household up to `through`, whichever plan it is in, and the dates this person dismissed or has seen the rating prompt for. */
export async function ratingDinners(through: string): Promise<{ dinners: Dinner[]; dismissed: Set<string>; seen: Set<string> }> {
  const from = addDays(through, -HISTORY_DAYS)
  const [dinnerRes, skipRes, seenRes] = await Promise.all([
    supabase.from('plan_slots').select('date, main_id, side_id').lte('date', through).gte('date', from).not('main_id', 'is', null).order('date', { ascending: false }).limit(500),
    supabase.from('rating_prompt_skips').select('date').gte('date', from),
    supabase.from('rating_prompt_seen').select('date').gte('date', from),
  ])
  const rows = check(dinnerRes) as { date: string; main_id: string; side_id: string | null }[]
  const dates = (res: typeof skipRes) => new Set((check(res) as { date: string }[]).map((r) => r.date))
  const dismissed = dates(skipRes)
  const seen = dates(seenRes)
  const open = rows.filter((r) => !dismissed.has(r.date))
  const ids = [...new Set(rowIds(open))]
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
    kept: true,
  }))
  return { dinners, dismissed, seen }
}

/** When this person last rated each of these dishes, as a Copenhagen date. */
export async function ratedOn(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const rows = check(await supabase.from('recipe_ratings').select('recipe_id, updated_at').in('recipe_id', ids)) as { recipe_id: string; updated_at: string }[]
  return new Map(rows.map((r) => [r.recipe_id, today(new Date(r.updated_at))]))
}

export async function dismissRatings(dates: string[]) {
  if (!dates.length) return
  check(await supabase.from('rating_prompt_skips').upsert(dates.map((date) => ({ date })), { onConflict: 'user_id,household_id,date', ignoreDuplicates: true }))
}

export async function markRatingsSeen(dates: string[]) {
  if (!dates.length) return
  check(await supabase.from('rating_prompt_seen').upsert(dates.map((date) => ({ date })), { onConflict: 'user_id,household_id,date', ignoreDuplicates: true }))
}

async function candidates(q: CandidateQuery): Promise<Recipe[]> {
  return againOnTimeout(async () => check(await supabase.rpc('plan_candidates', candidateArgs(q))) as Recipe[])
}

const CARDS_MAX = 1000
const NOTHING_COMPOSED = (main_id: string): Composed => ({
  main_id,
  needs: { starch_gap: false, staple: null, starch_open: false, veg_gap: false, fresh_gap: false, protein_need: 'ok', protein_g: null, dinner_protein: 0, needs_side: false, wants_side: false },
  sides: [],
})

/**
 * The composer's ranking for each main on its evening's diet that the pools do not hold yet, and the cards of the sides
 * it ranks, kept on the pools. `fresh` asks again with a new seed and its own number of sides, as Byt on a side does.
 * `cardsLater` leaves the ranked sides' cards until the plan has picked its sides (`withCards`).
 */
export async function compose(pools: Pools, settings: Pick<PlanSettings, 'avoid' | 'include'>, mains: { main: { id: string }; diet?: Diet }[], fresh?: { seed: string; limit: number }, cardsLater = false): Promise<void> {
  const composed = (pools.composed ??= new Map())
  const cards = (pools.sideCards ??= new Map())
  const uncarded = (pools.uncarded ??= new Set())
  const want = new Map<string, { id: string; diet?: Diet }>()
  for (const { main, diet } of mains) if (fresh || !composed.has(composeKey(main.id, diet))) want.set(composeKey(main.id, diet), { id: main.id, diet })
  const byDiet = new Map<string, { id: string; diet?: Diet }[]>()
  for (const m of want.values()) byDiet.set(m.diet ?? '', [...(byDiet.get(m.diet ?? '') ?? []), m])
  const calls = [...byDiet.values()].flatMap((group) => Array.from({ length: Math.ceil(group.length / COMPOSE_LIMITS.mains) }, (_, i) => group.slice(i * COMPOSE_LIMITS.mains, (i + 1) * COMPOSE_LIMITS.mains)))
  const month = pools.month ?? seasonMonth([today()])
  await Promise.all(calls.map(async (group) => {
    const rows = check(await againOnTimeout(async () => supabase.rpc('compose_plates', composeArgs({ mains: group, month, avoid: settings.avoid, include: settings.include, seed: fresh?.seed ?? pools.seed ?? '', limit: fresh?.limit })))) as Composed[]
    const got = new Map(rows.map((r) => [r.main_id, r]))
    for (const m of group) composed.set(composeKey(m.id, m.diet), got.get(m.id) ?? NOTHING_COMPOSED(m.id))
  }))
  const ranked = (keys: Iterable<string>) => [...keys].flatMap((k) => composed.get(k)?.sides.map((x: { id: string }) => x.id) ?? [])
  const fetched = ranked(want.keys()).filter((id) => !cards.has(id))
  if (cardsLater) {
    for (const id of fetched) uncarded.add(id)
    return
  }
  const missing = [...new Set([...fetched, ...ranked(mains.map(({ main, diet }) => composeKey(main.id, diet))).filter((id) => uncarded.has(id))])]
  for (let i = 0; i < missing.length; i += CARDS_MAX) for (const [id, card] of await recipeCards(missing.slice(i, i + CARDS_MAX))) {
    cards.set(id, card)
    uncarded.delete(id)
  }
}

/** The dinners with cards for every side still waiting for one, or for all their dishes, as a reload shows them. */
export async function withCards(dinners: Dinner[], all = false): Promise<Dinner[]> {
  const wanted = (r: Recipe | null | undefined): r is Recipe => Boolean(r && (all || isSideStub(r)))
  const ids = [...new Set(dinners.flatMap((s) => [s.main, s.side].filter(wanted).map((r) => r.id)))]
  if (!ids.length) return dinners
  const got = await recipeCards(ids)
  const lost = ids.filter((id) => !got.has(id))
  if (lost.length) throw new Error(`No card for ${lost.join(', ')}`)
  const card = (r: Recipe | null) => (wanted(r) ? got.get(r.id)! : r)
  return dinners.map((s) => ({ ...s, main: card(s.main), side: card(s.side) }))
}

let spacedTypes: Promise<ReadonlySet<string>> | null = null
supabase.auth.onAuthStateChange(() => (spacedTypes = null))

/** The dish types two mains on evenings running never share. */
export function spacedDishTypes(): Promise<ReadonlySet<string>> {
  spacedTypes ??= Promise.resolve(supabase.from('spaced_dish_types').select('dish_type'))
    .then((res) => new Set((check(res) as { dish_type: string }[]).map((r) => r.dish_type)))
  spacedTypes.catch(() => (spacedTypes = null))
  return spacedTypes
}

/** Every main any evening may take, the staples, and the seed the composer ranks sides with. */
export async function loadPools(settings: PlanSettings, exclude: string[], month: number, dates: string[] = []): Promise<Pools> {
  const { avoid, include, days, vegDays, veganDays, pescDays, favDays = 0 } = settings
  const set = Object.values(settings.limits ?? {})
  const maxMinutes = set.length > 0 && set.length >= days ? Math.max(...set) : null
  const allDiet = {
    vegan: veganDays >= days,
    vegetarian: vegDays + veganDays >= days,
    pescetarian: pescDays >= days,
  }
  const sorted = [...dates].sort()
  const base = { avoid, exclude, month, ...(sorted.length ? { from: sorted[0], to: sorted[sorted.length - 1] } : {}) }
  const none = Promise.resolve([] as Recipe[])
  const [mains, veg, vegan, pesc, staples, spaced, favourites, ...required] = await Promise.all([
    candidates({ ...base, maxMinutes, include }),
    vegDays > 0 ? candidates({ ...base, maxMinutes, include, vegetarian: true, limit: POOL_LIMITS.veg }) : none,
    veganDays > 0 ? candidates({ ...base, maxMinutes, include, vegan: true, limit: POOL_LIMITS.vegan }) : none,
    pescDays > 0 ? candidates({ ...base, maxMinutes, include, pescetarian: true, limit: POOL_LIMITS.pesc }) : none,
    stapleKit(avoid),
    spacedDishTypes().catch(() => new Set<string>()),
    (favDays > 0 ? favouriteMains() : Promise.resolve([])).then(async (ids) => ({ ids, recipes: ids.length ? await candidates({ ...base, exclude: [], maxMinutes, ids, limit: CANDIDATE_LIMITS.rows }) : [] })),
    ...include.map((name) => candidates({ ...base, maxMinutes, ...allDiet, require: name, limit: POOL_LIMITS.includeMains })),
  ])
  const byIngredient = Object.fromEntries(include.map((name, i) => [name, { mains: required[i] }]))
  return { mains, veg, vegan, pesc, staples, include: byIngredient, favourites: favourites.recipes, favouriteIds: favourites.ids, spaced, seed: crypto.randomUUID(), month, composed: new Map(), sideCards: new Map() }
}

export const shelfCandidates = (maxMinutes?: number) => candidates({ limit: 100, maxMinutes, month: seasonMonth([today()]) })

export type HouseholdRating = { recipe_id: string; meal_type: string | null; rating: number; updated_at: string }

export async function householdRatings(): Promise<HouseholdRating[]> {
  return check(await supabase.rpc('household_recipe_ratings')) as HouseholdRating[]
}

/** The recipe as shown, with our corrections applied; `corrections` keeps what the source says. */
export async function recipeDetail(id: string): Promise<RecipeDetail> {
  const detail = check(await supabase.rpc('recipe_detail', { p_id: id })) as RecipeDetail | null
  if (!detail) throw new Error('Opskriften findes ikke.')
  images.set(id, detail.image_url)
  return detail
}

/** A substitute the household may use instead of an ingredient; the household's allergies and diet are already applied. */
/**
 * `ratio`: how much of the substitute replaces one of the ingredient in `from_units`, given in `to_unit` when set; null swaps 1:1.
 * `unit_g`: the ingredient's weight per unit, so a pack or a piece converts through its grams. `category`: the substitute's shop
 * section; `ingredient_category`: the ingredient's.
 */
export type Substitute = {
  ingredient: string; substitute: string; name: string; list_name: string; note: string | null
  ratio: number | null; from_units: string[] | null; to_unit: string | null
  unit_g?: Record<string, number> | null; category?: string | null; ingredient_category?: string | null
}
export type LineSubstitute = { idx: number; ingredient: string; substitute: string; name: string; note: string | null }

export async function recipeSubstitutes(id: string): Promise<LineSubstitute[]> {
  return check(await supabase.rpc('recipe_substitutes', { p_recipe: id })) as LineSubstitute[]
}

export async function substituteOptions(): Promise<Substitute[]> {
  return check(await supabase.rpc('substitute_options')) as Substitute[]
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

const PRE_PREP_CHUNK = 80

/** The waits of the recipes that have any, before and after their cooking. */
export async function prePrep(ids: string[]): Promise<Record<string, Waits>> {
  const chunks = Array.from({ length: Math.ceil(ids.length / PRE_PREP_CHUNK) }, (_, i) => ids.slice(i * PRE_PREP_CHUNK, (i + 1) * PRE_PREP_CHUNK))
  const results = await Promise.all(chunks.map(async (chunk) =>
    check(await supabase.from('recipes').select('id, pre_prep_minutes, post_prep_minutes').in('id', chunk).or('pre_prep_minutes.gt.0,post_prep_minutes.gt.0')) as
      { id: string; pre_prep_minutes: number | null; post_prep_minutes: number | null }[]))
  return Object.fromEntries(results.flat().map((r) => [r.id, { pre: r.pre_prep_minutes ?? 0, post: r.post_prep_minutes ?? 0 }]))
}

export async function groceryLines(planId: string): Promise<GroceryLine[]> {
  const lines = check(await supabase.rpc('grocery_items', { p_plan_id: planId })) as GroceryLine[]
  if (lines.some((l) => l.shop === undefined)) throw new Error('grocery_items has no shopping facts')
  return withFishFlags(lines)
}

/** One recipe's lines as a plan's dinner buys them. */
export async function recipeGroceryLines(id: string): Promise<GroceryLine[]> {
  return withFishFlags(await recipeShopLines(id))
}

async function withFishFlags(lines: GroceryLine[]): Promise<GroceryLine[]> {
  const ids = [...new Set(lines.map((l) => l.recipe_id))]
  if (!ids.length) return lines
  const [thawRows, fishRows] = await Promise.all([supabase.rpc('recipe_thaw_lines', { p_ids: ids }), supabase.rpc('recipe_fish_flags', { p_ids: ids })])
  const thaw = check(thawRows) as { recipe_id: string; original: string }[]
  const fish = check(fishRows) as { recipe_id: string; original: string | null; kind: 'chilled' | 'raw' }[]
  const key = (recipeId: string, text: string) => `${recipeId}\n${text}`
  const thawed = new Set(thaw.map((t) => key(t.recipe_id, t.original)))
  const chilled = new Set(fish.filter((f) => f.kind === 'chilled' && f.original !== null).map((f) => key(f.recipe_id, f.original!)))
  const raw = new Set(fish.filter((f) => f.kind === 'raw').map((f) => f.recipe_id))
  if (!thawed.size && !chilled.size && !raw.size) return lines
  return lines.map((l) => {
    const k = key(l.recipe_id, l.raw)
    const flags = { ...(thawed.has(k) && { thaw: true }), ...(chilled.has(k) && { chilled: true }), ...(raw.has(l.recipe_id) && { raw_dish: true }) }
    return Object.keys(flags).length ? { ...l, ...flags } : l
  })
}

/** A recipe's lines as the shopping list reads them, with their shopping facts. */
export async function recipeShopLines(id: string): Promise<GroceryLine[]> {
  return check(await supabase.rpc('recipe_shop_lines', { p_id: id })) as GroceryLine[]
}

/** The recipe's lines of legumes that must soak. */
export async function recipeSoakLines(id: string): Promise<SoakLine[]> {
  return check(await supabase.rpc('recipe_soak_lines', { p_ids: [id] })) as SoakLine[]
}

export async function leadWords(): Promise<string[]> {
  return (check(await supabase.from('line_lead_words').select('word')) as { word: string }[]).map((r) => r.word)
}

/** The modifier words that may stand between an amount and its unit; not the phrases that say how the amount counts (per person, in total). */
export async function modifierWords(): Promise<string[]> {
  const rows = check(await supabase.from('line_modifier_words').select('word').in('kind', ['size', 'state', 'colour', 'prep'])) as { word: string }[]
  return rows.map((r) => r.word)
}

export async function shopFacts(): Promise<ShopFactsRow[]> {
  return check(await supabase.from('shop_facts').select('*')) as ShopFactsRow[]
}

export const REVIEW_CHANGED_EVENT = 'madplan:rated'

async function reviewWrite(fn: string, args: Record<string, unknown>) {
  check(await supabase.rpc(fn, args))
  window.dispatchEvent(new Event(REVIEW_CHANGED_EVENT))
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

export async function isAdminOrThrow(): Promise<boolean> {
  return Boolean(check(await supabase.rpc('is_admin')))
}

export function isAdmin(): Promise<boolean> {
  admin ??= Promise.resolve(supabase.rpc('is_admin')).then((res) => Boolean(check(res)), () => {
    admin = null
    return false
  })
  return admin
}

export type AllowedEmail = { email: string; added_at: string; has_account: boolean }
export type UserStats = {
  email: string; family_id: string | null; family: string | null; joined_at: string; last_sign_in_at: string | null; last_active_at: string | null; onboarded: boolean
  ratings: number; comments: number; chat_messages: number; sous_requests: number; lists: number; items_added: number; items_checked: number; push_devices: number
  plans: number; dinners: number
}
export type FamilyStats = {
  id: string; name: string; created_at: string; members: number; onboarded: number; plans: number; saved_plans: number; trashed_plans: number; dinners: number; hidden_recipes: number
}

const ALLOWLIST_ERRORS: Record<string, string> = {
  MP409: 'Står allerede på listen.',
  MP422: 'Ugyldig e-mail.',
  MP413: 'Listen er fuld.',
  MP404: 'Står ikke på listen.',
}

async function allowlistWrite(fn: string, email: string) {
  const res = await supabase.rpc(fn, { p_email: email })
  const known = res.error && ALLOWLIST_ERRORS[res.error.code]
  if (known) throw new Error(known)
  check(res)
}

export async function allowlist(): Promise<AllowedEmail[]> {
  return check(await supabase.rpc('admin_allowlist')) as AllowedEmail[]
}

export const allowEmail = (email: string) => allowlistWrite('admin_allowlist_add', email)

export const disallowEmail = (email: string) => allowlistWrite('admin_allowlist_remove', email)

export async function userStats(): Promise<UserStats[]> {
  return check(await supabase.rpc('admin_user_stats')) as UserStats[]
}

export async function familyStats(): Promise<FamilyStats[]> {
  return check(await supabase.rpc('admin_family_stats')) as FamilyStats[]
}

export type FamilySous = { id: string; name: string; llm_enabled: boolean; month_usd: number }

export async function adminFamilySous(): Promise<FamilySous[]> {
  return (check(await supabase.rpc('admin_family_sous')) as FamilySous[]).map((r) => ({ ...r, month_usd: Number(r.month_usd) }))
}

export async function setFamilySous(household: string, on: boolean) {
  check(await supabase.rpc('admin_set_llm_enabled', { p_household: household, p_on: on }))
}

export async function setReviewHidden(recipeId: string, author: string, hidden: boolean) {
  check(await supabase.rpc('set_review_hidden', { p_recipe: recipeId, p_author: author, p_hidden: hidden }))
}

export async function recipeReviews(recipeId: string): Promise<ReviewRow[]> {
  return check(await supabase.rpc('recipe_ratings_for', { p_recipe: recipeId })) as ReviewRow[]
}

export async function isHiddenForHousehold(recipeId: string): Promise<boolean> {
  const rows = check(await supabase.from('household_hidden_recipes').select('recipe_id').eq('recipe_id', recipeId).limit(1))
  return rows.length > 0
}

export async function hiddenRecipes(): Promise<{ id: string; name: string }[]> {
  const rows = check(await supabase.from('household_hidden_recipes').select('recipe_id, recipes(name)').order('created_at', { ascending: false })) as unknown as { recipe_id: string; recipes: { name: string } | null }[]
  return rows.map((r) => ({ id: r.recipe_id, name: r.recipes?.name ?? r.recipe_id }))
}

export async function isFavourite(recipeId: string): Promise<boolean> {
  const rows = check(await supabase.from('household_favourites').select('recipe_id').eq('recipe_id', recipeId).limit(1))
  return rows.length > 0
}

export async function setFavourite(recipeId: string, on: boolean) {
  if (on) check(await supabase.from('household_favourites').upsert({ recipe_id: recipeId }, { onConflict: 'household_id,recipe_id', ignoreDuplicates: true }))
  else check(await supabase.from('household_favourites').delete().eq('recipe_id', recipeId))
}

async function hearts(): Promise<FavouriteHeart[]> {
  const rows = check(await supabase.from('household_favourites').select('recipe_id, created_at, recipes(meal_type)')) as unknown as { recipe_id: string; created_at: string; recipes: { meal_type: string | null } | null }[]
  return rows.map((r) => ({ recipe_id: r.recipe_id, created_at: r.created_at, meal_type: r.recipes?.meal_type ?? null }))
}

/** The dinners the household hearted, the newest first. */
export async function favouriteMains(): Promise<string[]> {
  return favouriteIds(await hearts())
}

/** Every recipe the household hearted, of any meal type, the newest first. */
export async function favouriteAll(): Promise<string[]> {
  return favouriteIds(await hearts(), null)
}

export async function setHiddenForHousehold(recipeId: string, hidden: boolean) {
  if (hidden) check(await supabase.from('household_hidden_recipes').upsert({ recipe_id: recipeId }, { onConflict: 'household_id,recipe_id', ignoreDuplicates: true }))
  else check(await supabase.from('household_hidden_recipes').delete().eq('recipe_id', recipeId))
}

export type { StoredChange as PlanChange, AnyChange as ChatChange } from '../supabase/functions/chat/logic'
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; changes: ChatChange[]; created_at: string; context?: StoredContext | null; plan_id?: string | null }
export type ChatResult = { reply: string; changes: ChatChange[]; budget: Budget | null }

export class ChatError extends Error {
  constructor(message: string, readonly budget: Budget | null) {
    super(message)
  }
}

export async function chatMessages(): Promise<ChatMessage[]> {
  const [messages, prefs] = await Promise.all([
    supabase.from('chat_messages').select('id, role, content, changes, created_at, context, plan_id').order('created_at', { ascending: false }).limit(200),
    supabase.from('person_prefs').select('chat_fresh_from').limit(1),
  ])
  const rows = check(messages) as ChatMessage[]
  const freshFrom = (check(prefs) as { chat_fresh_from: string | null }[])[0]?.chat_fresh_from ?? null
  return currentConversation(turnOrder(rows), freshFrom)
}

export async function startFreshChat() {
  check(await supabase.rpc('start_fresh_chat'))
}

export async function llmBudget(): Promise<Budget | null> {
  const rows = check(await supabase.rpc('my_llm_budget')) as { spent_micro_usd: number; budget_micro_usd: number }[]
  return budgetFrom(rows[0])
}

const NO_ANSWER = 'Sous svarede ikke. Prøv igen.'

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
    throw new ChatError(NO_ANSWER, null)
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new ChatError(body?.error ?? NO_ANSWER, body?.budget ?? null)
  }
  if (!res.body) throw new ChatError(NO_ANSWER, null)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }))
    const { events, rest } = splitEvents(done ? `${buffer}\n` : buffer + (value ?? ''))
    buffer = rest
    for (const e of events) {
      if (e.type === 'status') onStatus(e.text)
      if (e.type === 'error') throw new ChatError(e.error || NO_ANSWER, (e.budget as Budget | null) ?? null)
      if (e.type === 'done') {
        reader.cancel().catch(() => {})
        return { reply: e.reply, changes: e.changes as ChatChange[], budget: (e.budget as Budget | null) ?? null }
      }
    }
    if (done) throw new ChatError(NO_ANSWER, null)
  }
}

const NO_TRANSCRIPT = 'Talen blev ikke til tekst. Prøv igen.'
const voiceUrl = () => `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/chat/transcribe`

async function functionHeaders() {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
  const { data: { session } } = await supabase.auth.getSession()
  return { apikey: key, Authorization: `Bearer ${session?.access_token ?? key}` }
}

export type VoiceSupport = { voice: boolean; live: boolean }
const NO_VOICE: VoiceSupport = { voice: false, live: false }
let voiceCheck: Promise<VoiceSupport> | null = null
export function voiceAvailable(): Promise<VoiceSupport> {
  voiceCheck ??= functionHeaders()
    .then((headers) => fetch(voiceUrl(), { headers }))
    .then(async (res) => {
      if (!res.ok) return NO_VOICE
      const body = await res.json().catch(() => null) as { live?: unknown } | null
      return { voice: true, live: body?.live === true }
    })
    .catch(() => {
      voiceCheck = null
      return NO_VOICE
    })
  return voiceCheck
}

const listenUrl = () =>
  `${(import.meta.env.VITE_SUPABASE_URL as string).replace(/^http/, 'ws')}/functions/v1/listen?apikey=${encodeURIComponent(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string)}`

export async function openListen(): Promise<WebSocket> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new ChatError('Log ind igen.', null)
  const socket = new WebSocket(listenUrl(), [LISTEN_PROTOCOL, `jwt-${session.access_token}`])
  socket.binaryType = 'arraybuffer'
  return socket
}

export async function transcribe(audio: Blob, seconds: number): Promise<{ text: string; budget: Budget | null }> {
  let res: Response
  try {
    res = await fetch(`${voiceUrl()}?seconds=${seconds.toFixed(1)}`, {
      method: 'POST',
      headers: { ...await functionHeaders(), 'Content-Type': audio.type },
      body: audio,
    })
  } catch {
    throw new ChatError(NO_TRANSCRIPT, null)
  }
  const body = await res.json().catch(() => null)
  if (!res.ok || typeof body?.text !== 'string') throw new ChatError(body?.error ?? NO_TRANSCRIPT, body?.budget ?? null)
  return { text: body.text, budget: body.budget ?? null }
}

export type BrowseQuery = {
  query?: string
  ingredients?: string[]
  source?: string
  mealType?: string
  maxMinutes?: number | null
  vegetarian?: boolean
  vegan?: boolean
  pescetarian?: boolean
  protein?: Protein
  /** 'maybe' keeps recipes labelled kid-friendly or maybe kid-friendly. */
  kid?: 'yes' | 'maybe'
  dish?: string
  sort?: 'suggested' | 'name' | 'time' | 'rating'
  household?: boolean
  season?: boolean
  /** Only the dishes the household hearted. */
  favourites?: boolean
}

export async function browse(q: BrowseQuery, offset = 0, limit = 48): Promise<{ recipes: Recipe[]; total: number }> {
  return againOnTimeout(() => browseOnce(q, offset, limit))
}

async function browseOnce(q: BrowseQuery, offset: number, limit: number): Promise<{ recipes: Recipe[]; total: number }> {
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
      ...(q.season ? { p_season: true } : {}),
      ...(q.pescetarian ? { p_pescetarian: true } : {}),
      ...(q.protein ? { p_protein: q.protein } : {}),
      ...(q.kid ? { p_kid: q.kid } : {}),
      ...(q.favourites ? { p_favourites: true } : {}),
    }),
  ) as (Recipe & { total: number })[]
  return { recipes: rows, total: rows[0]?.total ?? 0 }
}

export function recipeSources(): Promise<RecipeSource[]> {
  return cachedSources(() => againOnTimeout(async () => check(await supabase.rpc('recipe_sources')) as RecipeSource[]))
}

export type SeasonItem = { name: string; fresh?: boolean; category?: string | null; members?: string[]; imported?: boolean }

type SeasonRow = { month: number } & SeasonItem
const seasonOf = (rows: SeasonRow[]) => ({
  month: rows[0]?.month ?? 0,
  items: rows.map(({ name, fresh, category, members, imported }) => ({ name, fresh, category, members, imported })),
})

export async function inSeasonNow(): Promise<{ month: number; items: SeasonItem[] }> {
  return seasonOf(check(await supabase.rpc('in_season_now')) as SeasonRow[])
}

export async function inSeason(month: number): Promise<SeasonItem[]> {
  return seasonOf(check(await supabase.rpc('in_season', { p_month: month })) as SeasonRow[]).items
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

export async function shopCatalog(): Promise<ShopItem[]> {
  return check(await supabase.rpc('shop_catalog')) as ShopItem[]
}

export async function ingredientCatalogVersion(): Promise<string> {
  return check(await supabase.rpc('ingredient_catalog_version')) as string
}

/** Ingredients whose name is shown with capitals beyond the first letter ("Karl Johan"). */
export async function ingredientDisplayNames(): Promise<{ name: string; display_name: string }[]> {
  return check(await supabase.from('ingredients').select('name, display_name').not('display_name', 'is', null)) as { name: string; display_name: string }[]
}

export async function ingredientNames(prefix: string, limit = 12): Promise<string[]> {
  const rows = check(await supabase.rpc('ingredient_search', { p_prefix: prefix.trim().slice(0, WORD_MAX), p_limit: limit })) as { name: string }[]
  return rows.map((r) => r.name)
}

export async function avoidHits(ids: string[], avoid: string[]): Promise<Set<string>> {
  const rows = check(await supabase.rpc('avoid_hits', { p_ids: ids, p_avoid: avoid })) as string[]
  return new Set(rows)
}

export type { OwnRecipe } from './ownRecipe'

export const OWN_CHANGED_EVENT = 'madplan:own-recipes'

function ownChanged() {
  window.dispatchEvent(new Event(OWN_CHANGED_EVENT))
  try {
    localStorage.removeItem(SOURCES_KEY)
  } catch {
    return
  }
}

export async function ownRecipes(): Promise<OwnRecipe[]> {
  return check(await supabase.rpc('own_recipes')) as OwnRecipe[]
}

export async function saveRecipe(payload: Record<string, unknown>): Promise<{ id: string; own_status: OwnRecipe['own_status']; updated_at: string }> {
  const saved = check(await supabase.rpc('save_recipe', { p: payload })) as { id: string; own_status: OwnRecipe['own_status']; updated_at: string }
  ownChanged()
  return saved
}

export async function deleteRecipe(id: string) {
  check(await supabase.rpc('delete_recipe', { p_id: id }))
  ownChanged()
}

export async function sendForReview(id: string) {
  check(await supabase.rpc('send_for_review', { p_id: id }))
  ownChanged()
}

export async function requestRecipeChange(id: string, kind: 'edit' | 'delete') {
  check(await supabase.rpc('request_recipe_change', { p_recipe: id, p_kind: kind }))
  ownChanged()
}

export async function setRecipeTag(id: string, tag: OwnTag, value: boolean) {
  check(await supabase.rpc('set_recipe_tag', { p_recipe: id, p_tag: tag, p_value: value }))
  ownChanged()
}

export const PHOTO_BUCKET = 'recipe-photos'
export const PHOTO_CHANGED_EVENT = 'madplan:own-photo'
const PHOTO_URL_SECONDS = 3600
const PHOTO_URL_MARGIN_MS = 5 * 60_000

/** Where an own recipe's photo lives; `updated_at` is null while it has none. A draft copy answers with its original's. */
export type OwnPhoto = { recipe_id: string; path: string; updated_at: string | null }

const photoUrls = new Map<string, { at: string; url: string; until: number }>()
supabase.auth.onAuthStateChange(() => photoUrls.clear())

function storageCheck<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error || res.data == null) throw new DbError(res.error?.message ?? 'no data')
  return res.data
}

export async function ownPhoto(recipeId: string): Promise<OwnPhoto | null> {
  return check(await supabase.rpc('recipe_photo', { p_recipe: recipeId })) as OwnPhoto | null
}

export async function photoUrl(photo: OwnPhoto): Promise<string | null> {
  if (!photo.updated_at) return null
  const hit = photoUrls.get(photo.path)
  if (hit && hit.at === photo.updated_at && hit.until > Date.now() + PHOTO_URL_MARGIN_MS) return hit.url
  const { signedUrl } = storageCheck(await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(photo.path, PHOTO_URL_SECONDS))
  photoUrls.set(photo.path, { at: photo.updated_at, url: signedUrl, until: Date.now() + PHOTO_URL_SECONDS * 1000 })
  return signedUrl
}

function photoChanged(recipeId: string) {
  window.dispatchEvent(new CustomEvent(PHOTO_CHANGED_EVENT, { detail: recipeId }))
}

export async function uploadPhoto(photo: OwnPhoto, blob: Blob): Promise<OwnPhoto> {
  storageCheck(await supabase.storage.from(PHOTO_BUCKET).upload(photo.path, blob, { upsert: true, contentType: blob.type, cacheControl: String(PHOTO_URL_SECONDS) }))
  const saved = check(await supabase.rpc('set_recipe_photo', { p_recipe: photo.recipe_id, p_on: true })) as OwnPhoto
  photoChanged(photo.recipe_id)
  return saved
}

export async function removePhoto(photo: OwnPhoto): Promise<OwnPhoto> {
  storageCheck(await supabase.storage.from(PHOTO_BUCKET).remove([photo.path]))
  check(await supabase.rpc('set_recipe_photo', { p_recipe: photo.recipe_id, p_on: false }))
  photoUrls.delete(photo.path)
  photoChanged(photo.recipe_id)
  return { ...photo, updated_at: null }
}

export async function requestIngredient(name: string, recipeId: string | null): Promise<string> {
  return check(await supabase.rpc('request_ingredient', { p_name: name, p_recipe: recipeId })) as string
}

export async function ingredientPick(query: string, limit = 8): Promise<string[]> {
  const rows = check(await supabase.rpc('ingredient_pick', { p_query: query.trim().slice(0, WORD_MAX), p_limit: limit })) as { name: string }[]
  return rows.map((r) => r.name)
}

export type IngredientRequest = { id: string; name: string; family: string; recipe: string | null; requested_at: string; status: 'open' | 'resolved' | 'declined'; ingredient: string | null }
export type ChangeRequest = { id: string; recipe_id: string; recipe: string; family: string; kind: 'edit' | 'delete'; requested_at: string; status: 'open' | 'done' | 'declined' }
export type ReviewQueueRow = { recipe_id: string; recipe: string; family: string; lines: number; requested_at: string; replaces: string | null; picked: boolean }

export async function ingredientRequests(): Promise<IngredientRequest[]> {
  return check(await supabase.rpc('admin_ingredient_requests')) as IngredientRequest[]
}

export async function resolveIngredientRequest(id: string, ingredient: string) {
  check(await supabase.rpc('admin_resolve_ingredient_request', { p_id: id, p_ingredient: ingredient }))
}

export async function declineIngredientRequest(id: string) {
  check(await supabase.rpc('admin_decline_ingredient_request', { p_id: id }))
}

export async function changeRequests(): Promise<ChangeRequest[]> {
  return check(await supabase.rpc('admin_change_requests')) as ChangeRequest[]
}

export async function resolveChangeRequest(id: string, accept: boolean) {
  check(await supabase.rpc('admin_resolve_change_request', { p_id: id, p_accept: accept }))
}

export async function reviewQueue(): Promise<ReviewQueueRow[]> {
  return check(await supabase.rpc('admin_review_queue')) as ReviewQueueRow[]
}

export async function pickForTagging(ids: string[], pick: boolean) {
  check(await supabase.rpc('admin_pick_for_tagging', { p_ids: ids, p_pick: pick }))
}

export async function declineReview(id: string, reason: string) {
  check(await supabase.rpc('admin_decline_review', { p_id: id, p_reason: reason }))
}

export type ReviewRecipe = RecipeDetailRow & {
  family: string; meal_type: string | null; main_protein: string | null; pre_prep_minutes: number | null; pre_prep_note: string | null
  updated_at: string; replaces_id: string | null; picked: boolean
}
export type TagQuote = { recipes: number; usd: number; worst_usd: number }
export type TagOutcome = { id: string; name: string; error?: string }
export type TaggingRun = { run_at: string; recipes: number; tagged: number; usd: number; total_usd: number }

export async function reviewRecipe(id: string): Promise<ReviewRecipe> {
  const rows = check(await supabase.rpc('admin_review_recipes', { p_ids: [id] })) as ReviewRecipe[]
  if (!rows[0]) throw new DbError('Opskriften er ikke længere til gennemgang.', 'MP404')
  return rows[0]
}

export async function taggingRuns(): Promise<TaggingRun[]> {
  return check(await supabase.rpc('admin_tagging_runs')) as TaggingRun[]
}

const TAG_FAILED = 'Det gik galt. Prøv igen.'

async function tagOwnRecipes<T>(mode: 'quote' | 'run', ids: string[]): Promise<T> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/tag-own-recipes`, {
    method: 'POST',
    headers: { ...(await functionHeaders()), 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, ids }),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error ?? TAG_FAILED)
  return body as T
}

export const tagQuote = (ids: string[]) => tagOwnRecipes<TagQuote>('quote', ids)
export const tagRun = (ids: string[]) => tagOwnRecipes<{ outcomes: TagOutcome[]; usd: number }>('run', ids)

export type PhotoShot = { data: string; type: 'image/jpeg'; width: number; height: number }
const READ_FAILED = 'Det gik galt. Prøv igen.'

/** Claude reads the recipe page, and finds the photos on the facing page when it is given. */
export async function readRecipePhoto(page: PhotoShot, dish: PhotoShot | null): Promise<Reading> {
  let res: Response
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/recipe-from-photo`, {
      method: 'POST',
      headers: { ...(await functionHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ page, dish }),
    })
  } catch (e) {
    throw new Error(userMessage(e))
  }
  const body = await res.json().catch(() => null)
  if (!res.ok || !body?.reading) throw new Error(body?.error ?? READ_FAILED)
  return body.reading as Reading
}

export async function importMatch(lookups: string[][]): Promise<Match[]> {
  return check(await supabase.rpc('import_match', { p_lines: lookups })) as Match[]
}

let sousFamily: Promise<boolean> | null = null

/** Whether the family has Sous, cached for the session: Fra billede is Sous reading a page. */
export function familyHasSous(): Promise<boolean> {
  sousFamily ??= Promise.resolve(supabase.from('households').select('llm_enabled').limit(1))
    .then(({ data }) => Boolean((data as { llm_enabled: boolean }[] | null)?.[0]?.llm_enabled))
    .catch(() => {
      sousFamily = null
      return false
    })
  return sousFamily
}

export type LlmSpend = { feature: 'sous' | 'photo' | 'tagging'; today_usd: number; week_usd: number; month_usd: number; all_usd: number }

export async function adminLlmSpend(): Promise<LlmSpend[]> {
  return (check(await supabase.rpc('admin_llm_spend')) as LlmSpend[]).map((r) => ({
    ...r, today_usd: Number(r.today_usd), week_usd: Number(r.week_usd), month_usd: Number(r.month_usd), all_usd: Number(r.all_usd),
  }))
}

export async function kcalPref(): Promise<boolean> {
  const rows = check(await supabase.from('person_prefs').select('show_kcal').limit(1)) as { show_kcal: boolean }[]
  return Boolean(rows[0]?.show_kcal)
}

export async function saveKcalPref(on: boolean): Promise<void> {
  const { error } = await supabase.from('person_prefs').upsert({ show_kcal: on, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new DbError(error.message, error.code)
}

/** Each recipe's stored estimate; a recipe without one is left out. */
export async function recipeKcal(ids: string[]): Promise<Map<string, KcalRow>> {
  if (!ids.length) return new Map()
  const rows = check(await supabase.from('recipe_kcal').select('recipe_id, kcal, kcal_100g, yield_unit, servings_real').in('recipe_id', ids)) as ({ recipe_id: string } & KcalRow)[]
  return new Map(rows.filter((r) => r.kcal != null || r.kcal_100g != null).map(({ recipe_id, ...row }) => [recipe_id, row]))
}

export async function stapleKcal(): Promise<Map<string, number>> {
  const rows = check(await supabase.from('staple_kcal').select('staple_id, kcal')) as { staple_id: string; kcal: number | null }[]
  return new Map(rows.filter((r) => r.kcal != null).map((r) => [r.staple_id, r.kcal!]))
}
