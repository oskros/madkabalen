import type { GroceryLine } from './api'
import type { Recipe } from './types'

const RETRY_MS = [500, 1000, 2000, 4000, 8000]

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Whether the lines are for exactly these recipes. A recipe known to have no ingredients has no lines. */
export function linesMatch(lines: GroceryLine[], recipes: Pick<Recipe, 'id' | 'ingredient_names'>[]): boolean {
  const ids = new Set(recipes.map((r) => r.id))
  const got = new Set(lines.map((l) => l.recipe_id))
  return [...got].every((id) => ids.has(id)) && recipes.every((r) => got.has(r.id) || r.ingredient_names?.length === 0)
}

export function createGroceryCache(load: (planId: string) => Promise<GroceryLine[]>, retryMs: number[] = RETRY_MS) {
  const lines = new Map<string, GroceryLine[]>()
  const latest = new Map<string, GroceryLine[]>()
  const pending = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()
  const key = (planId: string, dinnersKey: string) => `${planId}|${dinnersKey}`
  const notify = () => listeners.forEach((fn) => fn())

  return {
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },

    /** Lines for this version of the plan, or the plan's last lines while they load. */
    peek(planId: string, dinnersKey: string): GroceryLine[] | null {
      return lines.get(key(planId, dinnersKey)) ?? latest.get(planId) ?? null
    },

    /** Lines for this version of the plan only. */
    current(planId: string, dinnersKey: string): GroceryLine[] | null {
      return lines.get(key(planId, dinnersKey)) ?? null
    },

    /** The saved plan can trail the one on screen, so lines that do not match it are loaded again a few times before they are taken. */
    refresh(planId: string, dinnersKey: string, matches: (l: GroceryLine[]) => boolean = () => true): Promise<void> {
      const k = key(planId, dinnersKey)
      const running = pending.get(k)
      if (running) return running
      const attempt = async () => {
        for (let i = 0; ; i++) {
          const l = await load(planId)
          latest.set(planId, l)
          const ok = i >= retryMs.length || matches(l)
          if (ok) lines.set(k, l)
          notify()
          if (ok) return
          await wait(retryMs[i])
        }
      }
      const p = attempt().finally(() => pending.delete(k))
      pending.set(k, p)
      return p
    },
  }
}
