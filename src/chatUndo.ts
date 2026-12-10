import type { Dinner } from './types'
import { dinnerRecipeIds } from '../supabase/functions/_shared/planning'

export type UndoChange = { part: 'main' | 'side'; recipe_id: string; from_id?: string | null }

export type UndoState =
  | { kind: 'undo'; day: number }
  | { kind: 'undone' }
  | { kind: 'changed' }
  | { kind: 'kept'; day: number }

export function undoState(change: UndoChange, dinners: Dinner[]): UndoState {
  const now = dinners.find((s) => s[change.part]?.id === change.recipe_id)
  const fromId = change.from_id ?? null
  if (now) {
    if (!fromId) return { kind: 'kept', day: now.day }
    return dinnerRecipeIds(dinners).includes(fromId) ? { kind: 'changed' } : { kind: 'undo', day: now.day }
  }
  if (fromId && dinners.some((s) => s[change.part]?.id === fromId)) return { kind: 'undone' }
  return { kind: 'changed' }
}

export type ProposalState = UndoState | { kind: 'ask'; day: number } | { kind: 'declined' } | { kind: 'over' }

/** A proposal for a saved plan can be taken while its evening is ahead and still holds the dish Sous meant to replace; once taken it undoes like any change. */
export function proposalState(change: UndoChange & { date?: string }, dinners: Dinner[], today: string, declined: boolean): ProposalState {
  if (dinners.some((s) => s[change.part]?.id === change.recipe_id)) return undoState(change, dinners)
  if (declined) return { kind: 'declined' }
  const day = dinners.find((s) => s.date === change.date)
  if (!day || day.date < today) return { kind: 'over' }
  if ((day[change.part]?.id ?? null) !== (change.from_id ?? null)) return { kind: 'changed' }
  return { kind: 'ask', day: day.day }
}

export type ListUndoChange = { op: 'add' | 'remove' | 'check' | 'uncheck'; ids: string[] }
export type ListUndoItem = { id: string; cleared_at: string | null; checked_at: string | null }
export type ListUndoOp = { id: string; patch: Record<string, unknown> | null }
export type SimpleUndoState = { kind: 'undo' } | { kind: 'undone' } | { kind: 'changed' }

export function listUndo(change: ListUndoChange, items: ListUndoItem[], now = new Date().toISOString()): { state: SimpleUndoState; ops: ListUndoOp[] } {
  const byId = new Map(items.filter((i) => i.cleared_at === null).map((i) => [i.id, i]))
  const on = change.ids.map((id) => byId.get(id)).filter((i): i is ListUndoItem => Boolean(i))
  if (change.op === 'add') {
    if (!on.length) return { state: { kind: 'undone' }, ops: [] }
    return { state: { kind: 'undo' }, ops: on.map((i) => ({ id: i.id, patch: null })) }
  }
  if (change.op === 'remove') {
    if (on.length === change.ids.length) return { state: { kind: 'undone' }, ops: [] }
    return { state: { kind: 'undo' }, ops: change.ids.filter((id) => !byId.has(id)).map((id) => ({ id, patch: { cleared_at: null } })) }
  }
  const checked = change.op === 'check'
  if (!on.length) return { state: { kind: 'changed' }, ops: [] }
  const still = on.filter((i) => (i.checked_at !== null) === checked)
  if (!still.length) return { state: { kind: 'undone' }, ops: [] }
  return { state: { kind: 'undo' }, ops: still.map((i) => ({ id: i.id, patch: checked ? { checked_at: null, checked_by: null } : { checked_at: now } })) }
}

const same = (a: unknown, b: unknown) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b)

export function settingUndo(change: { field: string; from: unknown; to: unknown }, current: Record<string, unknown>): SimpleUndoState {
  const value = current[change.field]
  if (same(value, change.to)) return { kind: 'undo' }
  if (same(value, change.from)) return { kind: 'undone' }
  return { kind: 'changed' }
}
