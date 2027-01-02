import { Fragment, useEffect, useRef, useState } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { CategoryBadge, CategoryTile } from './CategoryBadge'
import { addonPart, dietDiffers, plateCategory, plateProteins } from './category'
import { Explore } from './Explore'
import { Calendar, ChefHat, Check, ChevronsRight, Clock, Close, Info, Loader, Plus, Right, Search, Shuffle, Trash } from './icons'
import { Logo } from './Logo'
import { dayTitle, dayWhen, pastDays, tonightState } from './tonight'
import { displayName, host, minutes, totalMinutes } from './recipeText'
import { PrepChips, type Prep } from './PrepChip'
import { cookMinutes, prepChips } from './prepTime'
import { retiredCountText, retiredDismissKey, retiredParts, retiredText } from './retired'
import { Toast, useTimedValue } from './Toast'
import { MoveSheet } from './MoveSheet'
import { StarsShown } from './Stars'
import { isDue, needsRating, PROMPT_DAYS } from './ratingPrompt'
import { dishDiet, limitOn, missingIncludes, overLimit, overTime, planDiets } from './planner'
import { useFavouriteIds } from './favourites'
import { favouriteCount } from '../supabase/functions/_shared/favourites'
import { LimitDial } from './DayLimits'
import { askClaude } from './chatBus'
import { useChatOff } from './chatPref'
import { useKcal } from './kcal'
import { dinnerKcal, withoutSide } from '../supabase/functions/_shared/kcal'
import { KcalNote } from './KcalNote'
import { SeasonLine } from './SeasonLine'
import { DIET_DAY_WORDS, type Diet } from '../supabase/functions/_shared/diet'
import { dinnerRecipeIds } from '../supabase/functions/_shared/planning'
import { capitalise, count, listText } from './text'
import { useAddonTips, type DinnerTips } from './addonTips'
import { nextTip } from '../supabase/functions/_shared/addons'
import { BackCloses, ConfirmSheet, Sheet, sheetOnTop } from './Sheet'
import { PageHeader } from './PageHeader'
import { PlainSheet, RecipeSheet, usePrefetchImages } from './RecipeSheet'
import { DinnerSwitch } from './DinnerSwitch'
import { DinnerCards } from './DinnerCards'
import { RateSheet } from './RateSheet'
import { SettingsLine, SettingsSheet } from './PlanSettings'
import { ActionStrip, StripStatus } from './ActionStrip'
import { type DayLimit, type Recipe, type Dinner, type Waits } from './types'
import { planPendingCount, type ListItem } from './shoppingLists'
import type { PlansState } from './usePlans'
import { addDays, dayHeading, dayNo, dayOfMonth, rangeLabel, shortDate, today as todayIn, weekdayName, weekdayNo } from './dates'
import { useMinute } from './useRatingPrompts'
import { defaultStart, dinnersText, firstDate, isDiscardable, isOpenPlan, isReady, lastDate, leadingRows, planRows } from './plans'
import { CreateSheet } from './CreateSheet'
import { OVERVIEW_HASH, OVERVIEW_PARAM, overviewRows, planHash, planView, type DinnerRequest, type PlanView, type OverviewRow } from './planView'
import { isRecalled, leaveRecalled } from './route'
import { freeDayBefore, isMissed, missedHint, pushHint, pushMissed as pushMissedPlan, reorderMoves } from './adjust'
import { dropDates, dropText } from './dinnerDrag'
import { useDinnerDrag } from './useDinnerDrag'
import { FreezerLine, FreezerSheet, useFreezable } from './Freezer'
import { freezerChosen } from './haveStages'
import { useLoaded } from './useLoaded'
import { useHeld } from './useHeld'
import { useOverviewBack } from './useOverviewBack'
import { PlanTrash, TRASH_DAYS } from './PlanTrash'
import { MenuItem, MoreMenu } from './MoreMenu'
import { SuitTile } from './Suits'
import { REDO_TEXT, STAGE_TEXT, STAGES, type Stage } from './progress'
import { Collapse } from './Collapse'
import { stapleAmount, staplesKcal } from './staples'
import { fromSource, isFresh, stapleLabel, stapleVariant } from '../supabase/functions/_shared/staples'
import { dinnerParts, useAddonKit, useStapleCards, useStapleKit, type DinnerPart } from './dinnerParts'
import { boughtByDefault, boughtSauce, NO_SAUCES, sauceChoice, sauceOptions, type BoughtSauce, type Sauce, type SauceKit } from '../supabase/functions/_shared/sauces'
import './madplan.css'

type SheetState = null | { settings: string } | { delete: string } | { discard: string } | { create: true } | { day: number; tab: DinnerPart } | { move: number } | { rate: number }

/** `peek`: Sous stays open over the page, so the card goes to the top, above the popup. */
export type ShowDay = (day: number, peek?: boolean) => void
/** A dish Sous put on the plan, and the one it replaced, so the family can still see and undo it after the chat closes. */
export type SousMark = { day: number; part: 'main' | 'side'; from: string; to: string }
export type MarkSous = (marks: SousMark[]) => void
export type ChatPlanReport = (planId: string | null, showDay: ShowDay | null, mark?: MarkSous) => void

export function Madplan({ state, household, open: param, shopping, unratedDinners, thaw, onFreezer, openDinner, onOpened, onChatPlan, onReview }: {
  state: PlansState
  household: Household
  open?: string
  shopping: ListItem[]
  onFreezer: (planId: string, keys: string[]) => void
  unratedDinners: Dinner[]
  thaw: Map<string, string[]>
  openDinner?: DinnerRequest | null
  onOpened?: () => void
  onChatPlan?: ChatPlanReport
  onReview: () => void
}) {
  const { plans, loaded, busy, error, stage } = state
  const now = useMinute()
  const today = todayIn(now)
  const eaten = isDue(today, now, household.dinner_time)
  const open = plans.filter((p) => isOpenPlan(p, today))
  const settled = useHeld(plans, Boolean(stage))
  const version = settled.map((p) => `${p.id}:${p.status}:${p.dinners.length}`).join()
  const [pastTick, setPastTick] = useState(0)
  const pastKey = `${version}|${pastTick}`
  const past = usePastPlans(today, pastKey)
  const askedId = param !== undefined && param !== OVERVIEW_PARAM && !open.some((p) => p.id === param) ? param : undefined
  const askedPast = useAskedPlan(askedId, pastKey)
  const view = planView(open, param, loaded, today, askedPast)
  const recalledGone = view.kind === 'missing' && isRecalled(location.hash)
  useEffect(() => {
    if (recalledGone) leaveRecalled('madplan')
  }, [recalledGone])
  const shown = view.kind === 'plan' ? view.plan : null
  const titled = stage ? null : shown
  const closed = shown ? isClosed(shown, today) : false
  const { markFromOverview, goBack } = useOverviewBack(OVERVIEW_HASH, view.kind === 'overview')
  const redirect = view.kind === 'plan' && view.redirect ? view.plan.id : null
  useEffect(() => {
    if (!redirect) return
    if (sheetOnTop()) {
      history.replaceState(history.state, '', planHash(redirect))
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      return
    }
    history.replaceState(null, '', OVERVIEW_HASH)
    markFromOverview()
    location.hash = planHash(redirect)
  }, [redirect])
  const editId = shown?.id && !closed && shown.status === 'draft' && state.editOf(shown.id) ? shown.id : null
  const editChanged = editId ? state.editChanged(editId) : false
  const [leaveAsk, setLeaveAsk] = useState(false)
  const guarded = editChanged && !leaveAsk
  const back = () => (guarded ? history.back() : goBack())
  const cancelEdit = (planId: string) => {
    const saved = state.editOf(planId)
    const now = plans.find((p) => p.id === planId)
    if (!saved || !now) return
    if ([...(saved.freezer ?? [])].sort().join() !== [...(now.freezer ?? [])].sort().join()) onFreezer(planId, saved.freezer ?? [])
    state.revertEdit(planId)
  }
  const leaveAfter = (act: () => void) => {
    window.addEventListener('popstate', () => goBack(), { once: true })
    act()
    setLeaveAsk(false)
  }
  const shownId = shown?.id ?? null
  useEffect(() => () => {
    if (shownId) state.leaveEdit(shownId)
  }, [shownId])
  const [opening, setOpening] = useState<{ date: string; existing: Set<string | null> } | null>(null)
  const created = opening ? open.find((p) => p.id && !opening.existing.has(p.id) && p.dinners.some((s) => s.date === opening.date)) : undefined
  useEffect(() => {
    if (!created?.id) return
    setOpening(null)
    if (param === created.id || redirect === created.id) return
    if (param === OVERVIEW_PARAM) {
      markFromOverview()
      location.hash = planHash(created.id)
    } else if (param === undefined) {
      history.replaceState(null, '', OVERVIEW_HASH)
      markFromOverview()
      location.hash = planHash(created.id)
    } else {
      location.replace(planHash(created.id))
    }
  }, [created?.id])
  const [sheet, setSheet] = useState<SheetState>(null)
  useEffect(() => {
    if (!openDinner) return
    if ('show' in openDinner) showDay(openDinner.show)
    else showDay('rate' in openDinner ? openDinner.rate : openDinner.day, () => setSheet(openDinner))
    onOpened?.()
  }, [openDinner])
  const rated = useRef(false)
  useEffect(() => {
    const on = () => {
      rated.current = true
    }
    window.addEventListener(api.REVIEW_CHANGED_EVENT, on)
    return () => window.removeEventListener(api.REVIEW_CHANGED_EVENT, on)
  }, [])
  useEffect(() => {
    if (sheet && 'tab' in sheet) return
    if (!rated.current) return
    rated.current = false
    state.reload()
    setPastTick((n) => n + 1)
  }, [sheet])
  const removePastDinner = (plan: Plan, day: number) => {
    api.savePlan({ ...plan, dinners: plan.dinners.filter((s) => s.day !== day) }).then((id) => {
      if (!id) location.replace(OVERVIEW_HASH)
      setPastTick((n) => n + 1)
      state.reload()
    }).catch(() => {})
  }
  const [picking, setPicking] = useState<{ day: number; part: 'main' | 'side' } | null>(null)
  const [refusal, showRefusal] = useTimedValue<string>()
  const tell = (refused: string | null) => {
    if (refused) showRefusal(refused)
  }
  const [saved, showSaved, hideSaved] = useTimedValue<string>(8000)
  const [deleted, showDeleted, hideDeleted] = useTimedValue<string>(8000)
  const [discarded, showDiscarded] = useTimedValue<true>()
  const [swaps, showSwaps, hideSwaps] = useTimedValue<{ before: Plan; n: number }>(8000)
  const [pushed, showPushed, hidePushed] = useTimedValue<{ before: Plan[]; text: string }>(8000)
  const [trashTick, setTrashTick] = useState(0)
  const listsTrash = view.kind === 'overview' || view.kind === 'empty'
  const trash = useLoaded<api.TrashedPlan[]>(() => (listsTrash ? api.trashedPlans() : null), [listsTrash, version, trashTick], [])
  const restore = (planId: string) => {
    hideDeleted()
    state.restore(planId).then(() => {
      setTrashTick((n) => n + 1)
      setPastTick((n) => n + 1)
    })
  }
  const [flash, setFlash] = useState<number | null>(null)
  const dishIds = settled.filter((p) => isOpenPlan(p, today)).flatMap((p) => dinnerRecipeIds(p.dinners))
  const prePrep = usePrePrep(dishIds)
  usePrefetchImages(dishIds)
  const showDay = (day: number, thenOpen?: () => void, peek = false) => {
    setFlash(day)
    setTimeout(() => {
      document.querySelector(`.plan-group [data-day="${day}"]`)?.scrollIntoView({ block: peek ? 'start' : 'center', behavior: thenOpen ? 'instant' : 'smooth' })
      thenOpen?.()
      setTimeout(() => setFlash((f) => (f === day ? null : f)), 1600)
    }, 60)
  }
  const start = defaultStart(plans, today, eaten)
  const chatPlan = shown?.id && !closed ? shown : undefined
  const showDayRef = useRef(showDay)
  showDayRef.current = showDay
  const [sousMarks, setSousMarks] = useState<Record<string, SousMark[]>>({})
  const chatPlanId = view.kind === 'plan' ? chatPlan?.id ?? 'none' : null
  useEffect(() => {
    const markSous: MarkSous = (marks) => {
      if (!chatPlanId || chatPlanId === 'none') return
      setSousMarks((all) => {
        const kept = (all[chatPlanId] ?? []).filter((m) => !marks.some((n) => n.day === m.day && n.part === m.part))
        return { ...all, [chatPlanId]: [...kept, ...marks] }
      })
    }
    onChatPlan?.(chatPlanId, (day, peek) => showDayRef.current(day, undefined, peek), markSous)
  }, [chatPlanId])
  const undoSous = (planId: string, m: SousMark) => {
    setSousMarks((all) => ({ ...all, [planId]: (all[planId] ?? []).filter((x) => x !== m) }))
    state.putBack(m.day, m.part, m.from)
  }
  useEffect(() => () => onChatPlan?.(null, null), [])
  const pendingDates = new Set(unratedDinners.map((s) => s.date))
  const openFromOverview = (day?: number) => {
    markFromOverview()
    if (day !== undefined) setSheet({ day, tab: 'main' })
  }
  const [pastAll, setPastAll] = useState(false)
  const [pastOpen, setPastOpen] = useState(() => sessionStorage.getItem('past-open') === '1')
  const pastShown = pastAll ? past.list?.plans ?? [] : (past.list?.plans ?? []).slice(0, PAST_FEW)
  const pastHidden = !pastAll && (past.list?.plans.length ?? 0) > PAST_FEW
  const newPlan = (
    <div className="actions new-plan">
      <button className="btn primary" disabled={busy} onClick={() => setSheet({ create: true })}>
        {busy ? <Loader /> : <Plus />}Ny madplan fra {shortDate(start)}
      </button>
    </div>
  )
  const chatOff = useChatOff()
  const ask = household.llm_enabled && !chatOff
  const dayActions = (day: number) => {
    const hit = find(day)
    return (
      <>
        <MenuItem icon={<Calendar />} disabled={busy} onClick={() => setSheet({ move: day })}>Flyt</MenuItem>
        <MenuItem icon={<ChevronsRight />} disabled={busy} hint={hit ? pushHint(hit.plan, hit.dinner.date) : undefined} onClick={() => {
          setSheet(null)
          tell(state.pushDinners(day))
        }}>Skub en dag</MenuItem>
        <MenuItem icon={<Trash />} danger disabled={busy} onClick={() => {
          setSheet(null)
          removeDinner(day)
        }}>Fjern middagen</MenuItem>
      </>
    )
  }
  const cardMenu = (day: number) => (
    <>
      <MenuItem icon={<Search />} disabled={busy} onClick={() => setPicking({ day, part: 'main' })}>Vælg selv</MenuItem>
      {ask && <MenuItem icon={<ChefHat />} disabled={busy} onClick={askClaude}>Spørg Sous</MenuItem>}
      {dayActions(day)}
    </>
  )
  const sideActions = (day: number) => (
    <MenuItem icon={<Trash />} danger disabled={busy} onClick={() => {
      setSheet(null)
      state.removeSide(day)
    }}>Fjern tilbehør</MenuItem>
  )
  const stapleCards = useStapleCards((shown ? [shown, ...plans] : plans).flatMap((p) => p.dinners.flatMap((d) => [d.staple?.recipe_id, d.topping?.recipe_id])))
  const find = (day: number) => {
    for (const plan of shown ? [shown, ...plans] : plans) {
      const dinner = plan.dinners.find((s) => s.day === day)
      if (dinner) return { plan, dinner }
    }
    return null
  }
  const sheetPlan = sheet && 'tab' in sheet ? find(sheet.day)?.plan : undefined
  const stapleKit = useStapleKit(sheetPlan?.settings.avoid ?? [], Boolean(sheetPlan))
  const sheetSauces = useSauces(sheetPlan?.settings.avoid ?? [], Boolean(sheetPlan))
  const addons = useAddonKit(sheetPlan?.settings.avoid ?? [], Boolean(sheetPlan))
  const missedStart = eaten ? addDays(today, 1) : today
  const recentRated = [...new Set(plans.flatMap((p) => p.dinners)
    .filter((s) => s.date < today && s.date >= addDays(today, -PROMPT_DAYS))
    .flatMap((s) => [s.main, s.side])
    .filter((r): r is Recipe => Boolean(r && (r.rating != null || r.review_deleted)))
    .map((r) => r.id))].sort()
  const ratedOn = useRatedOn(recentRated)
  /** A missed dinner's Skub en dag lands it on today; other dinners keep the usual one. */
  const missedMenu = (plan: Plan, dinner: Dinner) => {
    if (!isOpenPlan(plan, today) || !isMissed(dinner, today, ratedOn)) return null
    const r = pushMissedPlan(plans, plan, dinner.date, missedStart, today)
    return (
      <MoreMenu disabled={busy}>
        <MenuItem icon={<ChevronsRight />} disabled={busy} hint={missedHint(r, today)} onClick={() => {
          setSheet(null)
          const done = state.pushMissed(dinner.day, missedStart)
          if (!done) return
          if ('refused' in done) return tell(done.refused)
          showPushed({ before: done.before, text: `${capitalise(weekdayName(dinner.date))} → ${missedStart === today ? 'i dag' : 'i morgen'}.` })
          showDay(dayNo(missedStart))
        }}>Skub en dag</MenuItem>
      </MoreMenu>
    )
  }
  const removeDinner = (day: number) => {
    const hit = find(day)
    if (hit && hit.plan.dinners.length === 1 && param === hit.plan.id) location.replace(OVERVIEW_HASH)
    state.removeDinner(day)
  }

  return (
    <>
      <p className="sr-only" role="status">{saved ? 'Madplanen er gemt.' : ''}</p>
      <PlanHead view={view} param={param} stage={Boolean(stage)} titled={titled} closed={closed} saved={saved} household={household.name} onBack={back} />

      {error && <p className="error">{error}</p>}
      {guarded && <BackCloses onClose={() => setLeaveAsk(true)} />}
      {leaveAsk && editId && (
        <Sheet onClose={() => setLeaveAsk(false)} title="Gem ændringer?" size="s" closeX={false} className="confirm-sheet leave-edit"
          footer={<>
            <button type="button" className="link-btn danger" disabled={busy || state.addingSides.size > 0} onClick={() => leaveAfter(() => cancelEdit(editId))}>Kassér ændringer</button>
            <button type="button" className="btn primary" disabled={busy || Boolean(shown?.dinners.some((d) => !d.main))} onClick={() => leaveAfter(() => state.saveEdit(editId))}>Gem</button>
          </>}>{null}</Sheet>
      )}
      {stage ? <Making stage={stage} /> : <>
      {view.kind === 'loading' && (
        <div className="plan-loading quiet-load" role="status">
          <span className="sr-only">Henter madplanerne…</span>
          <ol className="ghost-week" aria-hidden="true">
            {[0, 1, 2].map((i) => <li key={i}><span /><span /><span /></li>)}
          </ol>
        </div>
      )}
      {view.kind === 'missing' && !recalledGone && (
        <div className="gone-page">
          <p>Madplanen findes ikke længere.</p>
          <button className="btn compact" onClick={goBack}>Til Madplaner</button>
        </div>
      )}
      {loaded && open.length === 0 && !busy && view.kind !== 'missing' && (
        <div className="empty-plan">
          <div className="empty-body">
            <Logo className="empty-logo" />
            <p className="empty-title">Ingen middage planlagt.</p>
            <ol className="empty-steps">
              <li><Calendar /><span>Vælg aftener</span></li>
              <li><Shuffle /><span>Få retter, der passer jer</span></li>
              <li><Check /><span>Indkøbslisten laver sig selv</span></li>
            </ol>
            <div className="empty-actions">
              <button className="btn primary large" onClick={() => setSheet({ create: true })}><Plus />Ny madplan</button>
            </div>
          </div>
        </div>
      )}

      {view.kind === 'overview' && (
        <>
          <PlanCards rows={overviewRows(open, pendingDates, today, shopping)} onOpen={openFromOverview} />
          {newPlan}
        </>
      )}

      {shown && (
        <PlanDetail
          key={shown.id ?? 'new'}
          plan={shown}
          household={household}
          state={state}
          editing={editId === shown.id}
          editChanged={editChanged}
          onCancelEdit={() => cancelEdit(shown.id!)}
          onRemove={removeDinner}
          shopping={shopping}
          onFreezer={onFreezer}
          now={now}
          today={today}
          eaten={eaten}
          thaw={thaw}
          prePrep={prePrep}
          flash={flash}
          closed={closed}
          onSheet={setSheet}
          onTell={tell}
          onSaved={showSaved}
          just={saved === shown.id}
          sousMarks={(shown.id && sousMarks[shown.id]) || NO_MARKS}
          onSousUndo={(m) => shown.id && undoSous(shown.id, m)}
          onPick={(day) => setPicking({ day, part: 'main' })}
          menu={cardMenu}
          onReview={onReview}
        />
      )}

      {(view.kind === 'overview' || view.kind === 'empty') && past.list && past.list.plans.length > 0 && (
        <section className="past-plans" aria-labelledby="past-plans-title">
          <h2 className="past-title">
            <button id="past-plans-title" className="past-toggle" aria-expanded={pastOpen} aria-controls="past-plans-list" onClick={() => {
              sessionStorage.setItem('past-open', pastOpen ? '0' : '1')
              setPastOpen(!pastOpen)
            }}>
              Tidligere madplaner<Right />
            </button>
          </h2>
          <Collapse id="past-plans-list" open={pastOpen}>
            <PlanCards rows={overviewRows(pastShown, pendingDates, today)} past onOpen={openFromOverview} />
            {pastHidden ? (
              <button className="link-btn past-more" onClick={() => setPastAll(true)}>Vis flere</button>
            ) : past.list.more && <button className="link-btn past-more" onClick={past.more}>Vis ældre</button>}
          </Collapse>
        </section>
      )}
      {listsTrash && <PlanTrash plans={trash} busy={busy} onRestore={restore} />}
      </>}

      {sheet && 'create' in sheet && (
        <CreateSheet
          plans={plans}
          today={today}
          eaten={eaten}
          household={household}
          onClose={() => setSheet(null)}
          onCreate={(dates, settings, replace) => {
            setSheet(null)
            const first = dates.filter((d) => d >= today).sort()[0]
            setOpening(first ? { date: first, existing: new Set(plans.map((p) => p.id)) } : null)
            state.create(dates, settings, replace)
          }}
        />
      )}
      {sheet && 'settings' in sheet && (() => {
        const plan = plans.find((p) => p.id === sheet.settings)
        if (!plan) return null
        return (
          <SettingsSheet
            settings={plan.settings}
            dates={plan.dinners.filter((d) => d.date >= today).map((d) => d.date)}
            householdAvoid={household.avoid}
            householdGroups={household.avoid_groups}
            unmet={missingIncludes(plan.dinners, plan.settings.include)}
            onClose={() => setSheet(null)}
            onApply={(s) => {
              setSheet(null)
              hideSwaps()
              state.changeSettings(plan.id!, s).then((days) => {
                if (days) showSwaps({ before: plan, n: days.length })
              })
            }}
          />
        )
      })()}
      {sheet && 'delete' in sheet && (() => {
        const plan = plans.find((p) => p.id === sheet.delete)
        if (!plan) return null
        return (
          <ConfirmSheet onClose={() => setSheet(null)} label="Slet madplanen" title={`Slet madplanen (${dinnersText(plan.dinners.length)})?`} action="Slet madplanen" onConfirm={() => {
            setSheet(null)
            if (param === plan.id) location.replace(OVERVIEW_HASH)
            state.remove(plan.id!).then((ok) => {
              if (!ok) return
              hideSaved()
              showDeleted(plan.id!)
              setTrashTick((n) => n + 1)
            })
          }}>
            <p className="confirm-text">Sletter {rangeLabel(firstDate(plan), lastDate(plan))} med retter{isReady(plan) ? ' og indkøb' : ''}. Kan gendannes i {TRASH_DAYS} dage.</p>
          </ConfirmSheet>
        )
      })()}
      {sheet && 'discard' in sheet && (() => {
        const plan = plans.find((p) => p.id === sheet.discard)
        if (!plan) return null
        return (
          <ConfirmSheet onClose={() => setSheet(null)} title="Kassér forslaget?" action="Kassér" onConfirm={() => {
            setSheet(null)
            if (param === plan.id) location.replace(OVERVIEW_HASH)
            state.discard(plan.id!).then((ok) => {
              if (!ok) return
              hideSaved()
              hideDeleted()
              showDiscarded(true)
            })
          }}>
            <p className="confirm-text">Kan ikke gendannes.</p>
          </ConfirmSheet>
        )
      })()}
      {sheet && 'rate' in sheet && (() => {
        const dinner = find(sheet.rate)?.dinner
        if (!dinner?.main) return null
        return <RateSheet dinner={dinner} onClose={() => setSheet(null)} onRecipe={(side) => setSheet({ day: dinner.day, tab: side && dinner.side ? 'side' : 'main' })} />
      })()}
      {sheet && 'tab' in sheet && (() => {
        const hit = find(sheet.day)
        if (!hit) return null
        const { plan, dinner } = hit
        const parts = dinnerParts(dinner, stapleCards, dinner.addonAdded && dinner.addonId ? addons?.get(dinner.addonId) ?? null : null)
        const part = parts.find((p) => p.key === sheet.tab)
        if (!part) return null
        const past = dinner.date < today
        const editable = plan.status === 'draft' && !past
        const isMain = part.key === 'main'
        const isSide = part.key === 'side'
        const extra = !isMain && !isSide
        const plain = part.key === 'staple' ? dinner.staple : part.key === 'topping' ? dinner.topping : null
        const bar = parts.length > 1 ? (
          <>
            <DinnerSwitch parts={parts} tab={part.key} onTab={(tab) => setSheet({ day: sheet.day, tab })} />
            <DinnerCards parts={parts} tab={part.key} onTab={(tab) => setSheet({ day: sheet.day, tab })} />
          </>
        ) : undefined
        const source = part.key === 'staple' && plain && fromSource(dinner.main, plain) && host(dinner.main!.source_url)
        const sourceWords = source && plain ? stapleLabel(dinner.main, plain) : null
        const shuffle = isMain || isSide ? () => state.shufflePart(sheet.day, isSide ? 'side' : 'main')
          : part.key === 'staple' || isFresh(plain) ? () => state.shuffleStaple(dinner.day, part.key === 'topping' ? 'topping' : 'staple')
          : undefined
        const variant = part.key === 'staple' && plain && stapleKit ? stapleVariant(stapleKit, plain, planDiets(plan.dinners, plan.settings).get(dinner.day)) : null
        const addedSauce = part.key === 'sauce' && dinner.main ? sheetSauces.sauces.find((x) => x.id === dinner.sauceId) ?? null : null
        const product = addedSauce && boughtSauce(sheetSauces, addedSauce, dishDiet(dinner.main!), planDiets(plan.dinners, plan.settings).get(dinner.day))
        const bought = Boolean(product && dinner.sauceBought)
        const formLabel = `Byt til ${bought ? 'hjemmelavet' : 'købt'}`
        const plainActions = (
          <MenuItem icon={<Trash />} danger disabled={busy} onClick={() => {
            setSheet(null)
            if (part.key === 'topping') state.removeTopping(dinner.day)
            else if (part.key === 'addon') state.setAddon(dinner.day, dinner.addonId!, false)
            else if (part.key === 'sauce') state.setSauce(dinner.day, dinner.sauceId ?? null, null)
            else state.removeStaple(dinner.day)
          }}>Fjern</MenuItem>
        )
        const recipe = part.recipe
        if (!recipe) {
          const item = part.plain!
          return (
            <PlainSheet
              name={part.name}
              item={part.name.toLowerCase()}
              amount={stapleAmount(item, household.servings, household.adults + household.child_ages.length)}
              kcal={item.kcal ?? null}
              bar={bar}
              editable={editable}
              dayActions={plainActions}
              onClose={() => setSheet(null)}
            />
          )
        }
        return (
          <RecipeSheet
            recipe={recipe}
            staple={plain}
            ingredientAction={(variant && editable && (
              <button type="button" className="btn small variant-swap" disabled={busy} aria-label={`Byt til ${variant.name}`} onClick={() => { state.shuffleStaple(dinner.day, 'variant') }}>
                <Shuffle />{`Byt til ${variant.name}`}
              </button>
            )) || (product && editable && (
              <button type="button" className="btn small variant-swap" disabled={busy} aria-label={formLabel} onClick={() => { state.setSauce(dinner.day, dinner.sauceId ?? null, dinner.sauce ?? null, !bought) }}>
                <Shuffle />{formLabel}
              </button>
            ))}
            bar={bar}
            footer={(
              <>
                {dinner.side && isMain && (
                  <button className="link-btn next-dish" onClick={() => setSheet({ day: sheet.day, tab: 'side' })}>
                    Tilbehør: <strong>{displayName(dinner.side.name)}</strong>
                  </button>
                )}
                {past && !extra && (plan.status === 'draft' || (closed && plan === shown)) && (
                  <button className="link-btn with-icon danger remove-dinner" onClick={() => {
                    setSheet(null)
                    if (closed && plan === shown) removePastDinner(plan, dinner.day)
                    else removeDinner(dinner.day)
                  }}><Trash />Fjern middagen</button>
                )}
              </>
            )}
            household={household}
            servings={household.servings}
            thaw={past || extra ? undefined : thaw.get(recipe.id)}
            preps={extra ? undefined : dishPreps(dinner, recipe, past, now, household.dinner_time, prePrep, thaw)}
            ready={isReady(plan) || past}
            editable={editable}
            kcalNoSide={isMain && withoutSide(dinner.main!, dinner.side, dinner.staple)}
            onClose={() => setSheet(null)}
            dayActions={editable && (isMain ? dayActions(dinner.day) : isSide ? sideActions(dinner.day) : plainActions)}
            actions={isMain && missedMenu(plan, dinner)}
            notice={bought ? <p className="staple-source">Købes færdig: {product!.name}</p> : extra ? source && plain && <p className="staple-source">{sourceWords !== plain.name ? `${source} foreslår ${sourceWords}` : `Foreslået af ${source}`}</p> : retiredText(recipe) && (
              <p className="retired-note sheet-note">
                <span>{retiredText(recipe)}</span>
              </p>
            )}
            shuffleLabel={isMain ? 'Byt ret' : 'Byt tilbehør'}
            onShuffle={shuffle}
            onSearch={extra ? undefined : () => {
              setSheet(null)
              setPicking({ day: sheet.day, part: isSide ? 'side' : 'main' })
            }}
          />
        )
      })()}
      {sheet && 'move' in sheet && (() => {
        const hit = find(sheet.move)
        if (!hit) return null
        return (
          <MoveSheet
            plans={plans}
            plan={hit.plan}
            dinner={hit.dinner}
            today={today}
            onClose={() => setSheet(null)}
            onMove={(to) => {
              setSheet(null)
              const refused = state.moveDinner(hit.dinner.day, to)
              tell(refused)
              if (!refused) showDay(dayNo(to))
            }}
          />
        )
      })()}
      {refusal && <div className="toast plan-refused" role="status"><span>{refusal}</span></div>}
      {discarded && !refusal && !deleted && <div className="toast plan-note" role="status"><span>Forslaget er kasseret.</span></div>}
      {deleted && !refusal && <Toast className="plan-deleted" text="Madplanen er slettet." onAction={() => restore(deleted)} />}
      {swaps && !refusal && !deleted && <Toast className="plan-swaps" text={swaps.n ? `${count(swaps.n, 'ret', 'retter')} byttet.` : 'Ingen retter byttet.'} onAction={() => {
        hideSwaps()
        state.undoSettings(swaps.before)
      }} />}
      {pushed && !refusal && !deleted && <Toast className="plan-pushed" text={pushed.text} onAction={() => {
        hidePushed()
        state.undoPush(pushed.before)
      }} />}
      {picking !== null && (() => {
        const { day, part } = picking
        const hit = find(day)
        const replaced = hit && (part === 'side' ? hit.dinner.side : hit.dinner.main)
        const diet = hit && planDiets(hit.plan.dinners, hit.plan.settings).get(day)
        const limit = hit && part === 'main' ? limitOn(hit.plan.settings, hit.dinner.date) : null
        const note = [replaced && `I stedet for ${displayName(replaced.name)}`, diet && DIET_DAY_WORDS[diet].day.toLowerCase(), limit && `højst ${limit} min`].filter(Boolean).join(' · ')
        return (
          <div className="picker-layer">
            <div className="app">
              <Explore
                household={household}
                pick={{
                  label: hit ? shortDate(hit.dinner.date) : '',
                  note,
                  part,
                  rules: { diet: diet ? FILTER_DIET[diet] : '', maxMinutes: limit },
                  onClose: () => setPicking(null),
                  onPick: (r) => {
                    setPicking(null)
                    if (part === 'side') state.setSide(day, r)
                    else state.setMain(day, r)
                  },
                }}
              />
            </div>
          </div>
        )
      })()}
    </>
  )
}

const PAST_PAGE = 10
const PAST_FEW = 3
const FILTER_DIET = { vegan: 'vegansk', veg: 'vegetar', pesc: 'pescetar' } as const
const NO_MARKS: SousMark[] = []
const NO_CARDS: ReadonlyMap<string, Recipe> = new Map()

const isClosed = (plan: Plan, today: string) => plan.dinners.length > 0 && lastDate(plan) < today

/** When this person rated these dishes, reloaded whenever a rating changes. */
function useRatedOn(ids: string[]): Map<string, string> {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const changed = () => setTick((t) => t + 1)
    window.addEventListener(api.REVIEW_CHANGED_EVENT, changed)
    return () => window.removeEventListener(api.REVIEW_CHANGED_EVENT, changed)
  }, [])
  return useLoaded(() => api.ratedOn(ids), [ids.join(), tick], new Map<string, string>())
}

function usePastPlans(today: string, key: string) {
  const [count, setCount] = useState(PAST_PAGE)
  const list = useLoaded<{ plans: Plan[]; more: boolean } | null>(() => api.pastPlans(today, count), [today, count, key], null, (l) => l ?? { plans: [], more: false })
  return { list, more: () => setCount((c) => c + PAST_PAGE) }
}

function useAskedPlan(id: string | undefined, key: string): Plan | null | undefined {
  const got = useLoaded<{ id: string; plan: Plan | null } | null>(() => id ? api.planById(id).then((plan) => ({ id, plan }), () => ({ id, plan: null })) : null, [id, key], null)
  return id && got?.id === id ? got.plan : undefined
}

function PlanCards({ rows, past = false, onOpen }: { rows: OverviewRow[]; past?: boolean; onOpen: (day?: number) => void }) {
  return (
    <ul className={`ov-cards${past ? ' past' : ''}`}>
      {rows.map((row) => (
        <li key={row.id} className={`ov-card plan-row${row.ready ? ' ready' : ''}`}>
          <a className="plan-row-head" href={planHash(row.id)} onClick={() => onOpen()}>
            <span className="ov-title plan-row-title">
              <strong>{rangeLabel(row.first, row.last)}</strong>
            </span>
            {!past && <PlanStatus ready={row.ready} />}
            <span className="ov-notes plan-row-notes">
              {row.rate && <span className="plan-rate">Mangler bedømmelse</span>}
              {row.notes.map((n) => <span key={n}>{n}</span>)}
            </span>
            <span className="plan-row-go" aria-hidden="true"><Right /></span>
          </a>
          <ol className="plan-strip" aria-label={dinnersText(row.dinners)}>
            {row.days.map((d) => (
              <li key={d.date}>
                <span className={`strip-dinner cat-${d.cat}${d.today ? ' today' : ''}${d.past ? ' done' : ''}`}>
                  <span className="strip-when">{d.today ? 'I aften' : dayHeading(d.date)}</span>
                  <span className="strip-dish">
                    <CategoryTile cat={d.cat} className="strip-tile" />
                    {past ? (
                      <span className="strip-text">
                        <span className="strip-name">{d.dish ?? 'Ingen ret'}{d.dishRating != null && <>{' '}<StarsShown value={d.dishRating} /></>}</span>
                        {d.side && <span className="strip-side">+ {d.side}{d.sideRating != null && <>{' '}<StarsShown value={d.sideRating} /></>}</span>}
                      </span>
                    ) : <span className="strip-name">{d.dish ?? 'Ingen ret'}</span>}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ul>
  )
}

export function PlanHead({ view, param, stage, titled, closed, saved, household, onBack }: {
  view: PlanView
  param: string | undefined
  stage: boolean
  titled: Plan | null
  closed: boolean
  saved: string | null | undefined
  household: string
  onBack: () => void
}) {
  const loading = view.kind === 'loading' && param !== OVERVIEW_PARAM
  const trail = titled && !closed && <PlanStatus ready={isReady(titled)} just={saved === titled.id} />
  const range = titled && rangeLabel(firstDate(titled), lastDate(titled))
  if ((view.kind === 'plan' && view.back) || view.kind === 'missing' || stage || (loading && param !== undefined)) {
    return (
      <PageHeader
        className="madplan-head"
        compact
        truncate
        back={{ label: 'Madplaner', name: 'Tilbage til Madplaner', onClick: onBack }}
        title={range || (stage ? 'Ny madplan' : loading ? '\u00a0' : 'Madplan')}
        trail={trail}
        sub={household}
      />
    )
  }
  return <PageHeader title={range || (loading ? '\u00a0' : 'Madplaner')} className="madplan-head" truncate={Boolean(titled)} trail={trail} sub={household} />
}

function PlanStatus({ ready, just = false }: { ready: boolean; just?: boolean }) {
  return ready
    ? <span className={`plan-status ready${just ? ' just' : ''}`}><Check />Gemt</span>
    : <span className="plan-status">Forslag</span>
}


function PlanDetail({ plan, household, state, editing, editChanged, onCancelEdit, onRemove, shopping, onFreezer, now, today, eaten, thaw, prePrep, flash, closed, onSheet, onTell, onSaved, just, sousMarks, onSousUndo, onPick, menu, onReview }: {
  plan: Plan
  household: Household
  state: PlansState
  editing: boolean
  editChanged: boolean
  onCancelEdit: () => void
  onRemove: (day: number) => void
  shopping: ListItem[]
  onFreezer: (planId: string, keys: string[]) => void
  now: Date
  today: string
  eaten: boolean
  thaw: Map<string, string[]>
  prePrep: Record<string, Waits>
  flash: number | null
  closed: boolean
  onSheet: (s: SheetState) => void
  onTell: (refused: string | null) => void
  onSaved: (planId: string) => void
  just: boolean
  sousMarks: SousMark[]
  onSousUndo: (m: SousMark) => void
  onPick: (day: number) => void
  menu: (day: number) => React.ReactNode
  onReview: () => void
}) {
  const { busy, swapped, redoing, addingSides, sideErrors } = state
  const sidePending = addingSides.size > 0
  const [askCancel, setAskCancel] = useState(false)
  const [stuck, showStuck, clearStuck] = useTimedValue<number>(6000)
  const sheet = (s: SheetState) => {
    clearStuck()
    onSheet(s)
  }
  const pick = (day: number) => {
    clearStuck()
    onPick(day)
  }
  const ready = isReady(plan)
  const draft = !ready && !closed
  const leading = closed ? [] : leadingRows(state.plans, plan, today, eaten)
  const rows = [...leading, ...planRows(plan)]
  const diets = planDiets(plan.dinners, plan.settings)
  const tipsOf = useAddonTips(plan, diets)
  const sauces = useSauces(plan.settings.avoid)
  const productOf = (d: Dinner, x: Sauce | null) => (x && d.main ? boughtSauce(sauces, x, dishDiet(d.main), diets.get(d.day)) : null)
  const sauceFor = (d: Dinner): DinnerSauces => {
    const choice = sauceChoice(d.main ? sauceOptions(sauces, d, dishDiet(d.main), diets.get(d.day)) : [], d.sauceId)
    const product = productOf(d, choice.shown)
    const byDefault = Boolean(d.main && choice.shown && boughtByDefault(d.main, choice.shown, product, limitOn(plan.settings, d.date)))
    return { ...choice, product, byDefault }
  }
  const kcal = useKcal(plan.dinners.flatMap((d) => [d.main?.id, d.side?.id]), plan.dinners.some((d) => d.staple || d.topping))
  const kcalFor = (d: Dinner) => {
    if (!kcal || !d.main) return null
    const addon = d.addonAdded ? tipsOf(d).shown?.addon : null
    if (d.addonAdded && !addon) return null
    const sauce = d.sauceAdded ? sauces.sauces.find((x) => x.id === d.sauceId) ?? null : null
    if (d.sauceAdded && !sauce) return null
    const product = d.sauceBought ? productOf(d, sauce) : null
    const value = dinnerKcal({ ...d, addon, sauce: product ? { kcal: product.kcal } : sauce }, kcal.recipes, staplesKcal(kcal.staples, [d.staple, d.topping], household.servings))
    return value == null ? null : <KcalNote kcal={value} noSide={withoutSide(d.main, d.side, d.staple)} mealType={d.side || d.staple ? null : d.main.meal_type} />
  }
  const addSauce = (day: number, s: Sauce, bought: boolean) =>
    api.recipeCards([s.id]).then((cards) => {
      const recipe = cards.get(s.id)
      if (recipe) state.setSauce(day, s.id, recipe, bought)
    }).catch(() => {})
  const retired = retiredParts(plan.dinners).filter((h) => h.day >= dayNo(today))
  const retiredKey = retiredDismissKey(plan.id ?? 'new', retired)
  const [retiredSeen, setRetiredSeen] = useState<string | null>(null)
  const showRetiredBanner = draft && retired.length > 0 && retiredSeen !== retiredKey && !localStorage.getItem(retiredKey)
  const closeRetiredBanner = () => {
    localStorage.setItem(retiredKey, '1')
    setRetiredSeen(retiredKey)
  }
  const past = pastDays(rows, today)
  const ahead = rows.filter((r) => r.date >= today)
  const [pastOpen, setPastOpen] = useState(closed)
  useEffect(() => {
    if (flash !== null && past?.rows.some((r) => r.dinner.day === flash)) setPastOpen(true)
  }, [flash])
  const missing = draft ? missingIncludes(plan.dinners, plan.settings.include) : []
  const favDays = draft ? plan.settings.favDays ?? 0 : 0
  const favourites = useFavouriteIds(favDays > 0)
  const favHave = favourites ? favouriteCount(plan.dinners, favourites) : favDays
  const [said, say] = useTimedValue<string>()
  const { rootRef, drag } = useDinnerDrag(
    draft && !busy && !sidePending && Boolean(plan.id),
    (from) => dropDates(state.plans, plan, from, today),
    (from, to) => {
      const r = reorderMoves(state.plans, plan, from, to, today)
      return 'refused' in r ? [] : r.moves
    },
    (from, to) => {
      const refused = state.reorderDinner(dayNo(from), to)
      onTell(refused)
      if (!refused) say(dropText(to))
      return !refused
    },
  )
  const freezer = useFreezable(plan, household)
  const [freezerOpen, setFreezerOpen] = useState(false)
  const dragClass = (date: string) => !drag ? '' : date === drag.from ? ' dragging' : date === drag.to ? ' drop-target' : drag.ok.has(date) ? ' drop-ok' : ' drop-no'

  const emptyDay = plan.dinners.find((d) => !d.main)
  const stuckDay = stuck !== null ? plan.dinners.find((d) => d.day === stuck) : undefined
  useEffect(() => {
    if (stuck === null) return
    const drop = () => clearStuck()
    window.addEventListener('scroll', drop, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', drop, { capture: true })
  }, [stuck])
  const pending = ready && plan.id ? planPendingCount(shopping, plan.id) : 0
  const scrollTo = (date: string) => document.querySelector(`.plan-group [data-date="${date}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const pastFold = past && (
    <section className={`past-days${pastOpen ? ' open' : ''}`} aria-label="Tidligere dage">
      <button className="past-days-head" aria-expanded={pastOpen} aria-controls="past-days-list" onClick={() => setPastOpen(!pastOpen)}>
        <span className="past-tiles">
          {past.rows.map((r) => <CategoryTile key={r.date} cat={plateCategory(r.dinner)} />)}
        </span>
        <span className="past-label">
          <strong>{past.label}</strong> · spist
          {past.toRate > 0 && <span className="past-rate">{past.toRate} at bedømme</span>}
        </span>
        <Right />
      </button>
      <Collapse open={pastOpen}>
        <ol id="past-days-list" className="past-list">
          {past.rows.map(({ date, dinner }) => <PastDay key={date} date={date} dinner={dinner} flash={flash === dinner.day} onSheet={onSheet} />)}
        </ol>
      </Collapse>
    </section>
  )

  return (
    <section ref={rootRef} className={`plan-group${ready ? ' ready' : ''}${drag ? ' drag-on' : ''}`} aria-label={`Madplan ${rangeLabel(firstDate(plan), lastDate(plan))}`}>
      {freezerOpen && plan.id && (
        <FreezerSheet items={freezer.freezable} chosen={plan.freezer ?? []} onChange={(keys) => onFreezer(plan.id!, keys)} onClose={() => setFreezerOpen(false)} />
      )}
      {draft && plan.id && (
        <section className="plan-tools draft-tools" aria-label="Madplanen">
          <SettingsLine settings={plan.settings} dates={plan.dinners.map((d) => d.date)} unmet={missing} favHave={favHave} onOpen={() => sheet({ settings: plan.id! })} />
          {editing && freezerChosen(plan, freezer.freezable, shopping) && (
            <FreezerLine chosen={freezer.freezable.filter((m) => plan.freezer?.includes(m.key))} onOpen={() => setFreezerOpen(true)} />
          )}
        </section>
      )}
      {askCancel && (
        <ConfirmSheet title="Kassér ændringer?" action="Kassér" onClose={() => setAskCancel(false)} onConfirm={() => {
          setAskCancel(false)
          onCancelEdit()
        }} />
      )}
      {showRetiredBanner && plan.id && (
        <div className="notice retired-banner" role="status">
          <Info />
          <span>{retiredCountText(retired.length)}.</span>
          <button className="btn tiny" disabled={busy} onClick={() => {
            closeRetiredBanner()
            state.swapRetired(plan.id!)
          }}><Shuffle />{retired.length === 1 ? 'Byt den' : 'Byt dem'}</button>
          <button className="icon-btn quiet small" aria-label="Luk" onClick={closeRetiredBanner}><Close /></button>
        </div>
      )}

      {draft && plan.id && !leading.length && (() => {
        const before = freeDayBefore(state.plans, plan, today)
        return before && (
          <div className="add-day before">
            <button className="link-btn with-icon" disabled={busy} aria-label={`Tilføj ${shortDate(before)}`} onClick={() => onTell(state.addDayBefore(plan.id!))}><Plus />Tilføj {shortDate(before)}</button>
          </div>
        )
      })()}
      {ahead.length > 0 && (
        <ol className={`days dated${draft ? '' : ' readonly'}`}>
          {ahead.map((row) => {
            if (!row.dinner) {
              return (
                <li key={row.date} className={`day gap${dragClass(row.date)}`} data-date={row.date}>
                  <DayLead date={row.date} />
                  <span className="day-num">{dayHeading(row.date)}</span>
                  <span className="gap-text">Intet planlagt</span>
                  {draft && row.date >= today && (
                    <span className="gap-tools">
                      <button className="link-btn with-icon gap-add" disabled={busy} aria-label={`Tilføj middag ${shortDate(row.date)}`} onClick={() => onTell(state.addDinner(row.date, plan.id))}>
                        <Plus /><span>Tilføj</span>
                      </button>
                      {plan.id && row.date > firstDate(plan) && (
                        <button className="link-btn with-icon gap-add" disabled={busy} aria-label={`Fjern ${shortDate(row.date)}`} title="Fjern dagen" onClick={() => onTell(state.closeGap(plan.id!, row.date))}>
                          <Close /><span>Fjern</span>
                        </button>
                      )}
                    </span>
                  )}
                </li>
              )
            }
            const dinner = row.dinner
            const day = dinner.day
            const sousMark = sousMarks.find((m) => m.day === day && dinner[m.part]?.id === m.to)
            return (
              <DinnerCard
                key={row.date}
                dinner={row.dinner}
                now={now}
                dinnerTime={household.dinner_time}
                today={today}
                eaten={eaten}
                draft={draft}
                busy={busy || sidePending}
                addingSide={addingSides.has(day)}
                sideError={sideErrors.get(day)}
                diet={diets.get(day)}
                limit={limitOn(plan.settings, row.dinner.date)}
                over={overLimit(row.dinner, plan.settings)}
                prePrep={prePrep}
                thaw={thaw}
                swapped={swapped.has(day)}
                redoing={redoing.has(day)}
                flash={flash === day}
                movable={draft && Boolean(plan.id)}
                dragClass={dragClass(row.date)}
                sauces={sauceFor(row.dinner)}
                kcal={kcalFor(row.dinner)}
                tips={tipsOf(row.dinner)}
                onAddSauce={(x, bought) => addSauce(day, x, bought)}
                onSwap={() => {
                  clearStuck()
                  state.shuffle(day)?.then((r) => r === 'stuck' && showStuck(day))
                }}
                onLoosen={plan.id ? () => sheet({ settings: plan.id! }) : undefined}
                onPick={() => pick(day)}
                onRemove={() => onRemove(day)}
                onMenu={clearStuck}
                menu={menu(day)}
                state={state}
                onSheet={sheet}
                sousMark={sousMark}
                onSousUndo={sousMark && (() => onSousUndo(sousMark))}
              />
            )
          })}
        </ol>
      )}

      {draft && plan.id && (() => {
        const after = lastDate(plan) >= today ? addDays(lastDate(plan), 1) : today
        return (
          <div className="add-day">
            <button className="link-btn with-icon" disabled={busy} aria-label={`Tilføj ${shortDate(after)}`} onClick={() => onTell(state.addDayAfter(plan.id!))}><Plus />Tilføj {shortDate(after)}</button>
          </div>
        )
      })()}

      {pastFold}

      <p className="sr-only" role="status">{redoing.size ? REDO_TEXT : said}</p>

      {draft && <SeasonLine dinners={plan.dinners.filter((s) => s.date >= today)} />}

      {ready && !closed && (
        <div className="actions plan-actions">
          <button className="btn" onClick={() => state.startEdit(plan.id!)} disabled={busy}>Redigér madplanen</button>
        </div>
      )}
      {draft && plan.id && (
        <div className="plan-delete">
          {!isDiscardable(plan) ? (
            <button className="link-btn with-icon danger" onClick={() => onSheet({ delete: plan.id! })} disabled={busy}><Trash />Slet madplanen</button>
          ) : (
            <button className="link-btn with-icon danger" onClick={() => onSheet({ discard: plan.id! })} disabled={busy}><Trash />Kassér forslaget</button>
          )}
        </div>
      )}
      {draft && plan.id && (
        <ActionStrip className="draft-actions" docked stacked={Boolean(emptyDay)} status={emptyDay && (
          <button className="link-btn draft-why" onClick={() => scrollTo(emptyDay.date)}>{shortDate(emptyDay.date)} mangler en ret</button>
        )}>
          <button className="btn shuffle-all" onClick={() => {
            clearStuck()
            state.shuffleRest(plan.id!)
          }} disabled={busy || sidePending}>{busy && !redoing.size ? <Loader /> : <Shuffle />}Byt alle</button>
          {editing && (
            <button className="btn ghost cancel-edit" onClick={() => {
              clearStuck()
              if (editChanged) setAskCancel(true)
              else onCancelEdit()
            }} disabled={busy || sidePending}>Annuller</button>
          )}
          <button className="btn primary" onClick={() => {
            clearStuck()
            state.saveEdit(plan.id!)?.then((ok) => ok && onSaved(plan.id!))
          }} disabled={busy || plan.dinners.some((s) => !s.main)} aria-label="Gem madplanen">Gem</button>
        </ActionStrip>
      )}
      {ready && !closed && (pending > 0 || just) && (
        <ActionStrip className="plan-handoff" docked status={
          <StripStatus icon={<Check />} title={just ? 'Gemt' : 'Indkøb'} sub={pending > 0 ? `${count(pending, 'vare', 'varer')} at tjekke` : undefined} />
        }>
          {pending > 0 && <button className="btn primary" onClick={onReview}>Gennemgå</button>}
        </ActionStrip>
      )}
      {stuck !== null && draft && (
        <div className="toast plan-stuck" role="status">
          <span>{stuckDay && `${capitalise(shortDate(stuckDay.date))}: `}ingen anden ret passer.</span>
          {plan.id && <button type="button" onClick={() => sheet({ settings: plan.id! })}>Ret krav</button>}
          <button type="button" onClick={() => pick(stuck)}>Vælg selv</button>
        </div>
      )}
    </section>
  )
}

function Making({ stage: shown }: { stage: Stage }) {
  const n = STAGES.indexOf(shown) + 1
  return (
    <div className="making" role="status" aria-live="polite">
      <SuitTile />
      <p key={shown} className="making-stage">{STAGE_TEXT[shown]}</p>
      <p className="making-step">
        <span className="making-bar" aria-hidden="true">
          {STAGES.map((s, i) => <span key={s} className={i < n ? 'on' : undefined} />)}
        </span>
        Trin {n} af {STAGES.length}
      </p>
    </div>
  )
}

/** The dinner's Passer med sauce and the next for Byt, with the product it is bought as and whether the evening buys it unless told. */
type DinnerSauces = { shown: Sauce | null; next: Sauce | null; product: BoughtSauce | null; byDefault: boolean }

function DinnerCard({ dinner: s, now, dinnerTime, today, eaten, draft, busy, addingSide, sideError, diet, limit, over, prePrep, thaw, swapped, redoing, flash, movable, dragClass, sauces, kcal, tips, onAddSauce, onSwap, onLoosen, onPick, onRemove, onMenu, menu, state, onSheet, sousMark, onSousUndo }: {
  dinner: Dinner
  now: Date
  dinnerTime: string
  today: string
  eaten: boolean
  draft: boolean
  busy: boolean
  addingSide: boolean
  sideError: string | undefined
  diet: Diet | undefined
  limit: DayLimit
  over: DayLimit
  prePrep: Record<string, Waits>
  thaw: Map<string, string[]>
  swapped: boolean
  redoing: boolean
  flash: boolean
  movable: boolean
  dragClass: string
  sauces: DinnerSauces
  kcal: React.ReactNode
  tips: DinnerTips
  onAddSauce: (s: Sauce, bought: boolean) => void
  onSwap: () => void
  onLoosen?: () => void
  onPick: () => void
  onRemove: () => void
  onMenu: () => void
  menu: React.ReactNode
  state: PlansState
  onSheet: (s: SheetState) => void
  sousMark?: SousMark
  onSousUndo?: () => void
}) {
  const past = s.date < today || (s.date === today && eaten)
  const editable = draft && !past
  const added = s.addonAdded ? tips.shown : null
  const cats = plateProteins({ ...s, addon: added && addonPart(added.addon), sauce: s.sauceAdded ? s.sauce : null })
  const when = dayWhen(s.date, now)
  const tonight = when === 'I aften' ? tonightState(s, now, dinnerTime, prePrep) : null
  const label = shortDate(s.date)
  const prepOf = (r: Recipe) => dishPreps(s, r, past, now, dinnerTime, prePrep, thaw)
  const drags = movable && !past
  const tip = added ? null : tips.shown
  const next = tip && nextTip(tips.tips, s.addonId)
  const sideLabel = <span className="side-label">{addingSide && <Loader />}Tilbehør</span>
  const remove: Partial<Record<DinnerPart, () => void>> = {
    staple: () => state.removeStaple(s.day),
    topping: () => state.removeTopping(s.day),
    addon: () => added && state.setAddon(s.day, added.addon.id, false),
    sauce: () => state.setSauce(s.day, s.sauceId ?? null, null),
  }
  const plain = dinnerParts(s, NO_CARDS, added?.addon).filter((p) => p.key !== 'main' && p.key !== 'side')
  const removeBtn = (name: string, remove: () => void) => editable && (
    <button className="icon-btn quiet small extra-x" aria-label={`Fjern ${name.toLowerCase()}`} title="Fjern" disabled={busy} onClick={remove}><Close /></button>
  )
  const sauceTip = s.sauceAdded ? null : sauces.shown
  const [formPick, setFormPick] = useState<{ id: string; bought: boolean } | null>(null)
  const tipBought = Boolean(sauceTip && sauces.product && (formPick?.id === sauceTip.id ? formPick.bought : sauces.byDefault))
  const boughtName = (b: BoughtSauce) => `${capitalise(b.name)} · købt`
  const adds = editable && !s.side && (
    <span className="extras-add">
      <button className="add-side" aria-busy={addingSide || undefined} disabled={busy} onClick={() => state.shufflePart(s.day, 'side')}>
        {addingSide ? <Loader /> : <Plus />}Tilbehør
      </button>
    </span>
  )
  const suggest = (name: string, add: () => void, swap: (() => void) | null, swapLabel: string, form?: React.ReactNode) => (
    <span className="extras-add">
      <button className="add-side" aria-label={`Tilføj ${name.toLowerCase()}`} disabled={busy} onClick={add}><Plus />{name}</button>
      {swap && <button className="add-side addon-swap" aria-label={swapLabel} title={swapLabel} disabled={busy} onClick={swap}><Shuffle /></button>}
      {form}
    </span>
  )
  const suggestions = editable && (tip || sauceTip) && (
    <div className="side-row extras-suggest">
      <span className="side-label">Forslag</span>
      {tip && suggest(capitalise(tip.addon.name), () => state.setAddon(s.day, tip.addon.id, true), next && (() => state.setAddon(s.day, next.addon.id, false)), 'Byt tip')}
      {sauceTip && suggest(tipBought ? boughtName(sauces.product!) : displayName(sauceTip.name), () => onAddSauce(sauceTip, tipBought), sauces.next && (() => state.setSauce(s.day, sauces.next!.id, null)), 'Byt sauce',
        sauces.product && <button className="add-side sauce-form" disabled={busy} onClick={() => setFormPick({ id: sauceTip.id, bought: !tipBought })}>{tipBought ? 'Lav selv' : 'Køb færdig'}</button>)}
    </div>
  )
  return (
    <li
      data-day={s.day}
      data-date={s.date}
      data-drag={drags ? s.date : undefined}
      aria-busy={redoing || undefined}
      className={`day${flash ? ' flash' : ''}${s.main ? ' clickable' : ''} cat-${cats[0]}${swapped ? ' swapped' : ''}${redoing ? ' redoing' : ''}${tonight ? ' tonight' : ''}${when === 'I morgen' ? ' tomorrow' : ''}${drags ? ' movable' : ''}${dragClass}`}
    >
      <div className="day-top">
        <DayLead date={s.date} when={when} />
        <span className="day-num" aria-current={tonight ? 'date' : undefined}>{dayTitle(s.date, now)}</span>
        {when && <span className="sr-only">{dayHeading(s.date)}</span>}
        {tonight?.start && <span className="start-at">Start kl. {tonight.start}</span>}
        {diet && !past && <span className="diet-day">{DIET_DAY_WORDS[diet].day}</span>}
        {s.main && <CategoryBadge recipe={s.main} cats={cats} />}
        {s.main && diet && !past && dietDiffers(diet, cats) && <span className="diet-note">({DIET_DAY_WORDS[diet].day.toLowerCase()})</span>}
        {editable && (
          <span className="day-actions">
            <button className="btn tiny swap-btn" aria-label={`Byt ${label}`} disabled={busy} onClick={onSwap}>
              {redoing ? <Loader /> : <Shuffle />}Byt
            </button>
            <MoreMenu label={`Mere for ${label}`} className="day-more" disabled={busy} onOpen={onMenu}>{menu}</MoreMenu>
          </span>
        )}
      </div>
      <div className="day-body">
        {s.main ? (
          <>
            <button className="dish" onClick={() => onSheet({ day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
            {s.main.rating != null && !draft && <span className="dish-rating"><StarsShown value={s.main.rating} /></span>}
            <DishMeta recipe={s.main} prep={prepOf(s.main)} limit={draft && !past ? limit : null} />
            {tonight?.start && <p className="tonight-start start-at">Start kl. {tonight.start}</p>}
            {(s.main.pairing?.included_sides ?? []).length > 0 && <p className="included-sides">Med {listText(s.main.pairing!.included_sides!)}</p>}
            {s.side || plain.length ? (
              <div className="side-row" aria-busy={addingSide || undefined}>
                {plain.map((p, i) => (
                  <Fragment key={p.key}>
                    <button className="staple-line" onClick={() => onSheet({ day: s.day, tab: p.key })}>{i === 0 && sideLabel}{p.key === 'sauce' && s.sauceBought && sauces.product ? boughtName(sauces.product) : p.name}</button>
                    {removeBtn(p.name, remove[p.key]!)}
                  </Fragment>
                ))}
                {s.side && (
                  <>
                    <button className="side" onClick={() => onSheet({ day: s.day, tab: 'side' })}>
                      {!plain.length && sideLabel}{displayName(s.side.name)}
                    </button>
                    {removeBtn(displayName(s.side.name), () => state.removeSide(s.day))}
                    {s.side.rating != null && !draft && <StarsShown value={s.side.rating} />}
                    <DishMeta recipe={s.side} prep={prepOf(s.side)} />
                  </>
                )}
                {adds}
              </div>
            ) : adds}
            {suggestions}
            {kcal && <p className="dinner-kcal">{kcal}</p>}
            {sideError && editable && <p className="side-error" role="alert">{sideError}</p>}
            {editable && over && (
              <p className="limit-note"><Clock />Over aftenens {over} min</p>
            )}
            {!past && retiredParts([s]).map((h) => (
              <p key={h.part} className="retired-note">
                <span>{h.part === 'side' ? `Tilbehøret: ${retiredText(h.recipe)}` : retiredText(h.recipe)}</span>
                {editable && (
                  <button className="link-btn" disabled={busy} onClick={() => state.shufflePart(s.day, h.part)}>
                    {h.part === 'side' ? 'Byt tilbehør' : 'Byt ret'}
                  </button>
                )}
              </p>
            ))}
            {sousMark && !past && (
              <p className="sous-mark">
                <span className="sous-mark-icon" aria-hidden="true"><ChefHat /></span>
                <span>{sousMark.part === 'side' ? 'Tilbehør ændret af Sous' : 'Ændret af Sous'}</span>
                <button className="sous-mark-undo" disabled={busy} onClick={onSousUndo}>Fortryd</button>
              </p>
            )}
          </>
        ) : (
          <>
            <span className="empty-day">Ingen ret passer.</span>
            {draft && (
              <span className="empty-tools">
                {onLoosen && <button className="link-btn small" disabled={busy} onClick={onLoosen}>Ret krav</button>}
                <button className="link-btn small" disabled={busy} onClick={onPick}>Vælg selv</button>
                <button className="link-btn with-icon danger" disabled={busy} onClick={onRemove}><Trash />Fjern middagen</button>
              </span>
            )}
          </>
        )}
      </div>
      {tonight?.rate && (
        <div className="day-foot">
          <button className="btn tiny rate-btn" onClick={() => onSheet({ rate: s.day })}>Bedøm</button>
        </div>
      )}
    </li>
  )
}

const WEEKDAYS_FULL = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']

export function PastDay({ date, dinner: d, flash, onSheet }: { date: string; dinner: Dinner; flash: boolean; onSheet: (s: SheetState) => void }) {
  const rate = needsRating(d)
  const stars = (r: Recipe | null) => r?.rating != null && <StarsShown value={r.rating} />
  return (
    <li data-day={d.day} data-date={date} className={`past-day${rate ? ' asking' : ''}${flash ? ' flash' : ''}`}>
      <CategoryTile cat={plateCategory(d)} />
      <span className="past-day-text">
        <span className="past-day-when">{dayHeading(date)}</span>
        {d.main ? (
          <button className="past-dish" onClick={() => onSheet({ day: d.day, tab: 'main' })}>{displayName(d.main.name)}</button>
        ) : <span className="empty-day">Ingen ret</span>}
        {stars(d.main)}
        {d.staple && d.main && <button className="past-side" onClick={() => onSheet({ day: d.day, tab: 'staple' })}>+ {stapleLabel(d.main, d.staple)}</button>}
        {d.topping && d.main && <button className="past-side" onClick={() => onSheet({ day: d.day, tab: 'topping' })}>+ {d.topping.name}</button>}
        {d.side && <button className="past-side" onClick={() => onSheet({ day: d.day, tab: 'side' })}>+ {displayName(d.side.name)}</button>}
        {stars(d.side)}
      </span>
      {rate && <button className="btn tiny rate-btn" onClick={() => onSheet({ rate: d.day })}>Bedøm</button>}
    </li>
  )
}

function DayLead({ date, when = null }: { date: string; when?: string | null }) {
  return (
    <span className="day-lead" aria-hidden="true">
      <span className="day-lead-num">{dayOfMonth(date)}</span>
      <span className="day-lead-text">
        <span className="day-lead-wd">{WEEKDAYS_FULL[weekdayNo(date) - 1]}</span>
        {when && <span className="day-lead-when">{when}</span>}
      </span>
    </span>
  )
}

/** With a time limit the clock becomes a dial filled to the limit. */
function DishMeta({ recipe, prep, limit = null }: { recipe: Recipe; prep: Prep[]; limit?: DayLimit }) {
  const time = minutes(recipe)
  const source = host(recipe.source_url)
  if (!time && !source && !prep.length) return null
  const over = overTime(recipe, limit)
  const limitText = limit && (over ? `Over ${limit} min` : `Maks ${limit} min`)
  return (
    <span className="meta dish-meta">
      {time && (limit ? (
        <span className={`time day-limit${over ? ' over' : ''}`} title={limitText!}>
          <span role="img" aria-label={limitText!}><LimitDial limit={limit} /></span>{time}
        </span>
      ) : <span className="time"><Clock />{time}</span>)}
      {source && <span className="source">{source}</span>}
      <PrepChips preps={prep} />
    </span>
  )
}

function dishPreps(d: Dinner, r: Recipe, past: boolean, now: Date, dinnerTime: string, prePrep: Record<string, Waits>, thaw: Map<string, string[]>): Prep[] {
  const w = prePrep[r.id]
  return prepChips({ date: d.date, dinnerTime, now, cook: cookMinutes(d, prePrep), own: r.active_minutes ? totalMinutes(r) : 0, prePrep: w?.pre, postPrep: w?.post, thaw: past || r.hidden ? null : thaw.get(r.id) })
}


function useSauces(avoid: readonly string[], on = true): SauceKit {
  const key = [...avoid].sort().join('|')
  return useLoaded<SauceKit>(() => (on ? api.sauces(key ? key.split('|') : []) : null), [key, on], NO_SAUCES)
}

export function usePrePrep(ids: string[]): Record<string, Waits> {
  const key = [...new Set(ids)].sort().join(',')
  return useLoaded<Record<string, Waits>>(() => api.prePrep(key ? key.split(',') : []), [key], {})
}

