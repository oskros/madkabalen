import { supabase } from './supabase'
import { check } from './api'
import type { GroceryLine } from './api'
import { candidateArgs } from '../supabase/functions/_shared/planning'
import type { ListItem } from './shoppingLists'
import { reconcileMenu, type MenuLine } from './shoppingLists'
import { cachedOrOffline, menusKey } from './offlineStart'
import { readJson } from './listSync'
import type { Neighbours } from './festPicker'
import { COURSE_POOL, type Candidate, type CourseKey, type CourseType, type Focus, type Menu, type MenuCourse, type PortionRule } from './festModel'

/** Live changes to a household's menus, as the plans channel announces them. */
export const MENUS_CHANGED = 'madplan:menus'

const MENU_COLS = 'id, name, date, serve_at, people, focus, cuisine, courses, avoid_groups, allergies, avoid, list_id'

export type MenuRules = { types: CourseType[]; focuses: Focus[]; portions: PortionRule[]; neighbours?: Neighbours }

let rules: Promise<MenuRules> | null = null

/** The stored course, focus and portion rules and the kitchens that share a table, fetched once. */
export function menuRules(): Promise<MenuRules> {
  rules ??= Promise.all([
    supabase.from('menu_course_types').select('*').order('position'),
    supabase.from('menu_focuses').select('*').order('position'),
    supabase.from('course_portion_rules').select('course, kind, factor, per_guest'),
    supabase.from('cuisine_neighbours').select('cuisine, neighbour'),
  ]).then(([t, f, p, n]) => ({
    types: check(t) as CourseType[],
    focuses: check(f) as Focus[],
    portions: (check(p) as PortionRule[]).map((r) => ({ ...r, factor: r.factor === null ? null : Number(r.factor), per_guest: r.per_guest === null ? null : Number(r.per_guest) })),
    neighbours: check(n) as Neighbours,
  }))
  rules.catch(() => {
    rules = null
  })
  return rules
}

async function fetchMenus(): Promise<Menu[]> {
  return check(await supabase.from('menus').select(MENU_COLS).order('date')) as Menu[]
}

/** The household's menus and the menu rules; offline, the last ones fetched. */
export async function loadMenus(householdId: string): Promise<{ menus: Menu[]; rules: MenuRules; offline: boolean }> {
  const [m, r] = await Promise.all([cachedOrOffline(menusKey(householdId, 'all'), fetchMenus), cachedOrOffline(menusKey(householdId, 'rules'), menuRules)])
  return { menus: m.value, rules: r.value, offline: m.offline || r.offline }
}

export async function menuCourses(menuId: string): Promise<MenuCourse[]> {
  return check(await supabase.from('menu_courses').select('menu_id, course, slot, recipe_id').eq('menu_id', menuId)) as MenuCourse[]
}

export type NewMenu = Omit<Menu, 'id' | 'list_id'>

export async function createMenu(menu: NewMenu): Promise<Menu> {
  const rows = check(await supabase.from('menus').insert(menu).select(MENU_COLS)) as Menu[]
  return rows[0]
}

export async function updateMenu(id: string, patch: Partial<NewMenu & { list_id: string | null }>): Promise<Menu> {
  const rows = check(await supabase.from('menus').update(patch).eq('id', id).select(MENU_COLS)) as Menu[]
  return rows[0]
}

export async function renameList(listId: string, name: string) {
  check(await supabase.from('shopping_lists').update({ name }).eq('id', listId))
}

export async function deleteMenu(id: string) {
  check(await supabase.from('menus').delete().eq('id', id))
}

/** Writes every place of the menu; places past a course's count go with the menu's own trigger. */
export async function saveCourses(menuId: string, rows: Omit<MenuCourse, 'menu_id'>[]) {
  if (rows.length === 0) return
  check(await supabase.from('menu_courses').upsert(rows.map((r) => ({ ...r, menu_id: menuId })), { onConflict: 'menu_id,course,slot' }))
}

const monthOf = (menu: Menu) => Number(menu.date.slice(5, 7))

/** One course's pool, with the menu's diet, focus and kitchen, or `cuisine` when the menu has none; the menu's month sets the season. */
export async function coursePool(menu: Menu, course: CourseKey, cuisine: string | null = null): Promise<Candidate[]> {
  return check(await supabase.rpc('plan_candidates', candidateArgs({ month: monthOf(menu), limit: COURSE_POOL, menu: menu.id, course, cuisine }))) as Candidate[]
}

/** The menu's own dishes of a course, as the pool would give them. */
export async function coursePoolOf(menu: Menu, course: CourseKey, ids: string[], cuisine: string | null = null): Promise<Candidate[]> {
  return check(await supabase.rpc('plan_candidates', candidateArgs({ month: monthOf(menu), ids, limit: ids.length, menu: menu.id, course, cuisine }))) as Candidate[]
}

export type AheadRow = { id: string; pre_prep_minutes: number | null; pre_prep_note: string | null; post_prep_minutes: number | null; post_prep_note: string | null }

export async function waits(ids: string[]): Promise<Map<string, AheadRow>> {
  if (ids.length === 0) return new Map()
  const rows = check(await supabase.from('recipes').select('id, pre_prep_minutes, pre_prep_note, post_prep_minutes, post_prep_note').in('id', ids)) as AheadRow[]
  return new Map(rows.map((r) => [r.id, r]))
}

export type MenuGroceryLine = GroceryLine & { fresh: boolean }

export async function menuGroceryLines(menuId: string): Promise<MenuGroceryLine[]> {
  return check(await supabase.rpc('menu_grocery_items', { p_menu: menuId })) as MenuGroceryLine[]
}

/** The menu's own list in Lister, named after it. */
export async function createMenuList(menu: Menu): Promise<string> {
  const id = crypto.randomUUID()
  check(await supabase.from('shopping_lists').insert({ id, name: menu.name, kind: 'dagligvarer', group_by: 'varegruppe', private: false }))
  await updateMenu(menu.id, { list_id: id })
  return id
}

/** Brings the menu's lines on its list in step with its dishes; what was bought keeps its amount. */
export async function feedMenuList(menuId: string, listId: string, wanted: MenuLine[], staples: Set<string>) {
  const existing = check(await supabase.from('list_items').select('*').eq('menu_id', menuId)) as ListItem[]
  const r = reconcileMenu(menuId, wanted, existing, staples)
  if (r.remove.length) check(await supabase.from('list_items').delete().in('id', r.remove))
  for (const u of r.update) check(await supabase.from('list_items').update(u.patch).eq('id', u.id))
  if (r.insert.length) {
    const now = new Date().toISOString()
    check(await supabase.from('list_items').insert(r.insert.map(({ have, ...l }) => ({ ...l, list_id: listId, pending: false, have_at: have ? now : null, checked_at: null, cleared_at: null }))))
  }
}

/** A menu's name as last fetched on this device. */
export function cachedMenuName(householdId: string, menuId: string): string | null {
  const menus = readJson<Menu[] | null>(localStorage, menusKey(householdId, 'all'), null)
  return (Array.isArray(menus) && menus.find((m) => m.id === menuId)?.name) || null
}
