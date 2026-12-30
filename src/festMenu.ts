import { loadLeadWords } from './leadWords'
import * as menuApi from './festApi'
import type { MenuRules } from './festApi'
import { menuCourses, type Candidate, type CourseKey, type Menu } from './festModel'
import { fillMenu, menuKitchen, pickFor, pickMenu, type Ctx, type Placed } from './festPicker'
import { menuShopping } from './festShopping'
import { cachedOrOffline, forget, menusKey, remember } from './offlineStart'
import { aheadInTime } from './festAhead'
import { today } from './dates'

/** `offline`: the dishes as last seen on this device, with no pools to Byt from. */
export type Loaded = { placed: Placed[]; ctx: Ctx; offline: boolean }

const ctxOf = (menu: Menu, rules: MenuRules, pools: Ctx['pools']): Ctx => ({
  types: rules.types, pools, focus: rules.focuses.find((f) => f.focus === menu.focus), cuisine: menu.cuisine, neighbours: rules.neighbours,
  inTime: (r) => aheadInTime(menu.date, menu.serve_at, { pre_prep_minutes: r.pairing.pre_prep_minutes ?? null, pre_prep_note: null, post_prep_minutes: r.pairing.post_prep_minutes ?? null, post_prep_note: null, total: r.active_minutes + (r.passive_minutes ?? 0) }, today()),
})

async function poolOf(menu: Menu, course: CourseKey, mine: string[], cuisine: string | null): Promise<Candidate[]> {
  const [pool, own] = await Promise.all([menuApi.coursePool(menu, course, cuisine), mine.length ? menuApi.coursePoolOf(menu, course, mine, cuisine) : Promise.resolve([])])
  const kept = new Set(own.map((r) => r.id))
  return [...own, ...pool.filter((r) => !kept.has(r.id))]
}

/**
 * Each course's pool, with the menu's own dishes of `ids` first when the menu's diet still allows them. A menu without
 * a kitchen of its own takes its hovedret's: the hovedret is drawn first and the other courses rank by its kitchen.
 */
async function poolsFor(menu: Menu, rules: MenuRules, ids: Partial<Record<CourseKey, string[]>>): Promise<Ctx['pools']> {
  const courses = menuCourses(rules.types, menu.courses)
  const lead = !menu.cuisine && courses.some((t) => t.course === 'hovedret')
  const mains = lead ? await poolOf(menu, 'hovedret', ids.hovedret ?? [], null) : null
  const main = mains && ((ids.hovedret?.[0] && mains.find((r) => r.id === ids.hovedret![0])) || pickFor({ course: 'hovedret', slot: 1, recipe: null }, [], ctxOf(menu, rules, { hovedret: mains })))
  const kitchen = main ? menuKitchen([{ course: 'hovedret', slot: 1, recipe: main }], { types: rules.types, cuisine: null }) : null
  return Object.fromEntries(await Promise.all(courses.map(async (t) => [
    t.course,
    t.course === 'hovedret' && mains ? mains : await poolOf(menu, t.course, ids[t.course] ?? [], t.kitchen_applies ? kitchen : null),
  ] as const))) as Partial<Record<CourseKey, Candidate[]>>
}

const cacheKey = (householdId: string, menuId: string) => menusKey(householdId, menuId)

export const rememberDishes = (householdId: string, menuId: string, placed: Placed[]) => remember(cacheKey(householdId, menuId), placed)
export const forgetDishes = (householdId: string, menuId: string) => forget(cacheKey(householdId, menuId))

export async function loadMenu(menu: Menu, rules: MenuRules, householdId: string): Promise<Loaded> {
  let ctx: Ctx | null = null
  const got = await cachedOrOffline(cacheKey(householdId, menu.id), async () => {
    const saved = await menuApi.menuCourses(menu.id)
    const ids: Partial<Record<CourseKey, string[]>> = {}
    for (const s of saved) if (s.recipe_id) (ids[s.course] ??= []).push(s.recipe_id)
    const pools = await poolsFor(menu, rules, ids)
    ctx = ctxOf(menu, rules, pools)
    if (saved.length === 0) {
      const placed = pickMenu(menu.courses, ctx)
      await menuApi.saveCourses(menu.id, placed.map((p) => ({ course: p.course, slot: p.slot, recipe_id: p.recipe?.id ?? null })))
      return placed
    }
    return menuCourses(rules.types, menu.courses).flatMap((t) => Array.from({ length: menu.courses[t.course] ?? 0 }, (_, i): Placed => {
      const id = saved.find((s) => s.course === t.course && s.slot === i + 1)?.recipe_id
      return { course: t.course, slot: i + 1, recipe: (id && pools[t.course]?.find((r) => r.id === id)) || null }
    }))
  })
  return { placed: got.value, ctx: ctx ?? ctxOf(menu, rules, {}), offline: got.offline }
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/**
 * The dishes after Redigér: a course is picked again when the focus or the kitchen it keeps to changed, a dish the new
 * diet rules out is replaced, new places are filled around what stays, and places past a smaller count go. A new guest
 * count only scales the portions.
 */
export async function editDishes(prev: Menu, next: Menu, data: Loaded, rules: MenuRules): Promise<Loaded> {
  const dietChanged = !same(prev.avoid_groups, next.avoid_groups) || !same(prev.allergies, next.allergies) || !same(prev.avoid, next.avoid)
  const repick = new Set(rules.types.filter((t) => (prev.focus !== next.focus && t.focus_applies) || (prev.cuisine !== next.cuisine && t.kitchen_applies)).map((t) => t.course))
  const stays = data.placed.filter((p) => p.recipe && !repick.has(p.course) && p.slot <= (next.courses[p.course] ?? 0))
  const grew = rules.types.some((t) => (next.courses[t.course] ?? 0) > (prev.courses[t.course] ?? 0))
  if (!dietChanged && repick.size === 0 && !grew) {
    return { ...data, placed: data.placed.filter((p) => p.slot <= (next.courses[p.course] ?? 0)), ctx: ctxOf(next, rules, data.ctx.pools) }
  }
  const ids: Partial<Record<CourseKey, string[]>> = {}
  for (const p of stays) (ids[p.course] ??= []).push(p.recipe!.id)
  const pools = await poolsFor(next, rules, ids)
  const kept = stays.flatMap((p) => {
    const r = pools[p.course]?.find((c) => c.id === p.recipe!.id)
    return r ? [{ ...p, recipe: r }] : []
  })
  const ctx = ctxOf(next, rules, pools)
  const placed = fillMenu(next.courses, ctx, kept)
  await menuApi.saveCourses(next.id, placed.map((p) => ({ course: p.course, slot: p.slot, recipe_id: p.recipe?.id ?? null })))
  return { placed, ctx, offline: false }
}

/** Brings the menu's list in step with its dishes and guests; what was bought stays bought. */
export async function syncList(menu: Menu, placed: Placed[], rules: MenuRules, listId: string) {
  const [lines, leads] = await Promise.all([menuApi.menuGroceryLines(menu.id), loadLeadWords()])
  const staples = new Set(lines.filter((l) => l.shop?.staple && l.name).map((l) => l.name!))
  await menuApi.feedMenuList(menu.id, listId, menuShopping(menu, menu.courses, placed, lines, rules.portions, leads), staples)
}
