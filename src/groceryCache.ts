import type { GroceryLine } from './api'

export function createGroceryCache(load: (planId: string) => Promise<GroceryLine[]>) {
  const lines = new Map<string, GroceryLine[]>()
  const latest = new Map<string, GroceryLine[]>()
  const pending = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()
  const key = (planId: string, slotKey: string) => `${planId}|${slotKey}`

  return {
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },

    peek(planId: string, slotKey: string): GroceryLine[] | null {
      return lines.get(key(planId, slotKey)) ?? latest.get(planId) ?? null
    },

    refresh(planId: string, slotKey: string): Promise<void> {
      const k = key(planId, slotKey)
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
