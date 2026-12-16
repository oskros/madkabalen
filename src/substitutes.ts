import { useEffect, useSyncExternalStore } from 'react'
import * as api from './api'
import type { Substitute } from './api'
import { listKeyOf } from '../supabase/functions/_shared/listKey'
import { factsOf } from './shopFacts'
import type { ListItem, Patch, Row } from './shoppingLists'

export type SwapOption = { key: string; name: string; note: string | null; original: boolean }
export type Swaps = { current: string; options: SwapOption[] }

let byIngredient = new Map<string, Substitute[]>()
let household: string | null = null
const listeners = new Set<() => void>()

export function indexSubstitutes(rows: Substitute[]): Map<string, Substitute[]> {
  const out = new Map<string, Substitute[]>()
  for (const r of rows) out.set(r.ingredient, [...(out.get(r.ingredient) ?? []), r])
  return out
}

/** The household's substitutes by ingredient, fetched again each time a list opens, since its diet may have changed. */
export function useSubstitutes(householdId: string): Map<string, Substitute[]> {
  useEffect(() => {
    if (household !== householdId) {
      household = householdId
      byIngredient = new Map()
      listeners.forEach((l) => l())
    }
    let live = true
    api.substituteOptions().then((rows) => {
      if (!live || household !== householdId) return
      byIngredient = indexSubstitutes(rows)
      listeners.forEach((l) => l())
    }, () => {})
    return () => {
      live = false
    }
  }, [householdId])
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, () => byIngredient)
}

const substituteKey = (s: Substitute) => listKeyOf(s.substitute, factsOf(s.substitute))
const open = (row: Row) => row.parts.filter((p) => p.checked_at === null)

/**
 * What an open line can be bought as instead: its own ingredient's substitutes, and, once swapped, the ingredient
 * itself again. Only a line whose parts all name the same ingredient can swap.
 */
export function swapsFor(row: Row, subs: Map<string, Substitute[]>): Swaps | null {
  const parts = open(row)
  if (row.checked || parts.length === 0) return null
  const key = parts[0].key
  if (!key || parts.some((p) => p.key !== key)) return null
  const mine = subs.get(key)
  if (!mine?.length) return null
  const current = parts[0].merged_into_key ?? key
  if (parts.some((p) => (p.merged_into_key ?? key) !== current)) return null
  const options: SwapOption[] = mine.map((s) => ({ key: substituteKey(s), name: s.list_name, note: s.note, original: false }))
  if (current === key) return { current, options }
  return { current, options: [{ key, name: parts[0].name, note: null, original: true }, ...options.filter((o) => o.key !== current)] }
}

/** The writes that buy the line as the chosen option; the original keeps the line's own name and key. */
export function swapPatches(row: Row, choice: SwapOption): Patch[] {
  const patch: Partial<ListItem> = choice.original ? { merged_into_key: null, merged_into_name: null } : { merged_into_key: choice.key, merged_into_name: choice.name }
  return open(row).map((p) => ({ id: p.id, patch }))
}
