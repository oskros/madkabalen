import { useSyncExternalStore } from 'react'
import type { ShopFacts } from '../supabase/functions/_shared/listKey'

export type { ShopFacts } from '../supabase/functions/_shared/listKey'
export type ShopFactsRow = ShopFacts & { name: string }

let facts = new Map<string, ShopFacts>()
let rows: ShopFactsRow[] | null = null
const listeners = new Set<() => void>()

export function setShopFacts(next: ShopFactsRow[]) {
  rows = next
  facts = new Map(next.map(({ name, ...f }) => [name, f]))
  listeners.forEach((l) => l())
}

/** The shopping facts of a list key, once loaded; null for an item none apply to. */
export const factsOf = (key: string): ShopFacts | null => facts.get(key) ?? null

export const shopFactsRows = (): ShopFactsRow[] | null => rows

/** The kinds bought as one under a substitute group's key, from the one covering most down. */
export function substituteMembers(key: string): string[] {
  const head = factsOf(key)?.buy_as ?? key
  return (rows ?? [])
    .filter((r) => r.substitute_rank !== null && (r.buy_as ?? r.name) === head)
    .sort((a, b) => b.substitute_rank! - a.substitute_rank!)
    .map((r) => r.name)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Whether the facts have loaded; re-renders once they do. */
export function useShopFacts(): boolean {
  return useSyncExternalStore(subscribe, () => rows !== null)
}
