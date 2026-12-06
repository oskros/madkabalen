import { useEffect, useMemo, useReducer, useState } from 'react'
import * as api from './api'
import type { Plan } from './api'
import { buildList } from './grocery'
import { frozenKeys, thawRecipes } from './frozen'
import { createGroceryCache } from './groceryCache'
import { withoutHidden } from './hidden'
import type { Recipe } from './types'
import { displayName } from './recipeText'

const cache = createGroceryCache({ lines: api.groceryLines, checks: async () => new Set<string>() })

export function useGrocery(plan: Plan | null, servings: number, people: number, frozenFish = false) {
  const planId = plan?.id ?? null
  const slotKey = plan?.slots.map((s) => `${s.main?.id}/${s.side?.id}`).join(',') ?? ''
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => cache.subscribe(rerender), [])

  useEffect(() => {
    setError(null)
    if (planId) cache.refresh(planId, slotKey).catch((e) => setError(e.message))
  }, [planId, slotKey])

  const data = planId ? cache.peek(planId, slotKey) : null
  const allLines = data?.lines ?? null
  const lines = useMemo(() => (allLines && plan ? withoutHidden(allLines, plan.slots) : allLines), [allLines, plan])

  const items = useMemo(() => {
    if (!lines || !plan) return []
    const dayOf = new Map<string, number>()
    for (const s of plan.slots) for (const r of [s.main, s.side]) if (r && !r.hidden && !dayOf.has(r.id)) dayOf.set(r.id, s.day)
    return buildList(lines, servings, dayOf, people)
  }, [lines, plan, servings, people])

  const dishOf = useMemo(() => {
    const names = new Map<number, string>()
    for (const s of plan?.slots ?? []) {
      const main = [s.main, s.side].find((r): r is Recipe => r !== null && !r.hidden)
      if (main) names.set(s.day, displayName(main.name))
    }
    return names
  }, [plan])

  const frozen = useMemo(() => {
    if (!frozenFish || !lines || !plan) return { keys: new Set<string>(), thaw: new Set<string>() }
    const names = new Map(plan.slots.flatMap((s) => [s.main, s.side]).filter((r): r is Recipe => r !== null).map((r) => [r.id, r.name]))
    const keys = frozenKeys(lines, (id) => names.get(id) ?? '')
    return { keys, thaw: thawRecipes(lines, keys) }
  }, [frozenFish, lines, plan])

  return { loaded: lines !== null, items, dishOf, frozen: frozen.keys, thaw: frozen.thaw, error }
}
