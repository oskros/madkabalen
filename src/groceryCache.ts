import type { GroceryLine } from './api'

export type GroceryData = { lines: GroceryLine[]; checked: Set<string> }

type Loader = {
  lines: (planId: string) => Promise<GroceryLine[]>
  checks: (planId: string) => Promise<Set<string>>
}

export function createGroceryCache(load: Loader) {
  const lines = new Map<string, GroceryLine[]>()
  const latest = new Map<string, GroceryLine[]>()
  const checks = new Map<string, Set<string>>()
  const edits = new Map<string, number>()
  const pending = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((l) => l())
  const key = (planId: string, slotKey: string) => `${planId}|${slotKey}`

  const storeChecks = (planId: string, fetched: Set<string>, editsAtStart: number) => {
    if ((edits.get(planId) ?? 0) === editsAtStart) checks.set(planId, fetched)
  }

  return {
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },

    peek(planId: string, slotKey: string): GroceryData | null {
      const l = lines.get(key(planId, slotKey)) ?? latest.get(planId)
      return l ? { lines: l, checked: checks.get(planId) ?? new Set() } : null
    },

    refresh(planId: string, slotKey: string): Promise<void> {
      const k = key(planId, slotKey)
      const running = pending.get(k)
      if (running) return running
      const editsAtStart = edits.get(planId) ?? 0
      const p = Promise.all([load.lines(planId), load.checks(planId)])
        .then(([l, c]) => {
          lines.set(k, l)
          latest.set(planId, l)
          storeChecks(planId, c, editsAtStart)
          notify()
        })
        .finally(() => pending.delete(k))
      pending.set(k, p)
      return p
    },

    async refreshChecks(planId: string) {
      const editsAtStart = edits.get(planId) ?? 0
      storeChecks(planId, await load.checks(planId), editsAtStart)
      notify()
    },

    setChecked(planId: string, item: string, on: boolean) {
      const next = new Set(checks.get(planId) ?? [])
      if (on) next.add(item)
      else next.delete(item)
      checks.set(planId, next)
      edits.set(planId, (edits.get(planId) ?? 0) + 1)
      notify()
    },
  }
}

export type GroceryCache = ReturnType<typeof createGroceryCache>
