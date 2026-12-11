import type { Plan } from './api'
import { daysBetween, shortDate, weekdayNo } from './dates'
import { firstDate, lastDate } from './plans'
import { isFreezable } from './frozen'
import { groupOf, isHad, type ListItem, type Row } from './shoppingLists'
import { factsOf } from './shopFacts'

export type Freezable = { key: string; name: string }
/** Each plan's freezable meat and fish, present once the plan's ingredients have loaded. */
export type FreezableByPlan = Record<string, Freezable[]>

export { isHad, toListCount } from './shoppingLists'

export type Stage = 'freezer' | 'fresh' | 'pantry'
export const STAGE_LABELS: Record<Stage, string> = { freezer: 'Fra fryseren', fresh: 'Friske varer', pantry: 'Holdbare varer' }
export const STAGE_SHORT: Record<Stage, string> = { freezer: 'Fryser', fresh: 'Friske', pantry: 'Holdbare' }
const ORDER: Stage[] = ['freezer', 'fresh', 'pantry']

// An item typed by hand says in its own words that it is bought frozen.
const FROST_WORD = /frost|frossen|frosne|frosset/
const PERISHABLE = new Set(['vegetable', 'fruit', 'dairy', 'egg', 'cheese', 'chilled', 'meat', 'fish'])

/** Where a household looks for an item: in the freezer, in the fridge or fruit bowl, or on the shelf. */
export function stageOf(item: Pick<ListItem, 'key' | 'name' | 'category'>): Stage {
  const { key, category } = item
  const facts = factsOf(key)
  if (isFreezable(facts, category) || category === 'frozen' || facts?.frozen || FROST_WORD.test(item.name.toLowerCase())) return 'freezer'
  if ((category === 'bread' || category === 'grain' || category === 'other') && facts?.freezer_bread) return 'freezer'
  return PERISHABLE.has(category) && !(category === 'fish' && facts?.shelf_fish) ? 'fresh' : 'pantry'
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
    return known ? known.some((f) => f.key === key) : isFreezable(factsOf(key), p.category)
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

const FRESH_GROUPS: [string, string][] = [['produce', 'Grønt'], ['chilled', 'Køl'], ['meat', 'Kød og fisk']]
const freshGroupOf = (r: Row) => {
  const id = groupOf(r.category).id
  return FRESH_GROUPS.some(([g]) => g === id) ? id : 'other'
}

/** Friske varer is long, so it is split the way a fridge and a fruit bowl are. Other stages stay one list. */
export function stageGroups(stage: Stage, rows: Row[]): { label: string | null; rows: Row[] }[] {
  if (stage !== 'fresh') return [{ label: null, rows }]
  return [...FRESH_GROUPS, ['other', 'Andet']]
    .map(([id, label]) => ({ label, rows: rows.filter((r) => freshGroupOf(r) === id) }))
    .filter((g) => g.rows.length > 0)
}

const WEEKDAY_NAMES = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']

/** A weekday alone names one dinner only when one plan is reviewed and no weekday comes round twice in it. */
export function needsDate(items: Pick<ListItem, 'plan_id' | 'plan_date'>[], plans: Plan[]): boolean {
  const ids = new Set(items.map((i) => i.plan_id))
  if (ids.size > 1) return true
  const plan = plans.find((p) => ids.has(p.id))
  const dates = [...items.map((i) => i.plan_date), ...(plan ? [firstDate(plan), lastDate(plan)] : [])].filter((d): d is string => !!d).sort()
  return dates.length > 0 && daysBetween(dates[0], dates[dates.length - 1]) >= 7
}

/** The dinner a freezer item is for: its weekday, or its date when a weekday alone is ambiguous. */
export function dinnerDay(row: Row, dated: boolean): string | null {
  const date = row.parts.map((p) => p.plan_date).filter((d): d is string => d !== null).sort()[0]
  if (!date) return null
  return dated ? shortDate(date) : WEEKDAY_NAMES[weekdayNo(date) - 1]
}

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

const isEquipment = (r: Row) => r.parts[0].category === 'equipment'
const isStaple = (r: Row) => !isEquipment(r) && !!factsOf(r.parts[0].key)?.staple

/** Kitchen tools and pantry staples arrive ticked as had, so leaving them ticked is not something the household told us. */
const startsHad = (r: Row) => isEquipment(r) || isStaple(r)

export type ReviewSummary = { toList: number; had: number; staples: number; thaw: string[] }

/** What the finish screen tells the household: what goes on the list, what they ticked as had, the staples left ticked, and what to thaw the evening before. */
export function reviewSummary(rows: Row[], freezable: FreezableByPlan): ReviewSummary {
  const had = rows.filter(isHad)
  const thaw = had.filter((r) => freezerPlans(r, freezable).length > 0).map((r) => r.name.toLocaleLowerCase('da-DK'))
  return { toList: rows.length - had.length, had: had.filter((r) => !startsHad(r)).length, staples: had.filter(isStaple).length, thaw }
}
