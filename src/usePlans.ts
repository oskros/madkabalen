import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import { userMessage } from './errors'
import { forDiet, type FoodGroup } from './diet'
import type { Plan, PlanStatus } from './api'
import * as adjust from './adjust'
import { addSides, fillPlan, limitOn, overLimit, pickSide, planDiets, replaceRetired, reshuffleDay, reshufflePart, setDates, settingsRepairs, sideMode, wantsSide, withLimit, type Repairs } from './planner'
import { retiredParts } from './retired'
import { addDays, dayNo, fromDayNo, today as todayIn } from './dates'
import { contextFor, sortPlans, sortDinners } from './plans'
import { CONTEXT_DAYS, dinnerRecipeIds } from '../supabase/functions/_shared/planning'
import { supabase } from './supabase'
import { cachedOrFetch, plansKey } from './offlineStart'
import type { DayLimit, Pools, Recipe, PlanSettings, Dinner } from './types'
import { poolCache, type Draw } from './poolCache'
import { planLoads } from './planLoads'
import { drawDinners, heldFor, MIN_SHOWN_MS, nextPaint, runStaged, type Report, type Stage } from './progress'

type Track = { report?: Report; redoing?: (days: number[]) => void }

export function usePlans(userId: string, poolKeyParts: string[], sourcesKey: string, groups: FoodGroup[]) {
  const [plans, setPlans] = useState<Plan[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [swapped, setSwapped] = useState<Set<number>>(new Set())
  const [stage, setStage] = useState<Stage | null>(null)
  const [redoing, setRedoing] = useState<Set<number>>(new Set())
  const pools = useRef(poolCache(api.loadPools))
  const avoidKey = poolKeyParts.join('|')
  const seen = useRef<Set<string>>(new Set())
  const lastSave = useRef(0)
  const freezerSaves = useRef(new Map<string, Promise<void>>())
  const plansRef = useRef(plans)
  plansRef.current = plans

  const getPools = useCallback(
    (settings: PlanSettings, dates: string[], draw: Draw = 'cached') => pools.current(settings, dates, [avoidKey, sourcesKey], draw, seen.current),
    [avoidKey, sourcesKey],
  )

  const retryFresh = (settings: PlanSettings, dates: string[], attempt: (p: Pools, prev?: Dinner[]) => Dinner[], misses: (dinners: Dinner[]) => number, redraw = false, report?: Report) =>
    drawDinners((draw) => getPools(settings, dates, draw), attempt, misses, redraw, report)

  const remember = (dinners: Dinner[]) => {
    for (const id of dinnerRecipeIds(dinners)) seen.current.add(id)
  }

  const loads = useRef(planLoads()).current

  const load = useCallback(async () => {
    const ticket = loads.start()
    if (ticket === null) return
    const loadedPlans = sortPlans(await cachedOrFetch(plansKey(userId), () => api.loadPlans(addDays(todayIn(), -CONTEXT_DAYS)))).map((p) => ({ ...p, settings: forDiet(p.settings, groups) }))
    if (!loads.fresh(ticket)) return
    for (const p of loadedPlans) remember(p.dinners)
    plansRef.current = loadedPlans
    setPlans(loadedPlans)
    setLoaded(true)
  }, [userId, groups.join('|')])

  useEffect(() => {
    load().catch((e) => {
      setError(userMessage(e))
      setLoaded(true)
    })
  }, [load])

  useEffect(() => {
    const reloadIfRemote = () => {
      if (Date.now() - lastSave.current > 2000) load().catch(() => {})
    }
    const seen = () => document.visibilityState === 'visible' && reloadIfRemote()
    let live = true
    let missed = false
    const channel = supabase
      .channel(`user:${userId}:plans`, { config: { private: true } })
      .on('broadcast', { event: 'change' }, reloadIfRemote)
    supabase.realtime.setAuth().catch(() => {}).then(() => live && channel.subscribe((status) => {
      if (status !== 'SUBSCRIBED') missed = true
      else if (missed) {
        missed = false
        reloadIfRemote()
      }
    }))
    window.addEventListener('online', reloadIfRemote)
    document.addEventListener('visibilitychange', seen)
    return () => {
      live = false
      window.removeEventListener('online', reloadIfRemote)
      document.removeEventListener('visibilitychange', seen)
      supabase.removeChannel(channel)
    }
  }, [userId, load])

  const persist = useCallback(async (next: Plan, replace: string[] = []) => {
    const dinners = sortDinners(next.dinners)
    next = { ...next, dinners, settings: { ...next.settings, days: dinners.length } }
    const optimistic = next.id ? plansRef.current.map((p) => (p.id === next.id ? next : p)) : [...plansRef.current, next]
    plansRef.current = sortPlans(optimistic)
    setPlans(plansRef.current)
    lastSave.current = Date.now()
    loads.saveStarted()
    let id: string | null
    try {
      id = await api.savePlan(next, replace)
    } catch (e) {
      loads.saveEnded()
      await load().catch(() => {})
      throw e
    }
    lastSave.current = Date.now()
    if (loads.saveEnded() || replace.length || !id || !next.id) await load()
  }, [load])

  const running = useRef(0)
  const run = useCallback(async (fn: () => Promise<void>) => {
    running.current++
    setBusy(true)
    setError(null)
    try {
      await fn()
      return true
    } catch (e) {
      setError(userMessage(e))
      return false
    } finally {
      if (--running.current === 0) setBusy(false)
    }
  }, [])

  const markSwapped = (days: number[]) => {
    setSwapped(new Set(days))
    setTimeout(() => setSwapped(new Set()), 500)
  }

  const staged = (work: (report: Report) => Promise<void>) => runStaged(work, setStage, nextPaint)

  const redo = (work: (redoing: (days: number[]) => void) => Promise<void>) =>
    run(async () => {
      let days: number[] = []
      try {
        await heldFor(work((d) => {
          days = d
          setRedoing(new Set(d))
        }), () => (days.length ? MIN_SHOWN_MS : 0))
      } finally {
        setRedoing(new Set())
      }
      markSwapped(days)
    })

  const planOf = (day: number) => plansRef.current.find((p) => p.dinners.some((s) => s.day === day)) ?? null
  const byId = (id: string) => plansRef.current.find((p) => p.id === id) ?? null
  const latest = (plan: Plan) => (plan.id && byId(plan.id)) || plan
  const around = (plan: Plan) => contextFor(plansRef.current, plan.dinners.map((s) => s.date), plan.id)
  const isPastDay = (day: number) => day < dayNo(todayIn())

  /** Past dinners stay as they were: they are only ever rated or removed. */
  const keepPast = (dinners: Dinner[]) => dinners.map((s) => (isPastDay(s.day) && !s.kept ? { ...s, kept: true } : s))

  const generate = useCallback(
    async (base: Plan, settings: PlanSettings, repairs?: Repairs, replace: string[] = [], redraw = false, track: Track = {}) => {
      settings = { ...settings, days: base.dinners.length }
      const sorted = sortDinners(base.dinners)
      const kept = keepPast(repairs ? sorted.map((s) => ({ ...s, kept: s.kept || (Boolean(s.main) && !repairs.mains.has(s.day)) })) : sorted)
      const context = contextFor(plansRef.current, sorted.map((s) => s.date), base.id, replace)
      const skip = new Set(seen.current)
      const open = kept.filter((s) => !s.kept).map((s) => s.date)
      const redone = [...kept.filter((s) => !s.kept).map((s) => s.day), ...(repairs?.sides ?? [])]
      track.redoing?.(redone)
      const { pools: p, out } = await retryFresh(settings, open, (p) => fillPlan(kept, p, settings, skip, context), (dinners) => dinners.filter((s) => !s.main).length, redraw, track.report)
      await track.report?.('sides')
      let dinners = addSides(out, repairs?.sides ?? [], p, settings, skip, context, isPastDay)
      remember(dinners)
      if (!track.redoing) markSwapped(redone)
      dinners = dinners.map((s, i) => ({ ...s, kept: sorted[i].kept }))
      await track.report?.('save')
      await persist({ ...base, settings, dinners }, replace)
    },
    [getPools, persist],
  )

  const create = (dates: string[], settings: PlanSettings, replace: string[] = []) =>
    run(async () => {
      const upcoming = dates.filter((d) => d >= todayIn())
      if (!upcoming.length) return
      const base: Plan = { id: null, status: 'draft', settings, dinners: setDates([], upcoming.map(dayNo)) }
      await staged((report) => generate(base, settings, undefined, replace, false, { report }))
    })

  const shuffleRest = (planId: string) => {
    const plan = byId(planId)
    return plan && redo((redoing) => generate(plan, plan.settings, undefined, [], true, { redoing }))
  }

  const changeSettings = (planId: string, settings: PlanSettings) => {
    const plan = byId(planId)
    return plan && redo(async (redoing) => {
      const added = settings.avoid.filter((a) => !plan.settings.avoid.includes(a))
      const ids = dinnerRecipeIds(plan.dinners)
      const hits = added.length && ids.length ? await api.avoidHits(ids, added) : new Set<string>()
      const next = { ...settings, days: plan.dinners.length }
      await generate(plan, next, settingsRepairs(plan.dinners, plan.settings, next, hits), [], false, { redoing })
    })
  }

  const shuffle = (day: number) => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && redo(async (redoing) => {
      redoing([day])
      const context = around(plan)
      const { out: dinners } = await retryFresh(plan.settings, [fromDayNo(day)], (p) => reshuffleDay(plan.dinners, day, p, plan.settings, seen.current, context), (dinners) => Number(!dinners.find((s) => s.day === day)?.main), true)
      remember(dinners)
      await persist({ ...latest(plan), dinners })
    })
  }

  /** A kept dish that fits the new limit stays; otherwise only this evening gets a new dish. */
  const setDayLimit = (day: number, limit: DayLimit) => {
    const plan = planOf(day)
    const dinner = plan?.dinners.find((s) => s.day === day)
    if (!plan || !dinner || isPastDay(day) || limitOn(plan.settings, dinner.date) === limit) return
    const settings = { ...plan.settings, limits: withLimit(plan.settings.limits, dinner.date, limit) }
    if (dinner.kept && dinner.main && !overLimit(dinner, settings)) return run(() => persist({ ...latest(plan), settings }))
    return redo(async (redoing) => {
      redoing([day])
      const context = around(plan)
      const open = plan.dinners.map((s) => (s.day === day ? { ...s, kept: false } : s))
      const { out: dinners } = await retryFresh(settings, [dinner.date], (p) => reshuffleDay(open, day, p, settings, seen.current, context), (dinners) => Number(!dinners.find((s) => s.day === day)?.main))
      remember(dinners)
      await persist({ ...latest(plan), settings, dinners })
    })
  }

  const shufflePart = (day: number, part: 'main' | 'side') => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(async () => {
      const context = around(plan)
      const { out: dinners } = await retryFresh(plan.settings, [fromDayNo(day)], (p) => reshufflePart(plan.dinners, day, part, p, plan.settings, seen.current, context), (dinners) => Number(dinners === plan.dinners), true)
      const hadSide = Boolean(plan.dinners.find((s) => s.day === day)?.side)
      if (dinners === plan.dinners) throw new Error(part === 'main' ? 'Fandt ikke en anden ret.' : hadSide ? 'Fandt ikke noget andet tilbehør.' : 'Fandt ikke noget tilbehør.')
      remember(dinners)
      markSwapped([day])
      await persist({ ...latest(plan), dinners })
    })
  }

  const swapRetired = (planId: string, only?: { day: number; part: 'main' | 'side' }) => {
    const plan = byId(planId)
    return plan && run(async () => {
      const context = around(plan)
      const upcoming = (s: Dinner[]) => retiredParts(s).filter((h) => !isPastDay(h.day))
      const open = plan.dinners.filter((s) => !isPastDay(s.day))
      const done = plan.dinners.filter((s) => isPastDay(s.day))
      const { out: dinners } = await retryFresh(
        plan.settings,
        only ? [fromDayNo(only.day)] : open.map((s) => s.date),
        (p, prev = open) => replaceRetired(prev, p, plan.settings, seen.current, only, [...done, ...context]),
        (dinners) => Number(dinners === open || (!only && upcoming(dinners).length > 0)),
      )
      if (dinners === open) throw new Error('Fandt ikke en anden ret.')
      remember(dinners)
      markSwapped(only ? [only.day] : upcoming(plan.dinners).map((h) => h.day))
      await persist({ ...plan, dinners: [...done, ...dinners] })
    })
  }

  const removeSide = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, side: null } : s)) }))
  }

  const setSide = (day: number, side: Recipe) => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(async () => {
      markSwapped([day])
      await persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, side } : s)) })
    })
  }

  const removeDinner = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, dinners: adjust.removeDinner(plan, plan.dinners.find((s) => s.day === day)!.date) }))
  }

  const applyAdjusted = (plan: Plan, r: adjust.Adjusted): string | null => {
    if ('refused' in r) return r.refused
    const dinners = r.dinners
    run(async () => {
      if (dinners.some((s) => !s.main && !isPastDay(s.day))) await generate({ ...plan, dinners }, plan.settings, { mains: new Set(), sides: new Set() })
      else {
        markSwapped(r.moved)
        await persist({ ...plan, dinners })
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

  const pushDinners = (day: number) => {
    const plan = planOf(day)
    if (!plan) return null
    return applyAdjusted(plan, adjust.pushDinners(plansRef.current, plan, fromDayNo(day), todayIn()))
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

  const addDayAfter = (planId: string) => {
    const plan = byId(planId)
    if (!plan) return null
    return applyAdjusted(plan, adjust.addDaysAfter(plansRef.current, plan, 1, todayIn()))
  }

  const addDayBefore = (planId: string) => {
    const plan = byId(planId)
    if (!plan) return null
    return applyAdjusted(plan, adjust.addDayBefore(plansRef.current, plan, todayIn()))
  }

  const toggleKeep = (day: number) => {
    const plan = planOf(day)
    return plan && !running.current && run(() => persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, kept: !s.kept } : s)) }))
  }

  const sideFor = async (plan: Plan, dinners: Dinner[], day: number, recipe: Recipe) =>
    wantsSide(recipe, plan.settings)
      ? pickSide(await getPools(plan.settings, [fromDayNo(day)]), day, [...dinners, ...around(plan)], recipe, seen.current, planDiets(dinners, plan.settings).get(day), sideMode(plan.settings))
      : null

  const setMain = (day: number, recipe: Recipe) => {
    const plan = planOf(day)
    return plan && run(async () => {
      const dinners = plan.dinners.map((s) => (s.day === day ? { ...s, main: recipe, side: null, kept: true } : s))
      dinners.find((s) => s.day === day)!.side = await sideFor(plan, dinners, day, recipe)
      remember(dinners)
      markSwapped([day])
      await persist({ ...plan, dinners })
    })
  }

  const remove = (planId: string) =>
    run(async () => {
      lastSave.current = Date.now()
      await api.trashPlan(planId)
      plansRef.current = plansRef.current.filter((p) => p.id !== planId)
      setPlans(plansRef.current)
    })

  const restore = (planId: string) =>
    run(async () => {
      lastSave.current = Date.now()
      await api.restorePlan(planId)
      await load()
    })

  const setStatus = (planId: string, status: PlanStatus) => {
    const plan = byId(planId)
    return plan && run(() => persist({ ...plan, status }))
  }

  const setFreezer = async (planId: string, keys: string[]) => {
    const plan = byId(planId)
    if (!plan) return
    plansRef.current = plansRef.current.map((p) => (p.id === planId ? { ...p, freezer: keys } : p))
    setPlans(plansRef.current)
    lastSave.current = Date.now()
    const save = (freezerSaves.current.get(planId) ?? Promise.resolve()).then(async () => {
      try {
        await api.saveFreezer(planId, keys)
        lastSave.current = Date.now()
      } catch (e) {
        setError(userMessage(e))
        await load().catch(() => {})
      }
    })
    freezerSaves.current.set(planId, save)
    await save
  }

  const afterChat = async (planId: string, changes: api.ChatChange[]) => {
    const before = byId(planId)
    const applied = changes.filter((c) => api.isPlanChange(c) && !api.isProposal(c)) as api.PlanChange[]
    if (!before || !applied.length) return
    const days = [...new Set(applied.flatMap((c) => (c.date ? [dayNo(c.date)] : [])))]
    lastSave.current = Date.now()
    await load()
    const loaded = byId(planId)
    if (!loaded) return
    const needsSide = loaded.dinners.filter((s) => days.includes(s.day) && s.main && wantsSide(s.main, loaded.settings) && !s.side)
    if (needsSide.length > 0) {
      const p = await getPools(loaded.settings, needsSide.map((s) => s.date))
      const dinners = loaded.dinners.map((s) => ({ ...s }))
      const diets = planDiets(dinners, loaded.settings)
      const all = [...dinners, ...around(loaded)]
      for (const s of dinners) {
        if (needsSide.some((n) => n.day === s.day)) s.side = pickSide(p, s.day, all, s.main!, seen.current, diets.get(s.day), sideMode(loaded.settings))
      }
      remember(dinners)
      await persist({ ...loaded, dinners })
    }
    markSwapped(days)
  }

  const putBack = (day: number, part: 'main' | 'side', recipeId: string) => {
    const plan = planOf(day)
    return plan && run(async () => {
      const recipe = (await api.recipeCards([recipeId])).get(recipeId)
      if (!recipe) throw new Error('Fandt ikke den gamle ret.')
      const dinners = plan.dinners.map((s) => (s.day === day ? { ...s, [part]: recipe } : s))
      if (part === 'main') dinners.find((s) => s.day === day)!.side = await sideFor(plan, dinners, day, recipe)
      remember(dinners)
      markSwapped([day])
      await persist({ ...plan, dinners })
    })
  }

  return {
    plans, loaded, busy, error, swapped, stage, redoing,
    create, shuffle, shuffleRest, setDayLimit, toggleKeep, setMain, shufflePart, removeSide, setSide, removeDinner, moveDinner, reorderDinner, pushDinners, closeGap, addDinner, addDayAfter, addDayBefore, swapRetired, remove, restore, changeSettings, setStatus, setFreezer, afterChat, putBack,
    reload: () => run(load),
  }
}

export type PlansState = ReturnType<typeof usePlans>
