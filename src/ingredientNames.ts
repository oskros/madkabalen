import { useSyncExternalStore } from 'react'
import { capitalise } from './text'

let shown: ReadonlyMap<string, string> = new Map()
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

/** Fetches the ingredients shown under another name or casing than their key, once per session. */
export function loadIngredientNames(): Promise<void> {
  loading ??= import('./api').then((api) => api.ingredientDisplayNames()).then(
    (rows) => {
      shown = new Map(rows.map((r) => [r.name, r.display_name]))
      listeners.forEach((l) => l())
    },
    () => {
      loading = null
    },
  )
  return loading
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  void loadIngredientNames()
  return () => listeners.delete(listener)
}

const current = () => shown

/** An ingredient as written inside a sentence: "karl johan" is "Karl Johan", "butterbønner" is "Butter beans". */
export const ingredientName = (name: string): string => shown.get(name) ?? name

/** An ingredient as a label: "kantarel" is "Kantarel". */
export const ingredientLabel = (name: string): string => capitalise(ingredientName(name))

/** Re-renders the caller once the stored name casings have loaded. */
export function useIngredientNames(): void {
  useSyncExternalStore(subscribe, current, current)
}
