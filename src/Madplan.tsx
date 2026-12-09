import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { CategoryBadge } from './CategoryBadge'
import { categoryOf, dietDiffers } from './category'
import { Explore } from './Explore'
import { Calendar, ChevronsRight, Clock, Close, Dots, Grip, Hourglass, Loader, Pin, Plus, Right, Search, Shuffle, Sliders, Trash } from './icons'
import { displayName, host, minutes, prePrepText, thawText, totalMinutes } from './recipeText'
import { retiredCountText, retiredDismissKey, retiredParts, retiredText } from './retired'
import { useTimedValue } from './Toast'
import { MoveSheet } from './MoveSheet'
import { StarsShown } from './Stars'
import { isDue, needsRating } from './ratingPrompt'
import { limitOn, missingIncludes, planDiets } from './planner'
import { LimitDial } from './DayLimits'
import { Segmented } from './Controls'
import { SeasonLine } from './SeasonLine'
import type { Diet } from '../supabase/functions/chat/diet'
import { listText } from './text'
import { Sheet } from './Sheet'
import { PageHeader } from './PageHeader'
import { RecipeSheet, SheetTabs, usePrefetchImages } from './RecipeSheet'
import { RateSheet } from './RateSheet'
import { SettingsLine, SettingsSheet } from './PlanSettings'
import { DAY_LIMITS, type DayLimit, type Recipe, type Dinner } from './types'
import type { ListItem } from './shoppingLists'
import type { PlansState } from './usePlans'
import { addDays, dayHeading, dayNo, rangeLabel, shortDate, today as todayIn } from './dates'
import { useMinute } from './useRatingPrompts'
import { chunkRows, defaultStart, dinnerRecipeIds, dinnersText, firstDate, isOpenPlan, isReady, lastDate, planRows, ratedSoFar } from './plans'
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
import './lists.css'
import './madplan.css'

const DIET_DAY_LABEL: Record<Diet, string> = { pesc: 'Fiskedag', veg: 'Vegetardag', vegan: 'Vegansk dag' }

type SheetState = null | { settings: string } | { delete: string } | { create: true } | { day: number; tab: 'main' | 'side' } | { move: number } | { rate: number } | { more: number; anchor: CSSProperties }

export type ChatPlanReport = (planId: string | null, showDay: ((day: number) => void) | null) => void

export function Madplan({ state, household, open: param, shopping, unratedDinners, thaw, onFreezer, openDinner, onOpened, onChatPlan }: {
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
}) {
  const { plans, loaded, busy, error } = state
  const now = useMinute()
  const today = todayIn(now)
  const eaten = isDue(today, now, household.dinner_time)
  const open = plans.filter((p) => isOpenPlan(p, today))
  const version = plans.map((p) => `${p.id}:${p.status}:${p.dinners.length}`).join()
  const [pastTick, setPastTick] = useState(0)
  const pastKey = `${version}|${pastTick}`
  const past = usePastPlans(today, pastKey)
  const hasPast = plans.some((p) => p.dinners.length > 0 && !isOpenPlan(p, today)) || (past.list ? past.list.plans.length > 0 : null)
  const askedId = param !== undefined && param !== OVERVIEW_PARAM && !open.some((p) => p.id === param) ? param : undefined
  const askedPast = useAskedPlan(askedId, pastKey)
  const view = planView(open, param, loaded, today, hasPast, askedPast)
  const shown = view.kind === 'plan' ? view.plan : null
  const closed = shown ? isClosed(shown, today) : false
  const { markFromOverview, goBack } = useOverviewBack(OVERVIEW_HASH, view.kind === 'overview')
  const redirect = view.kind === 'plan' && view.redirect ? view.plan.id : null
  useEffect(() => {
    if (!redirect) return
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
      if (open.length < 2 && !hasPast) return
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
    else {
      setSheet(openDinner)
      showDay('rate' in openDinner ? openDinner.rate : openDinner.day)
    }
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
  const [picking, setPicking] = useState<number | null>(null)
  const [refusal, showRefusal] = useTimedValue<string>()
  const tell = (refused: string | null) => {
    if (refused) showRefusal(refused)
  }
  const [flash, setFlash] = useState<number | null>(null)
  const dishIds = open.flatMap((p) => dinnerRecipeIds(p.dinners))
  const prePrep = usePrePrep(dishIds)
  usePrefetchImages(dishIds)
  const showDay = (day: number) => {
    setTimeout(() => {
      document.querySelector(`.days > li[data-day="${day}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      setFlash(day)
      setTimeout(() => setFlash((f) => (f === day ? null : f)), 1600)
    }, 60)
  }
  useOpeningScroll(loaded && !redirect, shown ?? null, today)
  const start = defaultStart(plans, today)
  const chatPlan = shown?.status === 'draft' && shown.id && !closed ? shown : undefined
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
  const dayActions = (day: number) => (
    <>
      <button className="btn small" disabled={busy} onClick={() => setSheet({ move: day })}><Calendar />Flyt</button>
      <button className="btn small" disabled={busy} onClick={() => {
        setSheet(null)
        tell(state.pushDinners(day))
      }}><Right />Skub en dag</button>
      <button className="btn small danger" disabled={busy} onClick={() => {
        setSheet(null)
        state.removeDinner(day)
      }}><Trash />Fjern middagen</button>
    </>
  )
  const menuActions = (day: number, plan: Plan, date: string) => (
    <>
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
        <span id={`limit-pick-${day}`} className="limit-pick-label"><LimitDial limit={current} />Maks tid</span>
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
          className="madplan-head list-head"
          back={{ label: 'Alle madplaner', onClick: goBack }}
          title="Madplan"
        />
      ) : (
        <PageHeader title={view.kind === 'overview' ? 'Madplaner' : 'Madplan'} className="madplan-head" />
      )}

      {error && <p className="error">{error}</p>}
      {view.kind === 'loading' && <p className="hint quiet-load">Henter madplanerne…</p>}
      {view.kind === 'missing' && <p className="hint gone-page">Madplanen findes ikke længere.</p>}
      {loaded && open.length === 0 && !busy && view.kind !== 'missing' && (
        <div className="empty-plan">
          <p>Ingen middage planlagt.</p>
          <button className="btn primary compact" onClick={() => setSheet({ create: true })}><Sliders />Ny madplan</button>
        </div>
      )}
      {loaded && open.length === 0 && busy && view.kind !== 'missing' && <p className="hint">Finder retter…</p>}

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
          today={today}
          eaten={eaten}
          thaw={thaw}
          prePrep={prePrep}
          flash={flash}
          closed={closed}
          onSheet={setSheet}
          onPick={setPicking}
          onTell={tell}
        />
      )}

      {view.kind === 'plan' && !view.back && newPlan}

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
          {pastOpen && (
            <div id="past-plans-list">
              <PlanCards rows={overviewRows(pastShown, pendingDates, today)} past onOpen={openFromOverview} />
              {pastHidden ? (
                <button className="link-btn past-more" onClick={() => setPastAll(true)}>Vis flere</button>
              ) : past.list.more && <button className="link-btn past-more" onClick={past.more}>Vis ældre</button>}
            </div>
          )}
        </section>
      )}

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
          <Sheet onClose={() => setSheet(null)} label="Slet madplanen" title={`Slet madplanen (${dinnersText(plan.dinners.length)})?`}>
            <p className="hint">Sletter {rangeLabel(firstDate(plan), lastDate(plan))} med retter og indkøb. Bedømmelser bevares.</p>
            <div className="actions sheet-actions">
              <button className="btn" onClick={() => setSheet(null)}>Annuller</button>
              <button className="btn danger-fill" onClick={() => {
                setSheet(null)
                if (param === plan.id) location.replace(OVERVIEW_HASH)
                state.remove(plan.id!)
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
            ready={isReady(plan) || past}
            editable={editable}
            kept={dinner.kept}
            onClose={() => setSheet(null)}
            dayActions={editable && dayActions(dinner.day)}
            notice={retiredText(recipe) && (
              <p className="retired-note sheet-note">
                <span>{retiredText(recipe)}</span>
                {!past && plan.status === 'draft' && dinner.kept && (
                  <button className="btn small" disabled={busy} onClick={() => state.swapRetired(plan.id!, { day: sheet.day, part: isSide ? 'side' : 'main' })}>
                    <Shuffle />{isSide ? 'Nyt tilbehør' : 'Ny ret'}
                  </button>
                )}
              </p>
            )}
            shuffleLabel={isSide ? 'Nyt tilbehør' : 'Ny ret'}
            onShuffle={() => state.shufflePart(sheet.day, isSide ? 'side' : 'main')}
            onShuffleDay={dinner.side ? () => {
              setSheet(null)
              state.shuffle(sheet.day)
            } : undefined}
            onKeep={() => state.toggleKeep(sheet.day)}
            onSearch={() => {
              setSheet(null)
              setPicking(sheet.day)
            }}
          />
        )
      })()}
      {sheet && 'more' in sheet && (() => {
        const hit = find(sheet.more)
        if (!hit) return null
        return <DayMenu day={hit.dinner.day} date={hit.dinner.date} recipe={hit.dinner.main} anchor={sheet.anchor} onClose={() => setSheet(null)}>{limitPick(hit.dinner.day)}{menuActions(hit.dinner.day, hit.plan, hit.dinner.date)}</DayMenu>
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
      {picking !== null && (() => {
        const hit = find(picking)
        return (
          <div className="picker-layer">
            <div className="app">
              <Explore
                household={household}
                pick={{
                  label: hit ? shortDate(hit.dinner.date) : '',
                  onClose: () => setPicking(null),
                  onPick: (r) => {
                    setPicking(null)
                    state.setMain(picking, r)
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
            {!past && <span className={`plan-status${row.ready ? ' ready' : ''}`}>{row.ready ? 'Klar' : 'Forslag'}</span>}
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
                    <span className="strip-dot" aria-hidden="true" />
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

function useOpeningScroll(loaded: boolean, plan: Plan | null, today: string) {
  const done = useRef(false)
  useEffect(() => {
    if (!loaded || done.current || !plan) return
    done.current = true
    const next = plan.dinners.find((s) => s.date >= today)
    if (!next || plan.dinners[0]?.date >= today) return
    setTimeout(() => document.querySelector(`.days > li[data-day="${next.day}"]`)?.scrollIntoView({ block: 'start' }), 50)
  }, [loaded, plan?.id, today])
}

function PlanDetail({ plan, household, state, shopping, onFreezer, today, eaten, thaw, prePrep, flash, closed, onSheet, onPick, onTell }: {
  plan: Plan
  household: Household
  state: PlansState
  shopping: ListItem[]
  onFreezer: (planId: string, keys: string[]) => void
  today: string
  eaten: boolean
  thaw: Map<string, string[]>
  prePrep: Record<string, number>
  flash: number | null
  closed: boolean
  onSheet: (s: SheetState) => void
  onPick: (day: number) => void
  onTell: (refused: string | null) => void
}) {
  const { busy, swapped } = state
  const ready = isReady(plan)
  const draft = !ready && !closed
  const rows = planRows(plan)
  const diets = planDiets(plan.dinners, plan.settings)
  const retired = retiredParts(plan.dinners).filter((h) => h.day >= dayNo(today))
  const retiredKey = retiredDismissKey(plan.id ?? 'new', retired)
  const [retiredSeen, setRetiredSeen] = useState<string | null>(null)
  const showRetiredBanner = draft && retired.length > 0 && retiredSeen !== retiredKey && !localStorage.getItem(retiredKey)
  const closeRetiredBanner = () => {
    localStorage.setItem(retiredKey, '1')
    setRetiredSeen(retiredKey)
  }
  const chunks = chunkRows(rows, 7)
  const missing = draft ? missingIncludes(plan.dinners, plan.settings.include) : []
  const { rated, total } = ratedSoFar(plan, today, eaten)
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

  return (
    <section ref={rootRef} className={`plan-group${ready ? ' ready' : ''}${drag ? ' drag-on' : ''}`} aria-label={`Madplan ${rangeLabel(firstDate(plan), lastDate(plan))}`}>
      <header className="plan-head">
        <div className="plan-title">
          <h2>{rangeLabel(firstDate(plan), lastDate(plan))}</h2>
          {draft && <span className="plan-status">Forslag</span>}
          {total > 0 && rated < total && <span className="plan-rated">{rated} af {total} bedømt</span>}
        </div>
      </header>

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
          <SettingsLine settings={plan.settings} onOpen={() => onSheet({ settings: plan.id! })} />
        </section>
      )}
      {missing.length > 0 && (
        <p className="hint include-miss" role="status">Ingen ret med {listText(missing, 'eller')} passer til kravene.</p>
      )}
      {showRetiredBanner && plan.id && (
        <div className="notice retired-banner" role="status">
          <span>{retiredCountText(retired.length)}.</span>
          <button className="btn small primary" disabled={busy} onClick={() => {
            closeRetiredBanner()
            state.swapRetired(plan.id!)
          }}><Shuffle />{retired.length === 1 ? 'Nyt forslag' : 'Nye forslag'}</button>
          <button className="icon-btn quiet" aria-label="Luk" onClick={closeRetiredBanner}><Close /></button>
        </div>
      )}

      {draft && plan.id && (() => {
        const before = addDays(firstDate(plan), -1)
        const open = freeDayBefore(state.plans, plan, today)
        const why = open ? undefined : before < today ? 'Dagen før er gået.' : 'Dagen før er i en anden madplan.'
        return (
          <div className="add-day top">
            <button className="link-btn with-icon" disabled={busy || !open} title={why} aria-label={`Tilføj ${shortDate(before)}`} onClick={() => onTell(state.addDayBefore(plan.id!))}><Plus />Tilføj dag</button>
          </div>
        )
      })()}
      {chunks.map((chunk, ci) => {
        const width = Math.max(6, chunks[0].filter((r) => r.dinner).length)
        const pad = width - chunk.filter((r) => r.dinner).length
        return (
          <ol
            key={ci}
            className={`days dated ${width <= 6 ? 'row-6' : 'row-7'}${draft ? '' : ' readonly'}`}
            style={{ '--cols': [...chunk.map((r) => (r.dinner ? 'minmax(0, 1fr)' : '2.6rem')), ...Array(pad).fill('minmax(0, 1fr)')].join(' ') } as React.CSSProperties}
          >
            {chunk.map((row) => {
              if (!row.dinner) {
                return (
                  <li key={row.date} className={`day gap${dragClass(row.date)}`} data-date={row.date}>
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
              return (
                <DinnerCard
                  key={row.date}
                  dinner={row.dinner}
                  today={today}
                  eaten={eaten}
                  draft={draft}
                  busy={busy}
                  diet={diets.get(row.dinner.day)}
                  limit={limitOn(plan.settings, row.dinner.date)}
                  prePrep={prePrep}
                  thaw={thaw}
                  swapped={swapped.has(row.dinner.day)}
                  flash={flash === row.dinner.day}
                  movable={draft && Boolean(plan.id)}
                  dragClass={dragClass(row.date)}
                  state={state}
                  onSheet={onSheet}
                  onPick={onPick}
                />
              )
            })}
          </ol>
        )
      })}

      {draft && plan.id && (
        <div className="add-day">
          <button className="link-btn with-icon" disabled={busy} aria-label={`Tilføj ${shortDate(lastDate(plan) >= today ? addDays(lastDate(plan), 1) : today)}`} onClick={() => onTell(state.addDayAfter(plan.id!))}><Plus />Tilføj dag</button>
        </div>
      )}

      <p className="sr-only" role="status">{said}</p>

      {draft && <SeasonLine dinners={plan.dinners.filter((s) => s.date >= today)} />}

      {draft && plan.id && (
        <div className="actions plan-actions draft-actions">
          <button className="btn" onClick={() => state.shuffleRest(plan.id!)} disabled={busy}>{busy ? <Loader /> : <Shuffle />}Nye forslag</button>
          <button className="btn primary" onClick={() => state.setStatus(plan.id!, 'locked')} disabled={busy || plan.dinners.some((s) => !s.main)}>Madplanen er klar</button>
        </div>
      )}
      {draft && plan.id && (
        <div className="plan-delete">
          <button className="link-btn with-icon danger" onClick={() => onSheet({ delete: plan.id! })} disabled={busy}><Trash />Slet madplanen</button>
        </div>
      )}
      {ready && !closed && (
        <div className="actions plan-actions">
          <button className="btn" onClick={() => state.setStatus(plan.id!, 'draft')} disabled={busy}>Redigér madplanen</button>
        </div>
      )}
    </section>
  )
}

function DinnerCard({ dinner: s, today, eaten, draft, busy, diet, limit, prePrep, thaw, swapped, flash, movable, dragClass, state, onSheet, onPick }: {
  dinner: Dinner
  today: string
  eaten: boolean
  draft: boolean
  busy: boolean
  diet: Diet | undefined
  limit: DayLimit
  prePrep: Record<string, number>
  thaw: Map<string, string[]>
  swapped: boolean
  flash: boolean
  movable: boolean
  dragClass: string
  state: PlansState
  onSheet: (s: SheetState) => void
  onPick: (day: number) => void
}) {
  const past = s.date < today || (s.date === today && eaten)
  const editable = draft && !past
  const cat = s.main ? categoryOf(s.main) : 'other'
  const when = s.date === today && !past ? 'I aften' : null
  const label = shortDate(s.date)
  const prepOf = (r: Recipe) => [!past && !r.hidden && thaw.has(r.id) ? thawText(thaw.get(r.id)!) : null, prePrepText(prePrep[r.id])].filter(Boolean).join('. ')
  const drags = movable && !past
  return (
    <li
      data-day={s.day}
      data-date={s.date}
      data-drag={drags ? s.date : undefined}
      className={`day${flash ? ' flash' : ''}${s.main ? ' clickable' : ''} cat-${cat}${swapped ? ' swapped' : ''}${past ? ' past' : ''}${when ? ' tonight' : ''}${drags ? ' movable' : ''}${dragClass}`}
    >
      <div className="day-top">
        <span className="day-num" aria-current={when ? 'date' : undefined}>{when ?? dayHeading(s.date)}</span>
        {diet && !past && <span className="diet-day">{DIET_DAY_LABEL[diet]}</span>}
        {s.main && <CategoryBadge recipe={s.main} />}
        {s.main && diet && !past && dietDiffers(diet, cat) && <span className="diet-note">({DIET_DAY_LABEL[diet].toLowerCase()})</span>}
        {drags && <span className="drag-grip" title="Træk til en anden dag" aria-hidden="true"><Grip /></span>}
      </div>
      <div className="day-body">
        {s.main ? (
          <>
            <button className="dish" onClick={() => onSheet({ day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
            {s.main.rating != null && <span className="dish-rating"><StarsShown value={s.main.rating} /></span>}
            <DishMeta recipe={s.main} prep={prepOf(s.main)} limit={draft && !past ? limit : null} />
            {s.side ? (
              <div className="side-row">
                <button className="side" onClick={() => onSheet({ day: s.day, tab: 'side' })}>
                  <span className="side-plus" aria-hidden="true"><Plus /></span><span className="side-label">Tilbehør</span>{displayName(s.side.name)}
                </button>
                {s.side.rating != null && <StarsShown value={s.side.rating} />}
                <DishMeta recipe={s.side} prep={prepOf(s.side)} />
                {editable && (
                  <button className="side-remove" title="Fjern tilbehør" aria-label={`Fjern tilbehør ${label}`} disabled={busy} onClick={() => state.removeSide(s.day)}>
                    <Close />
                  </button>
                )}
              </div>
            ) : editable && (
              <button className="add-side" disabled={busy} onClick={() => state.shufflePart(s.day, 'side')}>
                <Plus />Tilbehør
              </button>
            )}
            {!past && retiredParts([s]).map((h) => (
              <p key={h.part} className="retired-note">
                <span>{h.part === 'side' ? `Tilbehøret: ${retiredText(h.recipe)}` : retiredText(h.recipe)}</span>
                {editable && (
                  <button className="link-btn" disabled={busy} onClick={() => state.shufflePart(s.day, h.part)}>
                    {h.part === 'side' ? 'Nyt tilbehør' : 'Ny ret'}
                  </button>
                )}
              </p>
            ))}
          </>
        ) : (
          <>
            <span className="empty-day">Ingen ret passer. Løsn kravene.</span>
            {draft && (
              <button className="link-btn with-icon danger empty-remove" disabled={busy} onClick={() => state.removeDinner(s.day)}><Trash />Fjern middagen</button>
            )}
          </>
        )}
      </div>
      {((past && needsRating(s)) || editable) && <div className="day-foot">
        <span className="meta" />
        {past && needsRating(s) && (
          <button className="btn small rate-btn" onClick={() => onSheet({ rate: s.day })}>Bedøm</button>
        )}
        {editable && (
          <span className="day-actions">
            <button className="icon-btn" aria-pressed={s.kept} title={s.kept ? 'Behold ikke' : 'Behold'} aria-label={s.kept ? `Behold ikke ${label}` : `Behold ${label}`} disabled={busy} onClick={() => state.toggleKeep(s.day)}>
              <Pin />
            </button>
            <button className="icon-btn" title="Find selv" aria-label={`Find en ret til ${label}`} disabled={busy} onClick={() => onPick(s.day)}>
              <Search />
            </button>
            <button className="icon-btn" title="Nyt forslag" aria-label={`Byt ${label}`} disabled={s.kept || busy} onClick={() => state.shuffle(s.day)}>
              <Shuffle />
            </button>
            <button className="icon-btn day-more" title="Mere" aria-label={`Mere for ${label}`} aria-haspopup="dialog" disabled={busy} onClick={(e) => onSheet({ more: s.day, anchor: popAnchor(e.currentTarget, 6, MENU_ROOM) })}>
              <Dots />
            </button>
          </span>
        )}
      </div>}
    </li>
  )
}

/** With a time limit the clock becomes a dial filled to the limit. */
function DishMeta({ recipe, prep, limit = null }: { recipe: Recipe; prep: string; limit?: DayLimit }) {
  const time = minutes(recipe)
  const source = host(recipe.source_url)
  if (!time && !source && !prep) return null
  const over = limit !== null && totalMinutes(recipe) > limit
  const limitText = limit && (over ? `Over ${limit} min` : `Maks ${limit} min`)
  return (
    <span className="meta dish-meta">
      {time && (limit ? (
        <span className={`time day-limit${over ? ' over' : ''}`} title={limitText!}>
          <span role="img" aria-label={limitText!}><LimitDial limit={limit} /></span>{time}
        </span>
      ) : <span className="time"><Clock />{time}</span>)}
      {source && <span className="source">{source}</span>}
      {prep && <span className="pre-prep-mark" role="img" title={prep} aria-label={prep}><Hourglass /></span>}
    </span>
  )
}

const MENU_ROOM = 440


function DayMenu({ day, date, recipe, anchor, onClose, children }: { day: number; date: string; recipe: Recipe | null; anchor: CSSProperties; onClose: () => void; children: React.ReactNode }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.focus()
    return () => {
      document.querySelector<HTMLElement>(`.days > li[data-day="${day}"] .day-more`)?.focus()
    }
  }, [day])
  return (
    <Sheet onClose={onClose} label={`Mere for ${shortDate(date)}`} className="pop day-menu" style={anchor}>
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

export function usePrePrep(ids: string[]): Record<string, number> {
  const key = [...new Set(ids)].sort().join(',')
  return useLoaded<Record<string, number>>(() => api.prePrep(key ? key.split(',') : []), [key], {})
}

