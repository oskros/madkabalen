import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import { forDiet, type FoodGroup } from './diet'
import type { Plan, PlanStatus } from './api'
import * as adjust from './adjust'
import { fillPlan, pickSide, planDiets, replaceHidden, reshuffleDay, reshufflePart, setDates, settingsRepairs, wantsSide, type Repairs } from './planner'
import { hiddenParts } from './hidden'
import { addDays, dayNo, fromDayNo, today as todayIn } from './dates'
import { contextFor, sortPlans, sortSlots } from './plans'
import { supabase } from './supabase'
import type { Pools, Recipe, Settings, Slot } from './types'

const contextDays = 14

export function usePlans(householdId: string, householdRules: string[] = [], sourcesKey = '', groups: FoodGroup[] = []) {
  const [plans, setPlans] = useState<Plan[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [swapped, setSwapped] = useState<Set<number>>(new Set())
  const pools = useRef<{ key: string; pools: Pools } | null>(null)
  const avoidKey = householdRules.join('|')
  const seen = useRef<Set<string>>(new Set())
  const lastSave = useRef(0)
  const plansRef = useRef(plans)
  plansRef.current = plans

  const getPools = useCallback(async (settings: Settings, fresh = false) => {
    const key = JSON.stringify([settings, avoidKey, sourcesKey])
    if (!fresh && pools.current?.key === key) return pools.current.pools
    const p = await api.loadPools(settings, fresh ? [...seen.current] : [])
    pools.current = { key, pools: p }
    return p
  }, [avoidKey, sourcesKey])

  const remember = (slots: Slot[]) => {
    for (const s of slots) {
      if (s.main) seen.current.add(s.main.id)
      if (s.side) seen.current.add(s.side.id)
    }
  }

  const load = useCallback(async () => {
    const loadedPlans = sortPlans(await api.loadPlans(addDays(todayIn(), -contextDays))).map((p) => ({ ...p, settings: forDiet(p.settings, groups) }))
    for (const p of loadedPlans) remember(p.slots)
    plansRef.current = loadedPlans
    setPlans(loadedPlans)
    setLoaded(true)
  }, [groups.join('|')])

  useEffect(() => {
    load().catch((e) => {
      setError(e instanceof Error ? e.message : String(e))
      setLoaded(true)
    })
  }, [load])

  useEffect(() => {
    const reloadIfRemote = () => {
      if (Date.now() - lastSave.current > 2000) load().catch(() => {})
    }
    const channel = supabase
      .channel(`plans-${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plan_slots', filter: `household_id=eq.${householdId}` }, reloadIfRemote)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'plans', filter: `household_id=eq.${householdId}` }, reloadIfRemote)
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [householdId, load])

  const persist = useCallback(async (next: Plan, replace: string[] = []) => {
    const slots = sortSlots(next.slots)
    next = { ...next, slots, settings: { ...next.settings, days: slots.length } }
    const optimistic = next.id ? plansRef.current.map((p) => (p.id === next.id ? next : p)) : [...plansRef.current, next]
    plansRef.current = sortPlans(optimistic)
    setPlans(plansRef.current)
    lastSave.current = Date.now()
    try {
      const id = await api.savePlan(next, replace)
      lastSave.current = Date.now()
      if (replace.length || !id || !next.id) await load()
    } catch (e) {
      await load().catch(() => {})
      throw e
    }
  }, [load])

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

  const planOf = (day: number) => plansRef.current.find((p) => p.slots.some((s) => s.day === day)) ?? null
  const byId = (id: string) => plansRef.current.find((p) => p.id === id) ?? null
  const around = (plan: Plan) => contextFor(plansRef.current, plan.slots.map((s) => s.date), plan.id)
  const isPastDay = (day: number) => day < dayNo(todayIn())

  /** Past dinners stay as they were: they are only ever rated or removed. */
  const keepPast = (slots: Slot[]) => slots.map((s) => (isPastDay(s.day) && !s.locked ? { ...s, locked: true } : s))

  const generate = useCallback(
    async (base: Plan, settings: Settings, repairs?: Repairs, replace: string[] = []) => {
      settings = { ...settings, days: base.slots.length }
      const sorted = sortSlots(base.slots)
      const kept = keepPast(repairs ? sorted.map((s) => ({ ...s, locked: s.locked || (Boolean(s.main) && !repairs.mains.has(s.day)) })) : sorted)
      const context = contextFor(plansRef.current, sorted.map((s) => s.date), base.id, replace)
      let p = await getPools(settings)
      const skip = new Set(seen.current)
      let slots = fillPlan(kept, p, settings, skip, context)
      if (slots.some((s) => !s.main)) {
        p = await getPools(settings, true)
        slots = fillPlan(kept, p, settings, skip, context)
      }
      for (const day of repairs?.sides ?? []) {
        const i = slots.findIndex((s) => s.day === day)
        const main = slots[i]?.main
        if (!main || isPastDay(day)) continue
        const others = slots.map((s, j) => (j === i ? { ...s, side: null } : s))
        slots = others.map((s, j) => (j === i ? { ...s, side: pickSide(p, day, [...others, ...context], main, skip, true, planDiets(others, settings).get(day)) } : s))
      }
      remember(slots)
      markSwapped([...kept.filter((s) => !s.locked).map((s) => s.day), ...(repairs?.sides ?? [])])
      slots = slots.map((s, i) => ({ ...s, locked: sorted[i].locked }))
      await persist({ ...base, settings, slots }, replace)
    },
    [getPools, persist],
  )

  const create = (dates: string[], settings: Settings, replace: string[] = []) =>
    run(async () => {
      const upcoming = dates.filter((d) => d >= todayIn())
      if (!upcoming.length) return
      const base: Plan = { id: null, status: 'draft', settings, slots: setDates([], upcoming.map(dayNo)) }
      await generate(base, settings, undefined, replace)
    })

  const shuffleRest = (planId: string) => {
    const plan = byId(planId)
    return plan && run(() => generate(plan, plan.settings))
  }

  const changeSettings = (planId: string, settings: Settings) => {
    const plan = byId(planId)
    return plan && run(async () => {
      const added = settings.avoid.filter((a) => !plan.settings.avoid.includes(a))
      const ids = plan.slots.flatMap((s) => [s.main?.id, s.side?.id]).filter((x): x is string => Boolean(x))
      const hits = added.length && ids.length ? await api.avoidHits(ids, added) : new Set<string>()
      const next = { ...settings, days: plan.slots.length }
      await generate(plan, next, settingsRepairs(plan.slots, plan.settings, next, hits))
    })
  }

  const shuffle = (day: number) => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(async () => {
      const context = around(plan)
      let p = await getPools(plan.settings)
      let slots = reshuffleDay(plan.slots, day, p, plan.settings, seen.current, context)
      if (!slots.find((s) => s.day === day)?.main) {
        p = await getPools(plan.settings, true)
        slots = reshuffleDay(plan.slots, day, p, plan.settings, seen.current, context)
      }
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })
  }

  const shufflePart = (day: number, part: 'main' | 'side') => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(async () => {
      const context = around(plan)
      let p = await getPools(plan.settings)
      let slots = reshufflePart(plan.slots, day, part, p, plan.settings, seen.current, context)
      if (slots === plan.slots) {
        p = await getPools(plan.settings, true)
        slots = reshufflePart(plan.slots, day, part, p, plan.settings, seen.current, context)
      }
      const hadSide = Boolean(plan.slots.find((s) => s.day === day)?.side)
      if (slots === plan.slots) throw new Error(part === 'main' ? 'Fandt ikke en anden ret.' : hadSide ? 'Fandt ikke noget andet tilbehør.' : 'Fandt ikke noget tilbehør.')
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })
  }

  const swapHidden = (planId: string, only?: { day: number; part: 'main' | 'side' }) => {
    const plan = byId(planId)
    return plan && run(async () => {
      const context = around(plan)
      const upcoming = (s: Slot[]) => hiddenParts(s).filter((h) => !isPastDay(h.day))
      const open = plan.slots.filter((s) => !isPastDay(s.day))
      const done = plan.slots.filter((s) => isPastDay(s.day))
      let p = await getPools(plan.settings)
      let slots = replaceHidden(open, p, plan.settings, seen.current, only, [...done, ...context])
      if (slots === open || (!only && upcoming(slots).length > 0)) {
        p = await getPools(plan.settings, true)
        slots = replaceHidden(slots, p, plan.settings, seen.current, only, [...done, ...context])
      }
      if (slots === open) throw new Error('Fandt ikke en anden ret.')
      remember(slots)
      markSwapped(only ? [only.day] : upcoming(plan.slots).map((h) => h.day))
      await persist({ ...plan, slots: [...done, ...slots] })
    })
  }

  const removeSide = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, slots: plan.slots.map((s) => (s.day === day ? { ...s, side: null } : s)) }))
  }

  const removeDinner = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, slots: adjust.removeDinner(plan, plan.slots.find((s) => s.day === day)!.date) }))
  }

  const applyAdjusted = (plan: Plan, r: adjust.Adjusted): string | null => {
    if ('refused' in r) return r.refused
    const slots = r.slots
    run(async () => {
      if (slots.some((s) => !s.main && !isPastDay(s.day))) await generate({ ...plan, slots }, plan.settings, { mains: new Set(), sides: new Set() })
      else {
        markSwapped(r.moved)
        await persist({ ...plan, slots })
      }
    })
    return null
  }

  const moveDinner = (day: number, to: string) => {
    const plan = planOf(day)
    if (!plan) return null
    return applyAdjusted(plan, adjust.moveDinner(plansRef.current, plan, fromDayNo(day), to, todayIn()))
  }

  const reorderDinner = (day: number, to: string) => {
    const plan = planOf(day)
    if (!plan) return null
    return applyAdjusted(plan, adjust.reorderDinners(plansRef.current, plan, fromDayNo(day), to, todayIn()))
  }

  const pushDay = (day: number) => {
    const plan = planOf(day)
    if (!plan) return null
    return applyAdjusted(plan, adjust.pushDay(plansRef.current, plan, fromDayNo(day), todayIn()))
  }

  const closeGap = (planId: string, date: string) => {
    const plan = byId(planId)
    if (!plan) return null
    return applyAdjusted(plan, adjust.closeGap(plan, date, todayIn()))
  }

  const addDinner = (date: string) => {
    const plan = adjust.planForDate(plansRef.current, date)
    if (!plan) return 'Ingen madplan.'
    return applyAdjusted(plan, adjust.addDates(plansRef.current, plan, [date], todayIn()))
  }

  const moreDays = (planId: string) => {
    const plan = byId(planId)
    if (!plan) return null
    return applyAdjusted(plan, adjust.moreDays(plansRef.current, plan, 1, todayIn()))
  }

  const earlierDay = (planId: string) => {
    const plan = byId(planId)
    if (!plan) return null
    return applyAdjusted(plan, adjust.earlierDay(plansRef.current, plan, todayIn()))
  }

  const toggleLock = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, slots: plan.slots.map((s) => (s.day === day ? { ...s, locked: !s.locked } : s)) }))
  }

  const sideFor = async (plan: Plan, slots: Slot[], day: number, recipe: Recipe) =>
    wantsSide(recipe, plan.settings)
      ? pickSide(await getPools(plan.settings), day, [...slots, ...around(plan)], recipe, seen.current, true, planDiets(slots, plan.settings).get(day))
      : null

  const setMain = (day: number, recipe: Recipe) => {
    const plan = planOf(day)
    return plan && run(async () => {
      const slots = plan.slots.map((s) => (s.day === day ? { ...s, main: recipe, side: null, locked: true } : s))
      slots.find((s) => s.day === day)!.side = await sideFor(plan, slots, day, recipe)
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })
  }

  const remove = (planId: string) =>
    run(async () => {
      lastSave.current = Date.now()
      await api.deletePlan(planId)
      plansRef.current = plansRef.current.filter((p) => p.id !== planId)
      setPlans(plansRef.current)
    })

  const setStatus = (planId: string, status: PlanStatus) => {
    const plan = byId(planId)
    return plan && run(() => persist({ ...plan, status }))
  }

  const setFreezer = async (planId: string, names: string[]) => {
    const plan = byId(planId)
    if (!plan) return
    plansRef.current = plansRef.current.map((p) => (p.id === planId ? { ...p, freezer: names } : p))
    setPlans(plansRef.current)
    lastSave.current = Date.now()
    try {
      await api.saveFreezer(planId, names)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      await load().catch(() => {})
    }
  }

  const afterChat = async (planId: string, changes: api.ChatChange[]) => {
    const before = byId(planId)
    if (!before || !changes.some(api.isPlanChange)) return
    const days = [...new Set(changes.filter(api.isPlanChange).flatMap((c) => (c.date ? [dayNo(c.date)] : [])))]
    lastSave.current = Date.now()
    await load()
    const loaded = byId(planId)
    if (!loaded) return
    const needsSide = loaded.slots.filter((s) => days.includes(s.day) && s.main && wantsSide(s.main, loaded.settings) && !s.side)
    if (needsSide.length > 0) {
      const p = await getPools(loaded.settings)
      const slots = loaded.slots.map((s) => ({ ...s }))
      const diets = planDiets(slots, loaded.settings)
      const all = [...slots, ...around(loaded)]
      for (const s of slots) {
        if (needsSide.some((n) => n.day === s.day)) s.side = pickSide(p, s.day, all, s.main!, seen.current, true, diets.get(s.day))
      }
      remember(slots)
      await persist({ ...loaded, slots })
    }
    markSwapped(days)
  }

  const putBack = (day: number, part: 'main' | 'side', recipeId: string) => {
    const plan = planOf(day)
    return plan && run(async () => {
      const recipe = (await api.recipeCards([recipeId])).get(recipeId)
      if (!recipe) throw new Error('Fandt ikke den gamle ret.')
      const slots = plan.slots.map((s) => (s.day === day ? { ...s, [part]: recipe } : s))
      if (part === 'main') slots.find((s) => s.day === day)!.side = await sideFor(plan, slots, day, recipe)
      remember(slots)
      markSwapped([day])
      await persist({ ...plan, slots })
    })
  }

  return {
    plans, loaded, busy, error, swapped,
    create, shuffle, shuffleRest, toggleLock, setMain, shufflePart, removeSide, removeDinner, moveDinner, reorderDinner, pushDay, closeGap, addDinner, moreDays, earlierDay, swapHidden, remove, changeSettings, setStatus, setFreezer, afterChat, putBack,
    reload: () => run(load),
  }
}

export type PlansState = ReturnType<typeof usePlans>
