import { useEffect, useMemo, useReducer } from 'react'
import * as api from './api'
import type { Plan } from './api'
import { buildList } from './grocery'
import { loadLeadWords, useLeadWords } from './leadWords'
import { isFreezable, frozenKeys, thawNames } from './frozen'
import { createGroceryCache, linesMatch } from './groceryCache'
import { withoutRetired } from './retired'
import type { Recipe } from './types'
import { dishNames, recipeDays } from './planFeed'
import { fromDayNo } from './dates'

const cache = createGroceryCache(async (planId) => (await Promise.all([api.groceryLines(planId), loadLeadWords()]))[0])

export function useGrocery(plan: Plan, servings: number, people: number, frozenFish: boolean) {
  const planId = plan.id ?? null
  const dinnersKey = plan.dinners.map((s) => `${s.main?.id}/${s.side?.id}/${s.staple?.id}/${s.topping?.id}/${s.addonAdded ? s.addonId : ''}`).join(',')
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const leads = useLeadWords()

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
    return buildList(lines, servings, recipeDays(plan.dinners), people, leads)
  }, [lines, plan, servings, people, leads])

  const dishOf = useMemo(() => dishNames(plan.dinners), [plan])

  const freezable = useMemo(() => items.filter((i) => isFreezable(i.facts, i.category)).map((i) => ({ key: i.key, name: i.name, date: i.days.length ? fromDayNo(Math.min(...i.days)) : undefined })), [items])
  const freezerKey = (plan.freezer ?? []).join('|')
  const freezer = useMemo(() => new Set(freezable.filter((m) => plan.freezer?.includes(m.key)).map((m) => m.key)), [freezable, freezerKey])

  const frozen = useMemo(() => {
    if (!lines) return { keys: new Set<string>(), thaw: new Map<string, string[]>() }
    const names = new Map(plan.dinners.flatMap((s) => [s.main, s.side]).filter((r): r is Recipe => r !== null).map((r) => [r.id, r.name]))
    const dish = (id: string) => names.get(id) ?? ''
    const fish = lines.map((l) => ({ ...l, sold_frozen: l.shop?.sold_frozen, label: l.list_name }))
    const keys = frozenFish ? frozenKeys(fish, dish) : new Set<string>()
    return { keys, thaw: thawNames(fish, dish, frozenFish, freezer) }
  }, [frozenFish, lines, plan, freezer])

  return { loaded: lines !== null, current, items, dishOf, frozen: frozen.keys, thaw: frozen.thaw, freezable, freezer }
}
