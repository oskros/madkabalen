import { useEffect, useSyncExternalStore } from 'react'
import * as api from './api'
import type { Substitute } from './api'
import { listKeyOf } from '../supabase/functions/_shared/listKey'
import { factsOf } from './shopFacts'
import { OPTIONAL_AMOUNT, rowTotal, type ListItem, type Patch, type Row } from './shoppingLists'

export type Amount = Pick<Substitute, 'ratio' | 'from_units' | 'to_unit'>
export type SwapOption = { key: string; name: string; note: string | null; original: boolean; amount: Amount | null }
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
  const options: SwapOption[] = mine.map((s) => ({ key: substituteKey(s), name: s.list_name, note: s.note, original: false, amount: s.ratio == null ? null : s }))
  if (current === key) return { current, options }
  return { current, options: [{ key, name: parts[0].name, note: null, original: true, amount: null }, ...options.filter((o) => o.key !== current)] }
}

/** The writes that buy the line as the chosen option; the original keeps the line's own name and key. */
export function swapPatches(row: Row, choice: SwapOption): Patch[] {
  const patch: Partial<ListItem> = choice.original ? { merged_into_key: null, merged_into_name: null } : { merged_into_key: choice.key, merged_into_name: choice.name }
  return open(row).map((p) => ({ id: p.id, patch }))
}

const WHOLE_UNITS = new Set(['g', 'ml'])
const STEP = 0.25

function scaled(qty: number, ratio: number, unit: string | null): number {
  const v = qty * ratio
  if (unit && WHOLE_UNITS.has(unit)) return Math.max(1, Math.round(v))
  return Math.max(STEP, Math.round(v / STEP) * STEP)
}

/**
 * A part bought as a substitute, in the substitute's amount: the ratio applies to the units a source gives it for
 * (a count with no unit is pieces), and an amount in any other unit cannot be converted, so it is left out.
 */
export function convertedPart(p: ListItem, amount: Amount | null): ListItem {
  if (!amount || amount.ratio == null || p.amount_text === OPTIONAL_AMOUNT) return p
  const unit = p.unit ?? 'stk'
  if (p.amount_text !== null || p.qty === null || !(amount.from_units ?? []).includes(unit)) return { ...p, qty: null, unit: null, amount_text: null }
  return { ...p, key: p.merged_into_key ?? p.key, qty: scaled(p.qty, amount.ratio, amount.to_unit ?? p.unit), unit: amount.to_unit ?? p.unit }
}

function amountOf(p: ListItem, subs: Map<string, Substitute[]>): Amount | null {
  if (!p.merged_into_key || !p.key) return null
  return subs.get(p.key)?.find((s) => substituteKey(s) === p.merged_into_key && s.ratio != null) ?? null
}

/** The line's total as it is bought, with swapped parts in the substitute's amount. */
export function boughtTotal(row: Row, subs: Map<string, Substitute[]>): string {
  if (!row.parts.some((p) => amountOf(p, subs))) return rowTotal(row)
  return rowTotal({ ...row, parts: row.parts.map((p) => convertedPart(p, amountOf(p, subs))) })
}

/** The amount the line is bought in once swapped to `choice`. */
export function swapTotal(row: Row, choice: SwapOption): string {
  const patched = row.parts.filter((p) => p.checked_at === null).map((p) => ({ ...p, ...(choice.original ? { merged_into_key: null, merged_into_name: null } : { merged_into_key: choice.key, merged_into_name: choice.name }) }))
  return rowTotal({ ...row, parts: patched.map((p) => convertedPart(p, choice.original ? null : choice.amount)) })
}
