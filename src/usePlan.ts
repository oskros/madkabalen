import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import type { Plan, PlanStatus } from './api'
import { moved } from './reorder'
import { fillPlan, pickSide, replaceHidden, reshuffleDay, reshufflePart, resize, settingsRepairs, wantsSide, weekDiets, type Repairs } from './planner'
import { hiddenParts } from './hidden'
import { isoWeek } from './week'
import { withDates } from './dates'
import { supabase } from './supabase'
import type { Pools, Recipe, Settings, Slot } from './types'

export function usePlan(householdId: string, week: string, householdAvoid: string[] = [], sourcesKey = '') {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadedWeek, setLoadedWeek] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [swapped, setSwapped] = useState<Set<number>>(new Set())
  const pools = useRef<{ key: string; pools: Pools } | null>(null)
  const avoidKey = householdAvoid.join('|')
  const seen = useRef<Set<string>>(new Set())
  const lastSave = useRef(0)
  const currentWeek = useRef(week)
  currentWeek.current = week

  const getPools = useCallback(async (settings: Settings, fresh = false) => {
    const key = JSON.stringify([settings, avoidKey, sourcesKey])
    if (!fresh && pools.current?.key === key) return pools.current.pools
    const p = await api.loadPools(settings, fresh ? [...seen.current] : [])
    pools.current = { key, pools: p }
    return p
  }, [avoidKey, sourcesKey])

  const persist = useCallback(
    async (next: Plan) => {
      if (next.week !== currentWeek.current) return
      next = { ...next, slots: withDates(next.week, next.slots) }
      setPlan(next)
      lastSave.current = Date.now()
      const id = await api.savePlan(householdId, next)
      if (!next.id) setPlan((p) => (p && p.week === next.week ? { ...p, id } : p))
    },
    [householdId],
  )

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  const markSwapped = (days: number[]) => {
    setSwapped(new Set(days))
    setTimeout(() => setSwapped(new Set()), 500)
  }

  const remember = (slots: Slot[]) => {
    for (const s of slots) {
      if (s.main) seen.current.add(s.main.id)
      if (s.side) seen.current.add(s.side.id)
    }
  }

  const generate = useCallback(
    async (base: Plan, settings: Settings, repairs?: Repairs) => {
      const sized = resize(base.slots, settings.days)
      const start = repairs ? sized.map((s) => ({ ...s, locked: s.locked || (Boolean(s.main) && !repairs.mains.has(s.day)) })) : sized
      let p = await getPools(settings)
      const skip = new Set(seen.current)
      let slots = fillPlan(start, p, settings, skip)
      if (slots.some((s) => !s.main)) {
        p = await getPools(settings, true)
        slots = fillPlan(start, p, settings, skip)
      }
      for (const day of repairs?.sides ?? []) {
        const i = slots.findIndex((s) => s.day === day)
        const main = slots[i]?.main
        if (!main) continue
        const others = slots.map((s, j) => (j === i ? { ...s, side: null } : s))
        slots = others.map((s, j) => (j === i ? { ...s, side: pickSide(p, day, others, main, skip, true, weekDiets(others, settings).get(day)) } : s))
      }
      remember(slots)
      markSwapped([...start.filter((s) => !s.locked).map((s) => s.day), ...(repairs?.sides ?? [])])
      slots = slots.map((s, i) => ({ ...s, locked: sized[i].locked }))
      await persist({ ...base, settings, slots })
    },
    [getPools, persist],
  )

  const load = useCallback(async () => {
    const loaded = await api.loadPlan(week)
    if (week !== currentWeek.current) return
    remember(loaded.slots)
    setPlan(loaded.slots.length > 0 ? loaded : null)
    setLoadedWeek(week)
  }, [week])

  const create = (settings: Settings) =>
    run(async () => {
      if (week < isoWeek()) return
      const base: Plan = { id: null, week, status: 'draft', settings, slots: [] }
      await generate(base, settings)
    })

  useEffect(() => {
    setPlan(null)
    seen.current = new Set()
    setError(null)
    load().catch((e) => {
      if (week !== currentWeek.current) return
      setError(e instanceof Error ? e.message : String(e))
      setLoadedWeek(week)
    })
  }, [load, week])

  useEffect(() => {
    if (!plan?.id) return
    const reloadIfRemote = () => {
      if (Date.now() - lastSave.current > 2000)
        api.loadPlan(week).then((p) => week === currentWeek.current && setPlan(p)).catch(() => {})
    }
    const channel = supabase
      .channel(`plan-${plan.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plan_slots', filter: `household_id=eq.${householdId}` }, reloadIfRemote)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'plans', filter: `id=eq.${plan.id}` }, reloadIfRemote)
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [plan?.id, week, householdId])

  const shuffleRest = () => plan && run(() => generate(plan, plan.settings))

  const changeSettings = (settings: Settings) =>
    plan &&
    run(async () => {
      const added = settings.avoid.filter((a) => !plan.settings.avoid.includes(a))
      const ids = plan.slots.flatMap((s) => [s.main?.id, s.side?.id]).filter((x): x is string => Boolean(x))
      const hits = added.length && ids.length ? await api.avoidHits(ids, added) : new Set<string>()
      await generate(plan, settings, settingsRepairs(plan.slots, plan.settings, settings, hits))
    })

  const shuffle = (day: number) =>
    plan &&
    run(async () => {
      let p = await getPools(plan.settings)
      let slots = reshuffleDay(plan.slots, day, p, plan.settings, seen.current)
      if (!slots.find((s) => s.day === day)?.main) {
        p = await getPools(plan.settings, true)
        slots = reshuffleDay(plan.slots, day, p, plan.settings, seen.current)
      }
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })

  const shufflePart = (day: number, part: 'main' | 'side') =>
    plan &&
    run(async () => {
      let p = await getPools(plan.settings)
      let slots = reshufflePart(plan.slots, day, part, p, plan.settings, seen.current)
      if (slots === plan.slots) {
        p = await getPools(plan.settings, true)
        slots = reshufflePart(plan.slots, day, part, p, plan.settings, seen.current)
      }
      const hadSide = Boolean(plan.slots.find((s) => s.day === day)?.side)
      if (slots === plan.slots) throw new Error(part === 'main' ? 'Fandt ikke en anden ret.' : hadSide ? 'Fandt ikke noget andet tilbehør.' : 'Fandt ikke noget tilbehør.')
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })

  const swapHidden = (only?: { day: number; part: 'main' | 'side' }) =>
    plan &&
    run(async () => {
      let p = await getPools(plan.settings)
      let slots = replaceHidden(plan.slots, p, plan.settings, seen.current, only)
      if (slots === plan.slots || (!only && hiddenParts(slots).length > 0)) {
        p = await getPools(plan.settings, true)
        slots = replaceHidden(slots, p, plan.settings, seen.current, only)
      }
      if (slots === plan.slots) throw new Error('Fandt ikke en anden ret.')
      remember(slots)
      markSwapped(only ? [only.day] : hiddenParts(plan.slots).map((h) => h.day))
      await persist({ ...plan, slots })
    })

  const removeSide = (day: number) =>
    plan && run(() => persist({ ...plan, slots: plan.slots.map((s) => (s.day === day ? { ...s, side: null } : s)) }))

  const moveDay = (from: number, to: number) => {
    if (!plan) return
    const contents = moved(plan.slots.map(({ main, side, locked }) => ({ main, side, locked })), from, to)
    const slots = plan.slots.map((s, i) => ({ ...contents[i], day: s.day, date: s.date }))
    markSwapped(slots.filter((s, i) => s.main?.id !== plan.slots[i].main?.id).map((s) => s.day))
    return run(() => persist({ ...plan, slots }))
  }

  const toggleLock = (day: number) =>
    plan && run(() => persist({ ...plan, slots: plan.slots.map((s) => (s.day === day ? { ...s, locked: !s.locked } : s)) }))

  const setMain = (day: number, recipe: Recipe) =>
    plan &&
    run(async () => {
      const p = await getPools(plan.settings)
      const slots = plan.slots.map((s) => (s.day === day ? { ...s, main: recipe, side: null, locked: true } : s))
      const slot = slots.find((s) => s.day === day)!
      if (wantsSide(recipe, plan.settings)) slot.side = pickSide(p, day, slots, recipe, seen.current, true, weekDiets(slots, plan.settings).get(day))
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })

  const remove = () =>
    plan?.id &&
    run(async () => {
      lastSave.current = Date.now()
      await api.deletePlan(plan.id!)
      setPlan(null)
    })

  const setStatus = (status: PlanStatus) => plan && run(() => persist({ ...plan, status }))

  const afterChat = async (changedDays: number[]) => {
    if (changedDays.length === 0) return
    lastSave.current = Date.now()
    const loaded = await api.loadPlan(week)
    if (week !== currentWeek.current) return
    const needsSide = loaded.slots.filter((s) => changedDays.includes(s.day) && s.main && wantsSide(s.main, loaded.settings) && !s.side)
    if (needsSide.length > 0) {
      const p = await getPools(loaded.settings)
      const slots = loaded.slots.map((s) => ({ ...s }))
      const diets = weekDiets(slots, loaded.settings)
      for (const s of slots) {
        if (needsSide.some((n) => n.day === s.day)) s.side = pickSide(p, s.day, slots, s.main!, seen.current, true, diets.get(s.day))
      }
      remember(slots)
      await persist({ ...loaded, slots })
    } else {
      remember(loaded.slots)
      setPlan(loaded)
    }
    markSwapped(changedDays)
  }

  const putBack = (day: number, part: 'main' | 'side', recipeId: string) =>
    plan &&
    run(async () => {
      const recipe = (await api.recipeCards([recipeId])).get(recipeId)
      if (!recipe) throw new Error('Fandt ikke den gamle ret.')
      const slots = plan.slots.map((s) => (s.day === day ? { ...s, [part]: recipe } : s))
      if (part === 'main') {
        const slot = slots.find((s) => s.day === day)!
        slot.side = wantsSide(recipe, plan.settings)
          ? pickSide(await getPools(plan.settings), day, slots, recipe, seen.current, true, weekDiets(slots, plan.settings).get(day))
          : null
      }
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })

  const current = plan && plan.week === week ? plan : null
  return { plan: current, loading: loadedWeek !== week, busy, error, swapped, shuffle, shuffleRest, toggleLock, setMain, shufflePart, removeSide, moveDay, swapHidden, create, remove, changeSettings, setStatus, afterChat, putBack, reload: () => run(load) }
}
