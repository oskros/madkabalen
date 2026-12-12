import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { CategoryBadge, CategoryTile } from './CategoryBadge'
import { categoryOf, dietDiffers } from './category'
import { Explore } from './Explore'
import { Calendar, ChefHat, Check, ChevronsRight, Clock, Close, Info, Loader, More, Plus, Right, Search, Shuffle, Trash } from './icons'
import { Logo } from './Logo'
import { dayWhen, pastDays, tonightState } from './tonight'
import { displayName, host, minutes } from './recipeText'
import { PrepChips, type Prep } from './PrepChip'
import { cookMinutes, prepChips } from './prepTime'
import { retiredCountText, retiredDismissKey, retiredParts, retiredText } from './retired'
import { Toast, useTimedValue } from './Toast'
import { MoveSheet } from './MoveSheet'
import { StarsShown } from './Stars'
import { isDue, needsRating } from './ratingPrompt'
import { dishDiet, limitOn, missingIncludes, overLimit, overTime, planDiets } from './planner'
import { LimitDial } from './DayLimits'
import { Segmented } from './Controls'
import { askClaude } from './chatBus'
import { useChatOff } from './chatPref'
import { SeasonLine } from './SeasonLine'
import { DIET_DAY_WORDS, sideFits, type Diet } from '../supabase/functions/_shared/diet'
import { dinnerRecipeIds } from '../supabase/functions/_shared/planning'
import { pickCondiment, type Condiment } from '../supabase/functions/_shared/pairing'
import { count, listText } from './text'
import { Sheet, sheetOnTop } from './Sheet'
import { PageHeader } from './PageHeader'
import { RecipeSheet, SheetTabs, usePrefetchImages } from './RecipeSheet'
import { RateSheet } from './RateSheet'
import { SettingsLine, SettingsSheet } from './PlanSettings'
import { DAY_LIMITS, type DayLimit, type Recipe, type Dinner } from './types'
import { planPendingCount, type ListItem } from './shoppingLists'
import type { PlansState } from './usePlans'
import { addDays, dayHeading, dayNo, dayOfMonth, rangeLabel, shortDate, today as todayIn, weekdayNo } from './dates'
import { useMinute } from './useRatingPrompts'
import { defaultStart, dinnersText, firstDate, isOpenPlan, isReady, lastDate, planRows } from './plans'
import { CreateSheet } from './CreateSheet'
import { OVERVIEW_HASH, OVERVIEW_PARAM, overviewRows, planHash, planView, type DinnerRequest, type OverviewRow } from './planView'
import { freeDayBefore, pushHint, reorderMoves } from './adjust'
import { dropDates, dropText } from './dinnerDrag'
import { useDinnerDrag } from './useDinnerDrag'
import { FreezerLine, FreezerSheet, useFreezable } from './Freezer'
import { freezerChosen } from './haveStages'
import { popAnchor } from './media'
import { useLoaded } from './useLoaded'
import { useOverviewBack } from './useOverviewBack'
import { PlanTrash, TRASH_DAYS } from './PlanTrash'
import { MenuItem } from './MoreMenu'
import { SuitRow, SuitTile } from './Suits'
import { REDO_TEXT, STAGE_TEXT, STAGES, type Stage } from './progress'
import { Collapse } from './Collapse'
import './madplan.css'

type SheetState = null | { settings: string } | { delete: string } | { create: true } | { day: number; tab: 'main' | 'side' } | { condiment: number; recipe: Recipe } | { move: number } | { rate: number } | { more: number; anchor: CSSProperties }

export type ChatPlanReport = (planId: string | null, showDay: ((day: number) => void) | null) => void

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
  const version = plans.map((p) => `${p.id}:${p.status}:${p.dinners.length}`).join()
  const [pastTick, setPastTick] = useState(0)
  const pastKey = `${version}|${pastTick}`
  const past = usePastPlans(today, pastKey)
  const askedId = param !== undefined && param !== OVERVIEW_PARAM && !open.some((p) => p.id === param) ? param : undefined
  const askedPast = useAskedPlan(askedId, pastKey)
  const view = planView(open, param, loaded, today, askedPast)
  const shown = view.kind === 'plan' ? view.plan : null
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
  const savedCount = saved ? planPendingCount(shopping, saved) : 0
  const [flash, setFlash] = useState<number | null>(null)
  const dishIds = open.flatMap((p) => dinnerRecipeIds(p.dinners))
  const prePrep = usePrePrep(dishIds)
  usePrefetchImages(dishIds)
  const showDay = (day: number, thenOpen?: () => void) => {
    setFlash(day)
    setTimeout(() => {
      document.querySelector(`.plan-group [data-day="${day}"]`)?.scrollIntoView({ block: 'center', behavior: thenOpen ? 'instant' : 'smooth' })
      thenOpen?.()
      setTimeout(() => setFlash((f) => (f === day ? null : f)), 1600)
    }, 60)
  }
  const start = defaultStart(plans, today)
  const nextPlan = shown ? open.find((p) => p.id && p.id !== shown.id && firstDate(p) > lastDate(shown)) ?? null : null
  const chatPlan = shown?.id && !closed ? shown : undefined
  const showDayRef = useRef(showDay)
  showDayRef.current = showDay
  const chatPlanId = view.kind === 'plan' ? chatPlan?.id ?? 'none' : null
  useEffect(() => {
    onChatPlan?.(chatPlanId, (day) => showDayRef.current(day))
  }, [chatPlanId])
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
  const dayActions = (day: number) => (
    <>
      <MenuItem icon={<Calendar />} disabled={busy} onClick={() => setSheet({ move: day })}>Flyt</MenuItem>
      <MenuItem icon={<ChevronsRight />} disabled={busy} onClick={() => {
        setSheet(null)
        tell(state.pushDinners(day))
      }}>Skub en dag</MenuItem>
      <MenuItem icon={<Trash />} danger disabled={busy} onClick={() => {
        setSheet(null)
        state.removeDinner(day)
      }}>Fjern middagen</MenuItem>
    </>
  )
  const sideActions = (day: number) => (
    <MenuItem icon={<Trash />} danger disabled={busy} onClick={() => {
      setSheet(null)
      state.removeSide(day)
    }}>Fjern tilbehør</MenuItem>
  )
  const menuActions = (day: number, plan: Plan, date: string) => (
    <>
      <button className="menu-card find" disabled={busy} onClick={() => {
        setSheet(null)
        setPicking({ day, part: 'main' })
      }}>
        <span className="menu-tile" aria-hidden><Search /></span>
        <span className="menu-text"><strong>Vælg selv</strong><small>Find en opskrift</small></span>
      </button>
      {ask && (
        <button className="menu-card ask" disabled={busy} onClick={() => {
          setSheet(null)
          askClaude()
        }}>
          <span className="menu-tile" aria-hidden><ChefHat /></span>
          <span className="menu-text"><strong>Spørg Sous</strong><small>Fx noget hurtigere</small></span>
        </button>
      )}
      <button className="menu-card move" disabled={busy} onClick={() => setSheet({ move: day })}>
        <span className="menu-tile" aria-hidden><Calendar /></span>
        <span className="menu-text"><strong>Flyt</strong><small>Vælg en anden dag</small></span>
      </button>
      <button className="menu-card push" disabled={busy} onClick={() => {
        setSheet(null)
        tell(state.pushDinners(day))
      }}>
        <span className="menu-tile" aria-hidden><ChevronsRight /></span>
        <span className="menu-text"><strong>Skub en dag</strong><small>{pushHint(plan, date)}</small></span>
      </button>
      <button className="menu-card danger" disabled={busy} onClick={() => {
        setSheet(null)
        state.removeDinner(day)
      }}>
        <span className="menu-tile" aria-hidden><Trash /></span>
        <span className="menu-text"><strong>Fjern middagen</strong></span>
      </button>
    </>
  )
  const limitPick = (day: number) => {
    const hit = find(day)
    if (!hit) return null
    const current = limitOn(hit.plan.settings, hit.dinner.date)
    return (
      <div className="limit-pick">
        <span id={`limit-pick-${day}`} className="limit-pick-label">Maks tid {dayHeading(hit.dinner.date).toLowerCase()}</span>
        <Segmented labelledBy={`limit-pick-${day}`} value={current} disabled={busy} onChange={(l) => {
          setSheet(null)
          state.setDayLimit(day, l)
        }} options={DAY_LIMITS.map((l) => ({ value: l, label: l ?? 'Ingen', name: l ? `${l} min` : 'Ingen grænse' }))} />
      </div>
    )
  }
  const find = (day: number) => {
    for (const plan of shown ? [shown, ...plans] : plans) {
      const dinner = plan.dinners.find((s) => s.day === day)
      if (dinner) return { plan, dinner }
    }
    return null
  }

  return (
    <>
      {(view.kind === 'plan' && view.back) || view.kind === 'missing' ? (
        <PageHeader
          className="madplan-head"
          compact
          truncate
          back={{ label: 'Madplaner', name: 'Tilbage til Madplaner', onClick: goBack }}
          title={shown ? rangeLabel(firstDate(shown), lastDate(shown)) : 'Madplan'}
          trail={shown && !closed && <PlanStatus ready={isReady(shown)} />}
        />
      ) : (
        <PageHeader
          title={view.kind === 'overview' ? 'Madplaner' : 'Madplan'}
          className="madplan-head"
          trail={shown && !closed && <PlanStatus ready={isReady(shown)} />}
        />
      )}

      {error && <p className="error">{error}</p>}
      {stage ? <Making stage={stage} /> : <>
      {view.kind === 'loading' && (
        <div className="plan-loading quiet-load" role="status">
          <span className="sr-only">Henter madplanerne…</span>
          <ol className="ghost-week" aria-hidden="true">
            {[0, 1, 2].map((i) => <li key={i}><span /><span /><span /></li>)}
          </ol>
        </div>
      )}
      {view.kind === 'missing' && <p className="hint gone-page">Madplanen findes ikke længere.</p>}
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
          onPick={(day) => setPicking({ day, part: 'main' })}
          onReview={onReview}
          next={nextPlan}
          onCreate={() => setSheet({ create: true })}
          createFrom={start}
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
            householdAvoid={household.avoid}
            householdGroups={household.avoid_groups}
            onClose={() => setSheet(null)}
            onApply={(s) => {
              setSheet(null)
              state.changeSettings(plan.id!, s)
            }}
          />
        )
      })()}
      {sheet && 'delete' in sheet && (() => {
        const plan = plans.find((p) => p.id === sheet.delete)
        if (!plan) return null
        return (
          <Sheet onClose={() => setSheet(null)} label="Slet madplanen" title={`Slet madplanen (${dinnersText(plan.dinners.length)})?`} closeX={false}>
            <p className="hint">Sletter {rangeLabel(firstDate(plan), lastDate(plan))} med retter og indkøb. Kan gendannes i {TRASH_DAYS} dage.</p>
            <div className="actions sheet-actions">
              <button className="btn" onClick={() => setSheet(null)}>Annuller</button>
              <button className="btn danger-fill" onClick={() => {
                setSheet(null)
                if (param === plan.id) location.replace(OVERVIEW_HASH)
                state.remove(plan.id!).then((ok) => {
                  if (!ok) return
                  hideSaved()
                  showDeleted(plan.id!)
                  setTrashTick((n) => n + 1)
                })
              }}>Slet madplanen</button>
            </div>
          </Sheet>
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
        const recipe = sheet.tab === 'side' && dinner.side ? dinner.side : dinner.main
        if (!recipe) return null
        const past = dinner.date < today
        const editable = plan.status === 'draft' && !past
        const isSide = recipe === dinner.side
        return (
          <RecipeSheet
            recipe={recipe}
            header={dinner.side && dinner.main ? (
              <SheetTabs main={dinner.main} side={dinner.side} tab={isSide ? 'side' : 'main'} onTab={(tab) => setSheet({ day: sheet.day, tab })} />
            ) : undefined}
            footer={(
              <>
                {dinner.side && recipe === dinner.main && (
                  <button className="link-btn next-dish" onClick={() => setSheet({ day: sheet.day, tab: 'side' })}>
                    Tilbehør: <strong>{displayName(dinner.side.name)}</strong>
                  </button>
                )}
                {past && (plan.status === 'draft' || (closed && plan === shown)) && (
                  <button className="link-btn with-icon danger remove-dinner" onClick={() => {
                    setSheet(null)
                    if (closed && plan === shown) removePastDinner(plan, dinner.day)
                    else state.removeDinner(dinner.day)
                  }}><Trash />Fjern middagen</button>
                )}
              </>
            )}
            household={household}
            thaw={past ? undefined : thaw.get(recipe.id)}
            preps={dishPreps(dinner, recipe, past, now, household.dinner_time, prePrep, thaw)}
            ready={isReady(plan) || past}
            editable={editable}
            onClose={() => setSheet(null)}
            dayActions={editable && (isSide ? sideActions(dinner.day) : dayActions(dinner.day))}
            notice={retiredText(recipe) && (
              <p className="retired-note sheet-note">
                <span>{retiredText(recipe)}</span>
              </p>
            )}
            shuffleLabel={isSide ? 'Byt tilbehør' : 'Byt ret'}
            limit={editable && !isSide ? limitPick(dinner.day) : undefined}
            onShuffle={() => state.shufflePart(sheet.day, isSide ? 'side' : 'main')}
            onSearch={() => {
              setSheet(null)
              setPicking({ day: sheet.day, part: isSide ? 'side' : 'main' })
            }}
          />
        )
      })()}
      {sheet && 'condiment' in sheet && (() => {
        const hit = find(sheet.condiment)
        if (!hit) return null
        const usable = hit.plan.status === 'draft' && hit.dinner.date >= today && hit.dinner.side?.id !== sheet.recipe.id
        return (
          <RecipeSheet
            recipe={sheet.recipe}
            household={household}
            browse
            onClose={() => setSheet(null)}
            onUse={usable ? () => {
              setSheet(null)
              state.setSide(hit.dinner.day, sheet.recipe)
            } : undefined}
            useLabel="Brug som tilbehør"
          />
        )
      })()}
      {sheet && 'more' in sheet && (() => {
        const hit = find(sheet.more)
        if (!hit) return null
        return <DayMenu day={hit.dinner.day} date={hit.dinner.date} recipe={hit.dinner.main} anchor={sheet.anchor} onClose={() => setSheet(null)}>{menuActions(hit.dinner.day, hit.plan, hit.dinner.date)}</DayMenu>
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
      {deleted && !refusal && <Toast className="plan-deleted" text="Madplanen er slettet." onAction={() => restore(deleted)} />}
      {saved && !refusal && !deleted && (
        <Toast className="plan-saved" text={<><strong>Madplanen er gemt.</strong>{savedCount > 0 && <small> {count(savedCount, 'vare', 'varer')} klar til listen.</small>}</>} action="Gennemgå" onAction={() => {
          hideSaved()
          onReview()
        }} />
      )}
      {picking !== null && (() => {
        const { day, part } = picking
        const hit = find(day)
        return (
          <div className="picker-layer">
            <div className="app">
              <Explore
                household={household}
                pick={{
                  label: hit ? shortDate(hit.dinner.date) : '',
                  part,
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

const isClosed = (plan: Plan, today: string) => plan.dinners.length > 0 && lastDate(plan) < today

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
              {row.rate && <span className="plan-dot" role="img" aria-label="Venter på bedømmelse" />}
            </span>
            {!past && <PlanStatus ready={row.ready} />}
            <span className="ov-notes plan-row-notes">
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
                    <span className="strip-name">{d.dish ?? 'Ingen ret'}</span>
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

function PlanStatus({ ready }: { ready: boolean }) {
  return ready
    ? <span className="plan-status ready"><Check />Gemt</span>
    : <span className="plan-status">Forslag</span>
}


function PlanDetail({ plan, household, state, shopping, onFreezer, now, today, eaten, thaw, prePrep, flash, closed, onSheet, onTell, onSaved, onPick, onReview, next, onCreate, createFrom }: {
  plan: Plan
  household: Household
  state: PlansState
  shopping: ListItem[]
  onFreezer: (planId: string, keys: string[]) => void
  now: Date
  today: string
  eaten: boolean
  thaw: Map<string, string[]>
  prePrep: Record<string, number>
  flash: number | null
  closed: boolean
  onSheet: (s: SheetState) => void
  onTell: (refused: string | null) => void
  onSaved: (planId: string) => void
  onPick: (day: number) => void
  onReview: () => void
  next: Plan | null
  onCreate: () => void
  createFrom: string
}) {
  const { busy, swapped, redoing } = state
  const [stuck, showStuck] = useTimedValue<number>(10000)
  const ready = isReady(plan)
  const draft = !ready && !closed
  const rows = planRows(plan)
  const diets = planDiets(plan.dinners, plan.settings)
  const condiments = useCondiments(plan.settings.avoid)
  const condimentFor = (d: Dinner) => {
    if (!d.main) return null
    const main = d.main
    const c = pickCondiment(main, condiments, (x) => sideFits(dishDiet(main), dishDiet(x), diets.get(d.day)))
    return c && c.id !== d.side?.id ? c : null
  }
  const openCondiment = (day: number, c: Condiment) =>
    api.recipeCards([c.id]).then((cards) => {
      const recipe = cards.get(c.id)
      if (recipe) onSheet({ condiment: day, recipe })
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
  const [said, say] = useTimedValue<string>()
  const { rootRef, drag } = useDinnerDrag(
    draft && !busy && Boolean(plan.id),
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
  const pending = ready && plan.id ? planPendingCount(shopping, plan.id) : 0
  const scrollTo = (date: string) => document.querySelector(`.plan-group [data-date="${date}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const pastFold = past && (
    <section className={`past-days${pastOpen ? ' open' : ''}`} aria-label="Tidligere dage">
      <button className="past-days-head" aria-expanded={pastOpen} aria-controls="past-days-list" onClick={() => setPastOpen(!pastOpen)}>
        <span className="past-tiles">
          {past.rows.map((r) => <CategoryTile key={r.date} cat={r.dinner.main ? categoryOf(r.dinner.main) : 'other'} />)}
        </span>
        <span className="past-label">
          <strong>{past.label}</strong> · spist
          {past.toRate > 0 && <span className="past-rate">{past.toRate} at bedømme</span>}
        </span>
        <Right />
      </button>
      <Collapse open={pastOpen}>
        <ol id="past-days-list" className="past-list">
          {past.rows.map(({ date, dinner: d }) => { const stars = d.main?.rating ?? null; return (
            <li key={date} data-day={d.day} data-date={date} className={`past-day${flash === d.day ? ' flash' : ''}`}>
              <CategoryTile cat={d.main ? categoryOf(d.main) : 'other'} />
              <span className="past-day-text">
                <span className="past-day-when">{dayHeading(date)}</span>
                {d.main ? (
                  <button className="past-dish" onClick={() => onSheet({ day: d.day, tab: 'main' })}>{displayName(d.main.name)}</button>
                ) : <span className="empty-day">Ingen ret</span>}
                {d.side && <button className="past-side" onClick={() => onSheet({ day: d.day, tab: 'side' })}>+ {displayName(d.side.name)}</button>}
              </span>
              {needsRating(d)
                ? <button className="btn tiny rate-btn" onClick={() => onSheet({ rate: d.day })}>Bedøm</button>
                : stars != null && <StarsShown value={stars} />}
            </li>
          )})}
        </ol>
      </Collapse>
    </section>
  )

  return (
    <section ref={rootRef} className={`plan-group${ready ? ' ready' : ''}${drag ? ' drag-on' : ''}`} aria-label={`Madplan ${rangeLabel(firstDate(plan), lastDate(plan))}`}>
      {pending > 0 && (
        <div className="plan-list-row" role="status">
          <span className="plan-list-tile" aria-hidden="true"><Check /></span>
          <span className="plan-list-text"><strong>Indkøb</strong><small>{count(pending, 'vare', 'varer')} fra madplanen at tjekke</small></span>
          <button className="btn small" onClick={onReview}>Gennemgå</button>
        </div>
      )}
      {ready && !closed && freezerChosen(plan, freezer.freezable, shopping) && (
        <section className="plan-tools" aria-label="Fra fryseren">
          <FreezerLine chosen={freezer.chosen} onOpen={() => setFreezerOpen(true)} />
        </section>
      )}
      {freezerOpen && plan.id && (
        <FreezerSheet items={freezer.freezable} chosen={plan.freezer ?? []} onChange={(keys) => onFreezer(plan.id!, keys)} onClose={() => setFreezerOpen(false)} />
      )}
      {draft && plan.id && (
        <section className="plan-tools" aria-label="Madplanen">
          <SettingsLine settings={plan.settings} dates={plan.dinners.map((d) => d.date)} onOpen={() => onSheet({ settings: plan.id! })} />
        </section>
      )}
      {missing.length > 0 && (
        <div className="notice include-miss" role="status">
          <Info />
          <span>Ingen ret med {listText(missing, 'eller')} passer til kravene.</span>
          {plan.id && <button className="btn tiny" onClick={() => onSheet({ settings: plan.id! })}>Ret krav</button>}
        </div>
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
                      <button className="link-btn with-icon gap-add" disabled={busy} aria-label={`Tilføj middag ${shortDate(row.date)}`} onClick={() => onTell(state.addDinner(row.date))}>
                        <Plus /><span>Tilføj</span>
                      </button>
                      {plan.id && (
                        <button className="link-btn with-icon gap-add" disabled={busy} aria-label={`Fjern ${shortDate(row.date)}`} title="Fjern dagen" onClick={() => onTell(state.closeGap(plan.id!, row.date))}>
                          <Close /><span>Fjern</span>
                        </button>
                      )}
                    </span>
                  )}
                </li>
              )
            }
            const day = row.dinner.day
            return (
              <DinnerCard
                key={row.date}
                dinner={row.dinner}
                now={now}
                dinnerTime={household.dinner_time}
                today={today}
                eaten={eaten}
                draft={draft}
                busy={busy}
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
                condiment={condimentFor(row.dinner)}
                onCondiment={(c) => openCondiment(day, c)}
                stuck={stuck === day}
                onSwap={() => state.shuffle(day)?.then((r) => r === 'stuck' && showStuck(day))}
                onLoosen={plan.id ? () => onSheet({ settings: plan.id! }) : undefined}
                onPick={() => onPick(day)}
                state={state}
                onSheet={onSheet}
              />
            )
          })}
        </ol>
      )}

      {draft && plan.id && (() => {
        const before = addDays(firstDate(plan), -1)
        const after = lastDate(plan) >= today ? addDays(lastDate(plan), 1) : today
        const open = freeDayBefore(state.plans, plan, today)
        return (
          <div className="add-day">
            <button className="link-btn with-icon" disabled={busy} aria-label={`Tilføj ${shortDate(after)}`} onClick={() => onTell(state.addDayAfter(plan.id!))}><Plus />Tilføj {shortDate(after)}</button>
            {open && <button className="link-btn with-icon" disabled={busy} aria-label={`Tilføj ${shortDate(before)}`} onClick={() => onTell(state.addDayBefore(plan.id!))}><Plus />Tilføj {shortDate(before)}</button>}
          </div>
        )
      })()}

      {pastFold}

      <p className="sr-only" role="status">{redoing.size ? REDO_TEXT : said}</p>

      {draft && <SeasonLine dinners={plan.dinners.filter((s) => s.date >= today)} />}

      {ready && !closed && (
        next?.id ? (
          <a className="next-step" href={planHash(next.id)}>
            <span className="next-step-text"><small>Næste madplan</small><strong>{rangeLabel(firstDate(next), lastDate(next))}</strong></span>
            <PlanStatus ready={isReady(next)} />
            <Right />
          </a>
        ) : (
          <button className="next-step" onClick={onCreate} disabled={busy}>
            <span className="next-step-text"><small>Næste madplan</small><strong>Ny madplan fra {shortDate(createFrom)}</strong></span>
            <Plus />
          </button>
        )
      )}
      {ready && !closed && (
        <div className="actions plan-actions">
          <button className="btn" onClick={() => state.setStatus(plan.id!, 'draft')} disabled={busy}>Redigér madplanen</button>
        </div>
      )}
      {draft && plan.id && (
        <div className="plan-delete">
          <button className="link-btn with-icon danger" onClick={() => onSheet({ delete: plan.id! })} disabled={busy}><Trash />Slet madplanen</button>
        </div>
      )}
      {draft && plan.id && (
        <div className="draft-actions">
          {emptyDay && (
            <button className="link-btn draft-why" onClick={() => scrollTo(emptyDay.date)}>{shortDate(emptyDay.date)} mangler en ret</button>
          )}
          <div className="actions">
            <button className="btn" onClick={() => state.shuffleRest(plan.id!)} disabled={busy}>{busy && !redoing.size ? <Loader /> : <Shuffle />}Byt alle</button>
            <button className="btn primary" onClick={() => state.setStatus(plan.id!, 'locked')?.then((ok) => ok && onSaved(plan.id!))} disabled={busy || plan.dinners.some((s) => !s.main)} aria-label="Gem madplanen">Gem</button>
          </div>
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

function DinnerCard({ dinner: s, now, dinnerTime, today, eaten, draft, busy, diet, limit, over, prePrep, thaw, swapped, redoing, flash, movable, dragClass, condiment, onCondiment, stuck, onSwap, onLoosen, onPick, state, onSheet }: {
  dinner: Dinner
  now: Date
  dinnerTime: string
  today: string
  eaten: boolean
  draft: boolean
  busy: boolean
  diet: Diet | undefined
  limit: DayLimit
  over: DayLimit
  prePrep: Record<string, number>
  thaw: Map<string, string[]>
  swapped: boolean
  redoing: boolean
  flash: boolean
  movable: boolean
  dragClass: string
  condiment: Condiment | null
  onCondiment: (c: Condiment) => void
  stuck: boolean
  onSwap: () => void
  onLoosen?: () => void
  onPick: () => void
  state: PlansState
  onSheet: (s: SheetState) => void
}) {
  const past = s.date < today || (s.date === today && eaten)
  const editable = draft && !past
  const cat = s.main ? categoryOf(s.main) : 'other'
  const when = dayWhen(s.date, now)
  const tonight = when === 'I aften' ? tonightState(s, now, dinnerTime) : null
  const label = shortDate(s.date)
  const prepOf = (r: Recipe) => dishPreps(s, r, past, now, dinnerTime, prePrep, thaw)
  const drags = movable && !past
  return (
    <li
      data-day={s.day}
      data-date={s.date}
      data-drag={drags ? s.date : undefined}
      aria-busy={redoing || undefined}
      className={`day${flash ? ' flash' : ''}${s.main ? ' clickable' : ''} cat-${cat}${swapped ? ' swapped' : ''}${redoing ? ' redoing' : ''}${tonight ? ' tonight' : ''}${when === 'I morgen' ? ' tomorrow' : ''}${drags ? ' movable' : ''}${dragClass}`}
    >
      <div className="day-top">
        <DayLead date={s.date} when={when} />
        <span className="day-num" aria-current={tonight ? 'date' : undefined}>{when ?? dayHeading(s.date)}</span>
        {when && <span className="sr-only">{dayHeading(s.date)}</span>}
        {tonight?.start && <span className="start-at">Start kl. {tonight.start}</span>}
        {diet && !past && <span className="diet-day">{DIET_DAY_WORDS[diet].day}</span>}
        {s.main && <CategoryBadge recipe={s.main} />}
        {s.main && diet && !past && dietDiffers(diet, cat) && <span className="diet-note">({DIET_DAY_WORDS[diet].day.toLowerCase()})</span>}
        {editable && (
          <span className="day-actions">
            <button className="btn tiny swap-btn" aria-label={`Byt ${label}`} disabled={busy} onClick={onSwap}>
              <Shuffle />Byt
            </button>
            <button className="icon-btn quiet day-more" title="Mere" aria-label={`Mere for ${label}`} aria-haspopup="dialog" disabled={busy} onClick={(e) => onSheet({ more: s.day, anchor: popAnchor(e.currentTarget, 6, MENU_ROOM) })}>
              <More />
            </button>
          </span>
        )}
      </div>
      <div className="day-body">
        {s.main ? (
          <>
            <button className="dish" onClick={() => onSheet({ day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
            {s.main.rating != null && <span className="dish-rating"><StarsShown value={s.main.rating} /></span>}
            <DishMeta recipe={s.main} prep={prepOf(s.main)} limit={draft && !past ? limit : null} />
            {tonight?.start && <p className="tonight-start start-at">Start kl. {tonight.start}</p>}
            {s.side ? (
              <div className="side-row">
                <button className="side" onClick={() => onSheet({ day: s.day, tab: 'side' })}>
                  <span className="side-plus" aria-hidden="true"><Plus /></span><span className="side-label">Tilbehør</span>{displayName(s.side.name)}
                </button>
                {s.side.rating != null && <StarsShown value={s.side.rating} />}
                <DishMeta recipe={s.side} prep={prepOf(s.side)} />
              </div>
            ) : editable && (
              <button className="add-side" disabled={busy} onClick={() => state.shufflePart(s.day, 'side')}>
                <Plus />Tilbehør
              </button>
            )}
            {editable && over && (
              <p className="limit-note"><Clock />Over aftenens {over} min</p>
            )}
            {editable && stuck && (
              <p className="stuck-note" role="status">
                <span>Ingen anden ret passer.</span>
                {onLoosen && <button className="link-btn small" onClick={onLoosen}>Ret krav</button>}
                <button className="link-btn small" onClick={onPick}>Vælg selv</button>
              </p>
            )}
            {condiment && !past && (
              <p className="pairs-with">
                <span className="pairs-label">Passer med</span>
                <button className="link-btn" onClick={() => onCondiment(condiment)}>{displayName(condiment.name)}</button>
              </p>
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
          </>
        ) : (
          <>
            <span className="empty-day">Ingen ret passer.</span>
            {draft && (
              <span className="empty-tools">
                {onLoosen && <button className="link-btn small" disabled={busy} onClick={onLoosen}>Ret krav</button>}
                <button className="link-btn small" disabled={busy} onClick={onPick}>Vælg selv</button>
                <button className="link-btn with-icon danger" disabled={busy} onClick={() => state.removeDinner(s.day)}><Trash />Fjern middagen</button>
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
      {redoing && (
        <div className="day-wait">
          <SuitRow />
          <span>{REDO_TEXT}</span>
        </div>
      )}
    </li>
  )
}

const WEEKDAYS_FULL = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']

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

const MENU_ROOM = 600

function dishPreps(d: Dinner, r: Recipe, past: boolean, now: Date, dinnerTime: string, prePrep: Record<string, number>, thaw: Map<string, string[]>): Prep[] {
  return prepChips({ date: d.date, dinnerTime, now, cook: cookMinutes(d), prePrep: prePrep[r.id], thaw: past || r.hidden ? null : thaw.get(r.id) })
}


function DayMenu({ day, date, recipe, anchor, onClose, children }: { day: number; date: string; recipe: Recipe | null; anchor: CSSProperties; onClose: () => void; children: React.ReactNode }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.focus()
    return () => {
      document.querySelector<HTMLElement>(`.days > li[data-day="${day}"] .day-more`)?.focus()
    }
  }, [day])
  return (
    <Sheet onClose={onClose} label={`Mere for ${shortDate(date)}`} className="day-menu" pop popWidth="23rem" popBare style={anchor}>
      <div ref={list} tabIndex={-1} className="day-menu-list">
        <div className="menu-head">
          <div className="menu-kicker"><span>{dayHeading(date)}</span>{recipe && <CategoryBadge recipe={recipe} />}</div>
          {recipe && <h2 lang="da">{displayName(recipe.name)}</h2>}
        </div>
        {children}
      </div>
    </Sheet>
  )
}

function useCondiments(avoid: string[]): Condiment[] {
  const key = [...avoid].sort().join('|')
  return useLoaded<Condiment[]>(() => api.pairingCondiments(key ? key.split('|') : []), [key], [])
}

export function usePrePrep(ids: string[]): Record<string, number> {
  const key = [...new Set(ids)].sort().join(',')
  return useLoaded<Record<string, number>>(() => api.prePrep(key ? key.split(',') : []), [key], {})
}

