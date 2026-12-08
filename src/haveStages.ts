import type { Plan } from './api'
import { shortDate, weekdayNo } from './dates'
import { isFreezable } from './frozen'
import { groupOf, type ListItem, type Row } from './shoppingLists'

export type Freezable = { key: string; name: string }
/** Each plan's freezable meat and fish, present once the plan's ingredients have loaded. */
export type FreezableByPlan = Record<string, Freezable[]>

export type Stage = 'freezer' | 'fresh' | 'pantry'
export const STAGE_LABELS: Record<Stage, string> = { freezer: 'Fra fryseren', fresh: 'Friske varer', pantry: 'Holdbare varer' }
export const STAGE_SHORT: Record<Stage, string> = { freezer: 'Fryser', fresh: 'Friske', pantry: 'Holdbare' }
const ORDER: Stage[] = ['freezer', 'fresh', 'pantry']

const FROST_WORD = /frost|frossen|frosne|frosset/
// Households keep bread in the freezer; crumbs, croutons, chips and crispbread keep on the shelf.
const BREAD = /brød|bolle|boller|tortilla|wrap|pita|naan|baguette|ciabatta|focaccia|bagel|toast|brioche/
const SHELF_BREAD = /krumme|crouton|chips|blanding|knækbrød|flødebolle|spinde/
const PERISHABLE = new Set(['vegetable', 'fruit', 'dairy', 'egg', 'cheese', 'chilled', 'meat', 'fish'])
// Tuna, sardines and anchovies come in tins and dried prawns in bags, so they sit on the shelf.
const SHELF_FISH = /^tun|sardiner|ansjos|tørrede|shrimp paste|dashi/

/** Where a household looks for an item: in the freezer, in the fridge or fruit bowl, or on the shelf. */
export function stageOf(item: Pick<ListItem, 'key' | 'name' | 'category'>): Stage {
  const { key, category } = item
  if (isFreezable(key, category) || category === 'frozen' || FROST_WORD.test(key) || FROST_WORD.test(item.name.toLowerCase())) return 'freezer'
  if ((category === 'grain' || category === 'other') && BREAD.test(key) && !SHELF_BREAD.test(key)) return 'freezer'
  return PERISHABLE.has(category) && !(category === 'fish' && SHELF_FISH.test(key)) ? 'fresh' : 'pantry'
}

/** The stages of the review that have something to ask about, in the order a household checks its kitchen. */
export function haveStages(rows: Row[]): { stage: Stage; rows: Row[] }[] {
  const by = (s: Stage) => rows.filter((r) => stageOf(r.parts[0]) === s).sort((a, b) => a.name.localeCompare(b.name, 'da'))
  return ORDER.map((stage) => ({ stage, rows: by(stage) })).filter((s) => s.rows.length > 0)
}

/** Plans whose freezer choice a tick on this row changes: the plans that need the row's item as freezable meat or fish. */
export function freezerPlans(row: Row, freezable: FreezableByPlan): string[] {
  const key = row.parts[0].key
  const needs = (p: ListItem) => {
    const known = p.plan_id ? freezable[p.plan_id] : undefined
    return known ? known.some((f) => f.key === key) : isFreezable(key, p.category)
  }
  return [...new Set(row.parts.flatMap((p) => (p.plan_id && needs(p) ? [p.plan_id] : [])))]
}

export function toggleFreezer(chosen: string[], key: string, on: boolean): string[] {
  const rest = chosen.filter((k) => k !== key)
  return on ? [...rest, key] : rest
}

/** Taking meat or fish from the freezer means the household has it; putting it back means buying it. Bought rows stay as they are. */
export function freezerHave(items: ListItem[], planId: string, before: string[], after: string[]): { have: ListItem[]; need: ListItem[] } {
  const open = items.filter((i) => i.plan_id === planId && i.cleared_at === null && i.checked_at === null)
  return {
    have: open.filter((i) => after.includes(i.key) && !before.includes(i.key) && i.have_at === null),
    need: open.filter((i) => before.includes(i.key) && !after.includes(i.key) && i.have_at !== null),
  }
}

/** The plan view offers changing the choice only once it was made: something was chosen, or the review released the items. */
export function freezerChosen(plan: Plan, freezable: Freezable[], items: ListItem[]): boolean {
  if (!plan.id || freezable.length === 0) return false
  if (plan.freezer?.length) return true
  const keys = new Set(freezable.map((f) => f.key))
  return items.some((i) => i.plan_id === plan.id && !i.pending && keys.has(i.key))
}

const FRESH_GROUPS: [string, string][] = [['produce', 'Grønt'], ['dairy', 'Mejeri og æg'], ['meat', 'Kød og fisk']]
const freshGroupOf = (r: Row) => {
  const id = groupOf(r.category).id
  return id === 'cheese' || id === 'chilled' ? 'dairy' : FRESH_GROUPS.some(([g]) => g === id) ? id : 'other'
}

/** Friske varer is long, so it is split the way a fridge and a fruit bowl are. Other stages stay one list. */
export function stageGroups(stage: Stage, rows: Row[]): { label: string | null; rows: Row[] }[] {
  if (stage !== 'fresh') return [{ label: null, rows }]
  return [...FRESH_GROUPS, ['other', 'Andet']]
    .map(([id, label]) => ({ label, rows: rows.filter((r) => freshGroupOf(r) === id) }))
    .filter((g) => g.rows.length > 0)
}

const WEEKDAY_NAMES = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']

/** The dinner a freezer item is for: its weekday, or its date when several plans are reviewed at once. */
export function dinnerDay(row: Row, severalPlans: boolean): string | null {
  const date = row.parts.map((p) => p.plan_date).filter((d): d is string => d !== null).sort()[0]
  if (!date) return null
  return severalPlans ? shortDate(date) : WEEKDAY_NAMES[weekdayNo(date) - 1]
}

export const isHad = (r: Row) => r.parts.every((p) => p.have_at !== null)

/** Freezer choices for all plans at once after ticking or unticking several rows, so one plan's choice does not overwrite another. */
export function freezerChanges(rows: Row[], on: boolean, plans: Plan[], freezable: FreezableByPlan): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const r of rows) {
    for (const planId of freezerPlans(r, freezable)) {
      const chosen = out.get(planId) ?? plans.find((p) => p.id === planId)?.freezer ?? []
      out.set(planId, toggleFreezer(chosen, r.parts[0].key, on))
    }
  }
  return out
}

export type ReviewSummary = { toList: number; had: number; thaw: string[] }

/** What the finish screen tells the household: what goes on the list, what they had, and what to thaw the evening before. */
export function reviewSummary(rows: Row[], freezable: FreezableByPlan): ReviewSummary {
  const had = rows.filter(isHad)
  const thaw = had.filter((r) => freezerPlans(r, freezable).length > 0).map((r) => r.name.toLocaleLowerCase('da-DK'))
  return { toList: rows.length - had.length, had: had.length, thaw }
}
