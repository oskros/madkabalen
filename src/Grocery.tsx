import { useEffect, useMemo, useReducer, useState } from 'react'
import * as api from './api'
import type { Plan } from './api'
import { buildList } from './grocery'
import { freezerMeat, frozenKeys, thawNames } from './frozen'
import { createGroceryCache } from './groceryCache'
import { withoutHidden } from './hidden'
import type { Recipe } from './types'
import { displayName } from './recipeText'

const cache = createGroceryCache(api.groceryLines)

export function useGrocery(plan: Plan | null, servings: number, people: number, frozenFish: boolean) {
  const planId = plan?.id ?? null
  const slotKey = plan?.slots.map((s) => `${s.main?.id}/${s.side?.id}`).join(',') ?? ''
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => cache.subscribe(rerender), [])

  useEffect(() => {
    setError(null)
    if (planId) cache.refresh(planId, slotKey).catch((e) => setError(e.message))
  }, [planId, slotKey])

  const allLines = planId ? cache.peek(planId, slotKey) : null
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

  const meat = useMemo(() => items.filter((i) => freezerMeat(i.key, i.category)).map((i) => ({ key: i.key, name: i.name })), [items])
  const freezerKey = (plan?.freezer ?? []).join('|')
  const freezer = useMemo(() => new Set(meat.filter((m) => plan?.freezer?.includes(m.key)).map((m) => m.key)), [meat, freezerKey])

  const frozen = useMemo(() => {
    if (!lines || !plan) return { keys: new Set<string>(), thaw: new Map<string, string[]>() }
    const names = new Map(plan.slots.flatMap((s) => [s.main, s.side]).filter((r): r is Recipe => r !== null).map((r) => [r.id, r.name]))
    const dish = (id: string) => names.get(id) ?? ''
    const keys = frozenFish ? frozenKeys(lines, dish) : new Set<string>()
    return { keys, thaw: thawNames(lines.map((l) => ({ ...l, label: l.list_name })), dish, frozenFish, freezer) }
  }, [frozenFish, lines, plan, freezer])

  return { loaded: lines !== null, items, dishOf, frozen: frozen.keys, thaw: frozen.thaw, meat, freezer, error }
}
