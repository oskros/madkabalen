import type { Slot } from './types'

export type UndoChange = { day: number; part: 'main' | 'side'; recipe_id: string; from_id?: string | null }

export type UndoState =
  | { kind: 'undo'; day: number }
  | { kind: 'undone' }
  | { kind: 'changed' }
  | { kind: 'kept'; day: number }

const idsIn = (slots: Slot[]) => new Set(slots.flatMap((s) => [s.main?.id, s.side?.id]).filter(Boolean))

export function undoState(change: UndoChange, slots: Slot[]): UndoState {
  const now = slots.find((s) => s[change.part]?.id === change.recipe_id)
  const fromId = change.from_id ?? null
  if (now) {
    if (!fromId) return { kind: 'kept', day: now.day }
    return idsIn(slots).has(fromId) ? { kind: 'changed' } : { kind: 'undo', day: now.day }
  }
  if (fromId && slots.some((s) => s[change.part]?.id === fromId)) return { kind: 'undone' }
  return { kind: 'changed' }
}
