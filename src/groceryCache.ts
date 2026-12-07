import type { GroceryLine } from './api'

export function createGroceryCache(load: (planId: string) => Promise<GroceryLine[]>) {
  const lines = new Map<string, GroceryLine[]>()
  const latest = new Map<string, GroceryLine[]>()
  const pending = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()
  const key = (planId: string, dinnersKey: string) => `${planId}|${dinnersKey}`

  return {
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },

    peek(planId: string, dinnersKey: string): GroceryLine[] | null {
      return lines.get(key(planId, dinnersKey)) ?? latest.get(planId) ?? null
    },

    refresh(planId: string, dinnersKey: string): Promise<void> {
      const k = key(planId, dinnersKey)
      const running = pending.get(k)
      if (running) return running
      const p = load(planId)
        .then((l) => {
          lines.set(k, l)
          latest.set(planId, l)
          listeners.forEach((fn) => fn())
        })
        .finally(() => pending.delete(k))
      pending.set(k, p)
      return p
    },
  }
}
