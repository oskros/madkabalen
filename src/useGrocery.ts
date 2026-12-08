import { useEffect, useMemo, useReducer } from 'react'
import * as api from './api'
import type { Plan } from './api'
import { buildList } from './grocery'
import { isFreezable, frozenKeys, thawNames } from './frozen'
import { createGroceryCache, linesMatch } from './groceryCache'
import { withoutRetired } from './retired'
import type { Recipe } from './types'
import { displayName } from './recipeText'

const cache = createGroceryCache(api.groceryLines)

export function useGrocery(plan: Plan, servings: number, people: number, frozenFish: boolean) {
  const planId = plan.id ?? null
  const dinnersKey = plan.dinners.map((s) => `${s.main?.id}/${s.side?.id}`).join(',')
  const [, rerender] = useReducer((n: number) => n + 1, 0)

  useEffect(() => cache.subscribe(rerender), [])

  useEffect(() => {
    const recipes = plan.dinners.flatMap((s) => [s.main, s.side]).filter((r): r is Recipe => r !== null)
    if (planId) cache.refresh(planId, dinnersKey, (l) => linesMatch(l, recipes)).catch(() => {})
  }, [planId, dinnersKey])

  const allLines = planId ? cache.peek(planId, dinnersKey) : null
  const current = planId ? cache.current(planId, dinnersKey) !== null : false
  const lines = useMemo(() => (allLines ? withoutRetired(allLines, plan.dinners) : allLines), [allLines, plan])

  const items = useMemo(() => {
    if (!lines) return []
    const dayOf = new Map<string, number>()
    for (const s of plan.dinners) for (const r of [s.main, s.side]) if (r && !r.hidden && !dayOf.has(r.id)) dayOf.set(r.id, s.day)
    return buildList(lines, servings, dayOf, people)
  }, [lines, plan, servings, people])

  const dishOf = useMemo(() => {
    const names = new Map<number, string>()
    for (const s of plan.dinners) {
      const main = [s.main, s.side].find((r): r is Recipe => r !== null && !r.hidden)
      if (main) names.set(s.day, displayName(main.name))
    }
    return names
  }, [plan])

  const freezable = useMemo(() => items.filter((i) => isFreezable(i.key, i.category)).map((i) => ({ key: i.key, name: i.name })), [items])
  const freezerKey = (plan.freezer ?? []).join('|')
  const freezer = useMemo(() => new Set(freezable.filter((m) => plan.freezer?.includes(m.key)).map((m) => m.key)), [freezable, freezerKey])

  const frozen = useMemo(() => {
    if (!lines) return { keys: new Set<string>(), thaw: new Map<string, string[]>() }
    const names = new Map(plan.dinners.flatMap((s) => [s.main, s.side]).filter((r): r is Recipe => r !== null).map((r) => [r.id, r.name]))
    const dish = (id: string) => names.get(id) ?? ''
    const keys = frozenFish ? frozenKeys(lines, dish) : new Set<string>()
    return { keys, thaw: thawNames(lines.map((l) => ({ ...l, label: l.list_name })), dish, frozenFish, freezer) }
  }, [frozenFish, lines, plan, freezer])

  return { loaded: lines !== null, current, items, dishOf, frozen: frozen.keys, thaw: frozen.thaw, freezable, freezer }
}
