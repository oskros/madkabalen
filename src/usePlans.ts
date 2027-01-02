import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import { userMessage } from './errors'
import { forDiet, type FoodGroup } from './diet'
import type { Plan, PlanStatus } from './api'
import * as adjust from './adjust'
import { addSides, fillPlan, limitOn, limitsFor, pickPlate, planDiets, recheckStaples, replaceRetired, reshuffleDay, reshufflePart, setDates, settingsRepairs, swapStaple, type Plate, type Repairs } from './planner'
import { retiredParts } from './retired'
import { dropSnapshot, planChanged, readSnapshot, writeSnapshot } from './editSnapshot'
import { addDays, dayNo, fromDayNo, today as todayIn } from './dates'
import { MENUS_CHANGED } from './festApi'
import { changedDays, contextFor, draftDinners, firstDate, isDiscardable, markSaved, sortPlans, sortDinners } from './plans'
import { CONTEXT_DAYS, dinnerRecipeIds } from '../supabase/functions/_shared/planning'
import { COMPOSE_LIMITS } from '../supabase/functions/_shared/composer'
import { supabase } from './supabase'
import { addonFollowsMain } from '../supabase/functions/_shared/addons'
import { cachedOrFetch, plansKey, remember as rememberOffline } from './offlineStart'
import type { Pools, Recipe, PlanSettings, Dinner } from './types'
import { favouritesVersion, heartsChanged } from './favourites'
import { poolCache, type Draw } from './poolCache'
import { planLoads } from './planLoads'
import { drawDinners, heldFor, MIN_SHOWN_MS, nextPaint, runStaged, type Report, type Stage } from './progress'

const SIDE_ERROR_MS = 6000

type Track = { report?: Report; redoing?: (days: number[]) => void }

export function usePlans(userId: string, poolKeyParts: string[], sourcesKey: string, groups: FoodGroup[]) {
  const [plans, setPlans] = useState<Plan[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [swapped, setSwapped] = useState<Set<number>>(new Set())
  const [stage, setStage] = useState<Stage | null>(null)
  const [redoing, setRedoing] = useState<Set<number>>(new Set())
  const [addingSides, setAddingSides] = useState<Set<number>>(new Set())
  const [sideErrors, setSideErrors] = useState<Map<number, string>>(new Map())
  const pools = useRef(poolCache(api.loadPools))
  const avoidKey = poolKeyParts.join('|')
  const seen = useRef<Set<string>>(new Set())
  const lastSave = useRef(0)
  const creating = useRef(0)
  const heard = useRef(false)
  const freezerSaves = useRef(new Map<string, Promise<void>>())
  const plansRef = useRef(plans)
  plansRef.current = plans

  const getPools = useCallback(
    (settings: PlanSettings, dates: string[], draw: Draw = 'cached') => pools.current(settings, dates, [avoidKey, sourcesKey, String(favouritesVersion())], draw, seen.current),
    [avoidKey, sourcesKey],
  )

  const retryFresh = (settings: PlanSettings, dates: string[], attempt: (p: Pools, prev?: Dinner[]) => Dinner[], misses: (dinners: Dinner[]) => number, redraw = false, report?: Report) =>
    drawDinners((draw) => getPools(settings, dates, draw), attempt, misses, redraw, report)

  /** The composer's ranking for these evenings' mains, then their plates from it. */
  const plated = async (p: Pools, settings: PlanSettings, dinners: Dinner[], days: number[], context: Dinner[], fixed?: (day: number) => boolean, cardsLater = false) => {
    const diets = planDiets(dinners, settings)
    await api.compose(p, settings, dinners.filter((s) => days.includes(s.day) && s.main && !fixed?.(s.day)).map((s) => ({ main: s.main!, diet: diets.get(s.day) })), undefined, cardsLater)
    return addSides(dinners, days, p, settings, seen.current, context, fixed)
  }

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
      if (creating.current) heard.current = true
      else if (Date.now() - lastSave.current > 2000) load().catch(() => {})
    }
    const caughtUp = () => {
      reloadIfRemote()
      heartsChanged()
    }
    const seen = () => document.visibilityState === 'visible' && caughtUp()
    let live = true
    let missed = false
    const channel = supabase
      .channel(`user:${userId}:plans`, { config: { private: true } })
      .on('broadcast', { event: 'change' }, ({ payload }) => {
        const table = String(payload?.table ?? '')
        if (table.startsWith('menu')) window.dispatchEvent(new Event(MENUS_CHANGED))
        else if (table === 'household_favourites') heartsChanged()
        else reloadIfRemote()
      })
    supabase.realtime.setAuth().catch(() => {}).then(() => live && channel.subscribe((status) => {
      if (status !== 'SUBSCRIBED') missed = true
      else if (missed) {
        missed = false
        caughtUp()
      }
    }))
    window.addEventListener('online', caughtUp)
    document.addEventListener('visibilitychange', seen)
    return () => {
      live = false
      window.removeEventListener('online', caughtUp)
      document.removeEventListener('visibilitychange', seen)
      supabase.removeChannel(channel)
    }
  }, [userId, load])

  /** A new plan takes the id the save gave it, as a reload would show it, without reloading every plan. */
  const adopt = (plan: Plan, id: string) => {
    const settings = { ...plan.settings, limits: limitsFor(plan.dinners, plan.settings.limits ?? {}) }
    const dinners = plan.dinners.map((s) => ({ ...s, addonId: s.addonId ?? null, addonAdded: Boolean(s.addonAdded), sauceId: s.sauceId ?? null, sauceAdded: Boolean(s.sauceAdded), sauceBought: Boolean(s.sauceAdded && s.sauceBought) }))
    plansRef.current = plansRef.current.map((p) => (p === plan ? { ...plan, id, settings, dinners, freezer: [], createdOn: todayIn() } : p))
    setPlans(plansRef.current)
    rememberOffline(plansKey(userId), plansRef.current)
  }

  /**
   * A new plan's cards are fetched beside its save, so it shows as a reload would; if they fail, the reload shows it.
   * Any other save first gives a side picked before its card that card, and fails as before when it cannot.
   */
  const persist = useCallback(async (next: Plan, replace: string[] = []) => {
    const before = plansRef.current.find((p) => p.id && p.id === next.id)?.dinners ?? []
    const dinners = sortDinners(addonFollowsMain(before, draftDinners(next)))
    next = markSaved({ ...next, dinners, settings: { ...next.settings, days: dinners.length } })
    const fresh = !next.id
    if (!fresh) next = { ...next, dinners: await api.withCards(next.dinners) }
    lastSave.current = Date.now()
    loads.saveStarted()
    if (fresh) {
      creating.current++
      heard.current = false
    }
    const saving = api.savePlan(next, replace)
    saving.catch(() => {})
    const carded = fresh ? await api.withCards(next.dinners, true).then((d) => ({ ...next, dinners: d }), () => null) : next
    if (carded) {
      next = carded
      const optimistic = next.id ? plansRef.current.map((p) => (p.id === next.id ? next : p)) : [...plansRef.current, next]
      plansRef.current = sortPlans(optimistic)
      setPlans(plansRef.current)
    }
    let id: string | null
    try {
      id = await saving
    } catch (e) {
      loads.saveEnded()
      await load().catch(() => {})
      throw e
    } finally {
      if (fresh) creating.current--
    }
    lastSave.current = Date.now()
    const due = loads.saveEnded()
    if (carded && !due && !replace.length && id && fresh && plansRef.current.includes(next)) {
      adopt(next, id)
      if (heard.current) load().catch(() => {})
      return
    }
    if (due || replace.length || !id || fresh) await load()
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

  const checkedRules = useRef(avoidKey)
  useEffect(() => {
    if (checkedRules.current === avoidKey) return
    checkedRules.current = avoidKey
    api.clearStapleKits()
    const today = todayIn()
    for (const plan of plansRef.current.filter((p) => p.id && p.dinners.some((s) => (s.staple || s.topping) && s.date >= today))) {
      run(async () => {
        const kit = await api.stapleKit(plan.settings.avoid)
        const now = latest(plan)
        const checked = recheckStaples(now.dinners, kit, now.settings, today)
        if (checked.dinners === now.dinners) return
        const { replate } = checked
        const dates = checked.dinners.filter((s) => replate.includes(s.day)).map((s) => s.date)
        const dinners = replate.length ? await plated(await getPools(now.settings, dates), now.settings, checked.dinners, replate, around(now)) : checked.dinners
        await persist({ ...latest(plan), dinners })
      })
    }
  }, [avoidKey])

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
      let dinners = await plated(p, settings, out, redone, context, isPastDay, !base.id)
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

  /** Resolves to the days whose dishes changed, or null when the change failed. */
  const changeSettings = async (planId: string, settings: PlanSettings): Promise<number[] | null> => {
    const plan = byId(planId)
    if (!plan) return null
    const ok = await redo(async (redoing) => {
      const added = settings.avoid.filter((a) => !plan.settings.avoid.includes(a))
      const ids = dinnerRecipeIds(plan.dinners)
      const hits = added.length && ids.length ? await api.avoidHits(ids, added) : new Set<string>()
      const next = { ...settings, days: plan.dinners.length }
      const favourites = (next.favDays ?? 0) > (plan.settings.favDays ?? 0) ? new Set(await api.favouriteMains()) : undefined
      await generate(plan, next, settingsRepairs(plan.dinners, plan.settings, next, hits, favourites), [], false, { redoing })
    })
    return ok ? changedDays(plan.dinners, latest(plan).dinners) : null
  }

  const undoSettings = (before: Plan) => {
    const now = before.id ? byId(before.id) : null
    if (!now) return null
    return run(async () => {
      markSwapped(changedDays(now.dinners, before.dinners))
      await persist({ ...now, settings: before.settings, dinners: before.dinners })
    })
  }

  /** Byt never empties an evening: when no other dish fits, the one there stays and the result is 'stuck'. */
  const shuffle = (day: number): Promise<boolean | 'stuck'> | null => {
    const plan = planOf(day)
    if (!plan || isPastDay(day)) return null
    let stuck = false
    return redo(async (redoing) => {
      redoing([day])
      const context = around(plan)
      const { pools: p, out } = await retryFresh(plan.settings, [fromDayNo(day)], (p) => reshuffleDay(plan.dinners, day, p, plan.settings, seen.current, context), (dinners) => Number(!dinners.find((s) => s.day === day)?.main), true)
      if (plan.dinners.find((s) => s.day === day)?.main && !out.find((s) => s.day === day)?.main) {
        stuck = true
        return
      }
      const dinners = await plated(p, plan.settings, out, [day], context)
      remember(dinners)
      await persist({ ...latest(plan), dinners })
    }).then((ok) => (ok && stuck ? 'stuck' : ok))
  }

  const shufflePart = (day: number, part: 'main' | 'side') => {
    if (part === 'side') return shuffleSide(day)
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(async () => {
      const context = around(plan)
      const { pools: p, out } = await retryFresh(plan.settings, [fromDayNo(day)], (p) => reshufflePart(plan.dinners, day, part, p, plan.settings, seen.current, context), (dinners) => Number(dinners === plan.dinners), true)
      if (out === plan.dinners) throw new Error('Fandt ikke en anden ret.')
      const dinners = await plated(p, plan.settings, out, [day], context)
      remember(dinners)
      markSwapped([day])
      await persist({ ...latest(plan), dinners })
    })
  }

  const markSide = (day: number, busy: boolean, error: string | null = null) => {
    setAddingSides((all) => {
      const next = new Set(all)
      if (busy) next.add(day)
      else next.delete(day)
      return next
    })
    setSideErrors((all) => {
      const next = new Map(all)
      if (error) next.set(day, error)
      else next.delete(day)
      return next
    })
  }

  const sideRuns = useRef(new Set<number>())

  /** Runs beside the plan's other work: only this card waits, and the side lands on the plan as it is by then. */
  const shuffleSide = async (day: number) => {
    const plan = planOf(day)
    if (!plan || isPastDay(day) || sideRuns.current.has(day)) return false
    sideRuns.current.add(day)
    const main = plan.dinners.find((s) => s.day === day)?.main ?? null
    const mainId = main?.id
    const hadSide = Boolean(plan.dinners.find((s) => s.day === day)?.side)
    markSide(day, true)
    try {
      const context = around(plan)
      const p = await getPools(plan.settings, [fromDayNo(day)])
      const diet = planDiets(plan.dinners.map((s) => (s.day === day ? { ...s, side: null } : s)), plan.settings).get(day)
      if (main) await api.compose(p, plan.settings, [{ main, diet }], { seed: crypto.randomUUID(), limit: COMPOSE_LIMITS.sides })
      const dinners = reshufflePart(plan.dinners, day, 'side', p, plan.settings, seen.current, context)
      if (dinners === plan.dinners) throw new Error(hadSide ? 'Fandt ikke noget andet tilbehør.' : 'Fandt ikke noget tilbehør.')
      const { side, staple, topping } = dinners.find((s) => s.day === day)!
      const now = latest(plan)
      if (now.dinners.find((s) => s.day === day)?.main?.id !== mainId) return false
      remember(dinners)
      markSwapped([day])
      await persist({ ...now, dinners: now.dinners.map((s) => (s.day === day ? { ...s, side, staple, topping } : s)) })
      markSide(day, false)
      return true
    } catch (e) {
      markSide(day, false, userMessage(e))
      setTimeout(() => setSideErrors((all) => {
        const next = new Map(all)
        next.delete(day)
        return next
      }), SIDE_ERROR_MS)
      return false
    } finally {
      sideRuns.current.delete(day)
    }
  }

  const swapRetired = (planId: string, only?: { day: number; part: 'main' | 'side' }) => {
    const plan = byId(planId)
    return plan && run(async () => {
      const context = around(plan)
      const upcoming = (s: Dinner[]) => retiredParts(s).filter((h) => !isPastDay(h.day))
      const open = plan.dinners.filter((s) => !isPastDay(s.day))
      const done = plan.dinners.filter((s) => isPastDay(s.day))
      const diets = planDiets(plan.dinners, plan.settings)
      await api.compose(await getPools(plan.settings, only ? [fromDayNo(only.day)] : open.map((s) => s.date)), plan.settings, open.filter((s) => s.main).map((s) => ({ main: s.main!, diet: diets.get(s.day) })))
      const { pools: p, out } = await retryFresh(
        plan.settings,
        only ? [fromDayNo(only.day)] : open.map((s) => s.date),
        (p, prev = open) => replaceRetired(prev, p, plan.settings, seen.current, only, [...done, ...context]),
        (dinners) => Number(dinners === open || (!only && upcoming(dinners).length > 0)),
      )
      if (out === open) throw new Error('Fandt ikke en anden ret.')
      const newMains = out.filter((s) => s.main && s.main.id !== open.find((o) => o.day === s.day)?.main?.id).map((s) => s.day)
      const dinners = await plated(p, plan.settings, out, newMains, [...done, ...context])
      remember(dinners)
      markSwapped(only ? [only.day] : upcoming(plan.dinners).map((h) => h.day))
      await persist({ ...plan, dinners: [...done, ...dinners] })
    })
  }

  /** Byt on the staple: the next one the source or the cuisine serves. */
  const shuffleStaple = (day: number, part: 'staple' | 'topping' | 'variant' = 'staple') => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(async () => {
      const dinners = swapStaple(plan.dinners, day, await getPools(plan.settings, [fromDayNo(day)]), plan.settings, part)
      if (dinners === plan.dinners) throw new Error('Fandt ikke noget andet tilbehør.')
      markSwapped([day])
      await persist({ ...latest(plan), dinners })
    })
  }

  const removeStaple = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, staple: null } : s)) }))
  }

  /** The tip shown on the dinner (Byt tip), or put on the shopping list (Tilføj) or taken off it (Fjern). */
  const setAddon = (day: number, addonId: string | null, added: boolean) => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(() => persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, addonId, addonAdded: added } : s)) }))
  }

  /** The sauce shown on the dinner (Byt), or added with its recipe card (Tilføj), made or bought, or taken off (Fjern). */
  const setSauce = (day: number, sauceId: string | null, sauce: Recipe | null, bought = false) => {
    const plan = planOf(day)
    return plan && !isPastDay(day) && run(() => persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, sauceId, sauceAdded: Boolean(sauce), sauce, sauceBought: Boolean(sauce) && bought } : s)) }))
  }

  const removeTopping = (day: number) => {
    const plan = planOf(day)
    return plan && run(() => persist({ ...plan, dinners: plan.dinners.map((s) => (s.day === day ? { ...s, topping: null } : s)) }))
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

  /** Saves each changed plan in turn, in the order given, so no save puts a dinner on a date another plan still holds. */
  const persistAll = (changes: { plan: Plan; dinners: Dinner[] }[], moved: number[]) =>
    run(async () => {
      markSwapped(moved)
      for (const c of changes) await persist({ ...latest(c.plan), dinners: c.dinners })
    })

  /** Skub en dag on a missed dinner; returns the plans as they were, for Fortryd, or the refusal. */
  const pushMissed = (day: number, start: string): { before: Plan[] } | { refused: string } | null => {
    const plan = planOf(day)
    if (!plan) return null
    const r = adjust.pushMissed(plansRef.current, plan, fromDayNo(day), start, todayIn())
    if ('refused' in r) return r
    persistAll(r.changes, r.moves.map(([, to]) => dayNo(to)))
    return { before: r.changes.map((c) => c.plan) }
  }

  /** Puts back the plans a missed dinner's push changed, earliest first, as that frees the dates the later ones take back. */
  const undoPush = (before: Plan[]) => {
    const order = [...before].sort((a, b) => firstDate(a).localeCompare(firstDate(b)))
    const changes = order.flatMap((b) => {
      const now = b.id ? byId(b.id) : null
      return now ? [{ plan: now, dinners: b.dinners }] : []
    })
    return persistAll(changes, changes.flatMap((c) => changedDays(c.plan.dinners, c.dinners)))
  }

  const closeGap = (planId: string, date: string) => {
    const plan = byId(planId)
    if (!plan) return null
    return applyAdjusted(plan, adjust.closeGap(plan, date, todayIn()))
  }

  const addDinner = (date: string, planId?: string | null) => {
    const plan = planId ? byId(planId) : adjust.planForDate(plansRef.current, date)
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

  const plateFor = async (plan: Plan, dinners: Dinner[], day: number, recipe: Recipe): Promise<Plate> => {
    const p = await getPools(plan.settings, [fromDayNo(day)])
    const diet = planDiets(dinners, plan.settings).get(day)
    await api.compose(p, plan.settings, [{ main: recipe, diet }])
    return pickPlate(p, day, [...dinners, ...around(plan)], recipe, seen.current, diet, undefined, false, undefined, limitOn(plan.settings, fromDayNo(day)))
  }

  const setMain = (day: number, recipe: Recipe) => {
    const plan = planOf(day)
    return plan && run(async () => {
      const dinners = plan.dinners.map((s) => (s.day === day ? { ...s, main: recipe, side: null, staple: null, topping: null } : s))
      Object.assign(dinners.find((s) => s.day === day)!, await plateFor(plan, dinners, day, recipe))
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

  /** A proposal that was never saved leaves no trace: no trash entry to restore. */
  const discard = (planId: string) => {
    const plan = byId(planId)
    if (!plan || !isDiscardable(plan)) return Promise.resolve(false)
    return run(async () => {
      lastSave.current = Date.now()
      await api.discardDraft(planId)
      plansRef.current = plansRef.current.filter((p) => p.id !== planId)
      setPlans(plansRef.current)
    })
  }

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

  const startEdit = (planId: string) => {
    const plan = byId(planId)
    if (plan?.status === 'locked') writeSnapshot(plan)
    return setStatus(planId, 'draft')
  }

  const saveEdit = (planId: string) =>
    setStatus(planId, 'locked')?.then((ok) => {
      if (ok) dropSnapshot(planId)
      return ok
    })

  /** The saved plan an edit started from, while that edit is open. */
  const editOf = (planId: string | null): Plan | null => {
    const plan = planId ? byId(planId) : null
    return plan?.id && plan.status === 'draft' ? readSnapshot(plan.id) : null
  }

  const editChanged = (planId: string) => {
    const plan = byId(planId)
    const saved = editOf(planId)
    return Boolean(plan && saved && planChanged(plan, saved))
  }

  const revertEdit = (planId: string) => {
    const saved = editOf(planId)
    if (!saved) return null
    return run(async () => {
      await persist({ ...saved, status: 'locked' })
      dropSnapshot(planId)
    })
  }

  /** Leaving an edit that changed nothing puts the plan back as saved, without asking. */
  const leaveEdit = (planId: string) => {
    if (running.current || sideRuns.current.size || !editOf(planId) || editChanged(planId)) return
    revertEdit(planId)
  }

  useEffect(() => {
    for (const p of plans) if (p.id && p.status === 'locked') dropSnapshot(p.id)
  }, [plans])

  const setFreezer = async (planId: string, keys: string[]) => {
    const plan = byId(planId)
    if (!plan) return
    plansRef.current = plansRef.current.map((p) => (p.id === planId ? { ...p, freezer: keys } : p))
    setPlans(plansRef.current)
    lastSave.current = Date.now()
    const save = (freezerSaves.current.get(planId) ?? Promise.resolve()).then(async () => {
      loads.saveStarted()
      try {
        await api.saveFreezer(planId, keys)
        lastSave.current = Date.now()
        if (loads.saveEnded()) await load().catch(() => {})
      } catch (e) {
        loads.saveEnded()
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
    const needsSide = loaded.dinners.filter((s) => days.includes(s.day) && s.main && !s.side && !s.staple)
    if (needsSide.length > 0) {
      const dates = needsSide.map((s) => s.date)
      const dinners = await plated(await getPools(loaded.settings, dates), loaded.settings, loaded.dinners, needsSide.map((s) => s.day), around(loaded))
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
      const dinners = plan.dinners.map((s) => (s.day === day ? { ...s, [part]: recipe, ...(part === 'main' ? { staple: null, topping: null } : {}) } : s))
      if (part === 'main') Object.assign(dinners.find((s) => s.day === day)!, await plateFor(plan, dinners, day, recipe))
      remember(dinners)
      markSwapped([day])
      await persist({ ...plan, dinners })
    })
  }

  return {
    plans, loaded, busy, error, swapped, stage, redoing, addingSides, sideErrors,
    create, shuffle, shuffleRest, setMain, shufflePart, shuffleStaple, removeStaple, removeTopping, setAddon, setSauce, removeSide, setSide, removeDinner, moveDinner, reorderDinner, pushDinners, pushMissed, undoPush, closeGap, addDinner, addDayAfter, addDayBefore, swapRetired, remove, discard, restore, changeSettings, undoSettings, setStatus, startEdit, saveEdit, editOf, editChanged, revertEdit, leaveEdit, setFreezer, afterChat, putBack,
    reload: () => run(load),
  }
}

export type PlansState = ReturnType<typeof usePlans>

