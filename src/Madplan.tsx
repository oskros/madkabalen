import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { CategoryBadge } from './CategoryBadge'
import { categoryOf, dietDiffers } from './category'
import { Explore } from './Explore'
import { Calendar, Clock, Close, Dots, Grip, Hourglass, Loader, Pin, Plus, Right, Search, Shuffle, Sliders, Trash } from './icons'
import { displayName, host, minutes, startWhen, thawText } from './recipeText'
import { hiddenCountText, hiddenDismissKey, hiddenParts, hiddenText } from './hidden'
import { useTimedValue } from './Toast'
import { MoveSheet } from './MoveSheet'
import { StarsShown } from './Stars'
import { isDue, needsRating } from './ratingPrompt'
import { missingIncludes, planDiets } from './planner'
import { SeasonLine } from './SeasonLine'
import type { Diet } from '../supabase/functions/chat/diet'
import { listText } from './text'
import { Sheet } from './Sheet'
import { PageHeader } from './PageHeader'
import { RecipeSheet, SheetTabs, usePrefetchImages } from './RecipeSheet'
import { RateSheet } from './RateSheet'
import { SettingsLine, SettingsSheet } from './WeekSettings'
import type { Recipe, Slot } from './types'
import type { ListItem } from './lists'
import type { PlansState } from './usePlan'
import { addDays, dayHeading, dayNo, rangeLabel, shortDate, today as todayIn } from './dates'
import { useMinute } from './useRatingPrompts'
import { chunkRows, defaultStart, dinnersText, firstDate, isOpenPlan, lastDate, planRows, ratedCount } from './plans'
import { CreateSheet } from './CreateSheet'
import { overviewHash, overviewParam, overviewRows, planHash, planView, type OverviewRow } from './planView'
import { dayBefore, reorderMoves } from './adjust'
import { dropDates, dropText } from './dinnerDrag'
import { useDinnerDrag } from './useDinnerDrag'
import { FreezerLine, FreezerSheet, useFreezerMeat } from './Freezer'
import './lists.css'
import './madplan.css'

const dietDayLabel: Record<Diet, string> = { pesc: 'Fiskedag', veg: 'Vegetardag', vegan: 'Vegansk dag' }

type SheetState = null | { settings: string } | { delete: string } | { create: true } | { day: number; tab: 'main' | 'side' } | { move: number } | { rate: number } | { more: number; anchor: CSSProperties }

export type DinnerRequest = { day: number; tab: 'main' | 'side' }

export type ChatPlanReport = (planId: string | null, showDay: ((day: number) => void) | null) => void

export function Madplan({ state, household, open: param, shopping = [], pending = [], thaw = new Map(), openDinner, onOpened, onChatPlan }: {
  state: PlansState
  household: Household
  open?: string
  shopping?: ListItem[]
  pending?: Slot[]
  thaw?: Map<string, string[]>
  openDinner?: DinnerRequest | null
  onOpened?: () => void
  onChatPlan?: ChatPlanReport
}) {
  const { plans, loaded, busy, error } = state
  const now = useMinute()
  const today = todayIn(now)
  const eaten = isDue(today, now, household.dinner_time)
  const open = plans.filter((p) => isOpenPlan(p, today))
  const version = plans.map((p) => `${p.id}:${p.status}:${p.slots.length}`).join()
  const [pastTick, setPastTick] = useState(0)
  const pastKey = `${version}|${pastTick}`
  const past = usePastPlans(today, pastKey)
  const hasPast = plans.some((p) => p.slots.length > 0 && !isOpenPlan(p, today)) || (past.list ? past.list.plans.length > 0 : null)
  const askedId = param !== undefined && param !== overviewParam && !open.some((p) => p.id === param) ? param : undefined
  const askedPast = useAskedPlan(askedId, pastKey)
  const view = planView(open, param, loaded, today, hasPast, askedPast)
  const shown = view.kind === 'plan' ? view.plan : null
  const closed = shown ? isClosed(shown, today) : false
  const fromOverview = useRef(false)
  const redirect = view.kind === 'plan' && view.redirect ? view.plan.id : null
  useEffect(() => {
    if (!redirect) return
    history.replaceState(null, '', overviewHash)
    fromOverview.current = true
    location.hash = planHash(redirect)
  }, [redirect])
  useEffect(() => {
    if (view.kind === 'overview') fromOverview.current = false
  }, [view.kind])
  const goBack = () => {
    if (fromOverview.current) history.back()
    else location.replace(overviewHash)
  }
  const [opening, setOpening] = useState<string | null>(null)
  const created = opening ? open.find((p) => p.id && p.slots.some((s) => s.date === opening)) : undefined
  useEffect(() => {
    if (!created?.id) return
    setOpening(null)
    if (param === created.id || redirect === created.id) return
    if (param === overviewParam) {
      fromOverview.current = true
      location.hash = planHash(created.id)
    } else if (param === undefined) {
      if (open.length < 2 && !hasPast) return
      history.replaceState(null, '', overviewHash)
      fromOverview.current = true
      location.hash = planHash(created.id)
    } else {
      location.replace(planHash(created.id))
    }
  }, [created?.id])
  const [sheet, setSheet] = useState<SheetState>(null)
  useEffect(() => {
    if (!openDinner) return
    setSheet(openDinner)
    onOpened?.()
  }, [openDinner])
  const rated = useRef(false)
  useEffect(() => {
    const on = () => {
      rated.current = true
    }
    window.addEventListener(api.ratedEvent, on)
    return () => window.removeEventListener(api.ratedEvent, on)
  }, [])
  useEffect(() => {
    if (sheet && 'tab' in sheet) return
    if (!rated.current) return
    rated.current = false
    state.reload()
    setPastTick((n) => n + 1)
  }, [sheet])
  const removePastDinner = (plan: Plan, day: number) => {
    api.savePlan({ ...plan, slots: plan.slots.filter((s) => s.day !== day) }).then((id) => {
      if (!id) location.replace(overviewHash)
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
  const dishIds = open.flatMap((p) => p.slots.flatMap((s) => [s.main?.id, s.side?.id])).filter((x): x is string => Boolean(x))
  const prePrep = usePrePrep(dishIds)
  usePrefetchImages(dishIds)
  const showDay = (day: number) => {
    setTimeout(() => {
      document.querySelector(`.days > li[data-day="${day}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      setFlash(day)
      setTimeout(() => setFlash((f) => (f === day ? null : f)), 1600)
    }, 60)
  }
  useOpeningScroll(loaded && Boolean(shown) && !redirect, shown ? [shown] : [], today)
  const start = defaultStart(plans, today)
  const chatPlan = shown?.status === 'draft' && shown.id && !closed ? shown : undefined
  const showDayRef = useRef(showDay)
  showDayRef.current = showDay
  const chatPlanId = view.kind === 'plan' ? chatPlan?.id ?? 'none' : null
  useEffect(() => {
    onChatPlan?.(chatPlanId, (day) => showDayRef.current(day))
  }, [chatPlanId])
  useEffect(() => () => onChatPlan?.(null, null), [])
  const pendingDates = new Set(pending.map((s) => s.date))
  const openFromOverview = (day?: number) => {
    fromOverview.current = true
    if (day !== undefined) setSheet({ day, tab: 'main' })
  }
  const [pastAll, setPastAll] = useState(false)
  const [pastOpen, setPastOpen] = useState(() => sessionStorage.getItem('past-open') === '1')
  const pastShown = pastAll ? past.list?.plans ?? [] : (past.list?.plans ?? []).slice(0, pastFew)
  const pastHidden = !pastAll && (past.list?.plans.length ?? 0) > pastFew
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
        tell(state.pushDay(day))
      }}><Right />Skub en dag</button>
      <button className="btn small danger" disabled={busy} onClick={() => {
        setSheet(null)
        state.removeDinner(day)
      }}><Trash />Fjern middagen</button>
    </>
  )
  const find = (day: number) => {
    for (const plan of shown ? [shown, ...plans] : plans) {
      const slot = plan.slots.find((s) => s.day === day)
      if (slot) return { plan, slot }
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
        <div className="empty-week">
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
        <PlanGroup
          key={shown.id ?? 'new'}
          plan={shown}
          household={household}
          state={state}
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
            <button id="past-plans-title" className="past-toggle" aria-expanded={pastOpen} aria-controls="past-plans-list" onClick={() => setPastOpen((o) => (sessionStorage.setItem('past-open', o ? '0' : '1'), !o))}>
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
            setOpening(dates.filter((d) => d >= today).sort()[0] ?? null)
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
            hint="Kun retter der ikke passer, byttes."
            applyLabel="Gem"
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
          <Sheet onClose={() => setSheet(null)} label="Slet madplanen" title={`Slet madplanen (${dinnersText(plan.slots.length)})?`}>
            <p className="hint">Sletter {rangeLabel(firstDate(plan), lastDate(plan))} med retter og indkøb. Bedømmelser bevares.</p>
            <div className="actions sheet-actions">
              <button className="btn" onClick={() => setSheet(null)}>Annuller</button>
              <button className="btn danger-fill" onClick={() => {
                setSheet(null)
                if (param === plan.id) location.replace(overviewHash)
                state.remove(plan.id!)
              }}>Slet madplanen</button>
            </div>
          </Sheet>
        )
      })()}
      {sheet && 'rate' in sheet && (() => {
        const slot = find(sheet.rate)?.slot
        if (!slot?.main) return null
        return <RateSheet slot={slot} onClose={() => setSheet(null)} onRecipe={(side) => setSheet({ day: slot.day, tab: side && slot.side ? 'side' : 'main' })} />
      })()}
      {sheet && 'tab' in sheet && (() => {
        const hit = find(sheet.day)
        if (!hit) return null
        const { plan, slot } = hit
        const recipe = sheet.tab === 'side' && slot.side ? slot.side : slot.main
        if (!recipe) return null
        const past = slot.date < today
        const editable = plan.status === 'draft' && !past
        const isSide = recipe === slot.side
        return (
          <RecipeSheet
            recipe={recipe}
            header={slot.side && slot.main ? (
              <SheetTabs main={slot.main} side={slot.side} tab={isSide ? 'side' : 'main'} onTab={(tab) => setSheet({ day: sheet.day, tab })} />
            ) : undefined}
            footer={(
              <>
                {slot.side && recipe === slot.main && (
                  <button className="link-btn next-dish" onClick={() => setSheet({ day: sheet.day, tab: 'side' })}>
                    Tilbehør: <strong>{displayName(slot.side.name)}</strong>
                  </button>
                )}
                {past && (plan.status === 'draft' || (closed && plan === shown)) && (
                  <button className="link-btn with-icon danger remove-dinner" onClick={() => {
                    setSheet(null)
                    if (closed && plan === shown) removePastDinner(plan, slot.day)
                    else state.removeDinner(slot.day)
                  }}><Trash />Fjern middagen</button>
                )}
              </>
            )}
            household={household}
            thaw={past ? undefined : thaw.get(recipe.id)}
            ready={plan.status === 'locked' || past}
            editable={editable}
            kept={slot.locked}
            onClose={() => setSheet(null)}
            dayActions={editable && dayActions(slot.day)}
            notice={hiddenText(recipe) && (
              <p className="hidden-note sheet-note">
                <span>{hiddenText(recipe)}</span>
                {!past && plan.status === 'draft' && slot.locked && (
                  <button className="btn small" disabled={busy} onClick={() => state.swapHidden(plan.id!, { day: sheet.day, part: isSide ? 'side' : 'main' })}>
                    <Shuffle />{isSide ? 'Nyt tilbehør' : 'Ny ret'}
                  </button>
                )}
              </p>
            )}
            shuffleLabel={sheet.tab === 'side' && slot.side ? 'Nyt tilbehør' : 'Ny ret'}
            onShuffle={() => state.shufflePart(sheet.day, sheet.tab === 'side' && slot.side ? 'side' : 'main')}
            onShuffleDay={slot.side ? () => {
              setSheet(null)
              state.shuffle(sheet.day)
            } : undefined}
            onKeep={() => state.toggleLock(sheet.day)}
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
        return <DayMenu day={hit.slot.day} date={hit.slot.date} anchor={sheet.anchor} onClose={() => setSheet(null)}>{dayActions(hit.slot.day)}</DayMenu>
      })()}
      {sheet && 'move' in sheet && (() => {
        const hit = find(sheet.move)
        if (!hit) return null
        return (
          <MoveSheet
            plans={plans}
            plan={hit.plan}
            slot={hit.slot}
            today={today}
            onClose={() => setSheet(null)}
            onMove={(to) => {
              setSheet(null)
              const refused = state.moveDinner(hit.slot.day, to)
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
            <div className="app wide">
              <Explore
                household={household}
                pick={{
                  label: hit ? shortDate(hit.slot.date) : '',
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

const pastPage = 10
const pastFew = 3

const isClosed = (plan: Plan, today: string) => plan.slots.length > 0 && lastDate(plan) < today

function usePastPlans(today: string, key: string) {
  const [count, setCount] = useState(pastPage)
  const [list, setList] = useState<{ plans: Plan[]; more: boolean } | null>(null)
  useEffect(() => {
    let live = true
    api.pastPlans(today, count).then((d) => live && setList(d)).catch(() => live && setList((l) => l ?? { plans: [], more: false }))
    return () => {
      live = false
    }
  }, [today, count, key])
  return { list, more: () => setCount((c) => c + pastPage) }
}

function useAskedPlan(id: string | undefined, key: string): Plan | null | undefined {
  const [got, setGot] = useState<{ id: string; plan: Plan | null } | null>(null)
  useEffect(() => {
    if (!id) return
    let live = true
    api.planById(id).then((plan) => live && setGot({ id, plan })).catch(() => live && setGot({ id, plan: null }))
    return () => {
      live = false
    }
  }, [id, key])
  return id && got?.id === id ? got.plan : undefined
}

function PlanCards({ rows, past = false, onOpen }: { rows: OverviewRow[]; past?: boolean; onOpen: (day?: number) => void }) {
  return (
    <ul className={`plan-rows${past ? ' past' : ''}`}>
      {rows.map((row) => (
        <li key={row.id} className={`plan-row${row.ready ? ' ready' : ''}`}>
          <a className="plan-row-head" href={planHash(row.id)} onClick={() => onOpen()}>
            <span className="plan-row-title">
              <strong>{rangeLabel(row.first, row.last)}</strong>
              {row.rate && <span className="plan-dot" role="img" aria-label="Venter på bedømmelse" />}
            </span>
            {!past && <span className={`plan-status${row.ready ? ' ready' : ''}`}>{row.ready ? 'Klar' : 'Forslag'}</span>}
            <span className="plan-row-notes">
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

function useOpeningScroll(loaded: boolean, open: Plan[], today: string) {
  const done = useRef(false)
  useEffect(() => {
    if (!loaded || done.current || !open.length) return
    done.current = true
    const next = open.flatMap((p) => p.slots).find((s) => s.date >= today)
    if (!next || open[0].slots[0]?.date >= today) return
    setTimeout(() => document.querySelector(`.days > li[data-day="${next.day}"]`)?.scrollIntoView({ block: 'start' }), 50)
  }, [loaded, open, today])
}

function PlanGroup({ plan, household, state, today, eaten, thaw, prePrep, flash, closed, onSheet, onPick, onTell }: {
  plan: Plan
  household: Household
  state: PlansState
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
  const ready = plan.status === 'locked'
  const draft = !ready && !closed
  const rows = planRows(plan)
  const diets = planDiets(plan.slots, plan.settings)
  const hidden = hiddenParts(plan.slots).filter((h) => h.day >= dayNo(today))
  const hiddenKey = hiddenDismissKey(plan.id ?? 'new', hidden)
  const [hiddenSeen, setHiddenSeen] = useState<string | null>(null)
  const showHiddenBanner = draft && hidden.length > 0 && hiddenSeen !== hiddenKey && !localStorage.getItem(hiddenKey)
  const closeHiddenBanner = () => {
    localStorage.setItem(hiddenKey, '1')
    setHiddenSeen(hiddenKey)
  }
  const chunks = chunkRows(rows, 7)
  const missing = draft ? missingIncludes(plan.slots, plan.settings.include) : []
  const { rated, total } = ratedCount({ ...plan, slots: plan.slots.filter((s) => s.date < today) })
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
  const freezer = useFreezerMeat(plan, household)
  const [askFreezer, setAskFreezer] = useState(false)
  const [freezerOpen, setFreezerOpen] = useState(false)
  useEffect(() => {
    if (!askFreezer || !ready || !freezer.loaded) return
    setAskFreezer(false)
    if (freezer.meat.length) setFreezerOpen(true)
  }, [askFreezer, ready, freezer.loaded, freezer.meat.length])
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

      {ready && !closed && plan.id && freezer.meat.length > 0 && (
        <section className="plan-tools" aria-label="Fra fryseren">
          <FreezerLine chosen={freezer.chosen} onOpen={() => setFreezerOpen(true)} />
        </section>
      )}
      {freezerOpen && plan.id && (
        <FreezerSheet meat={freezer.meat} chosen={plan.freezer ?? []} onChange={(names) => state.setFreezer(plan.id!, names)} onClose={() => setFreezerOpen(false)} />
      )}
      {draft && plan.id && (
        <section className="plan-tools" aria-label="Madplanen">
          <SettingsLine settings={plan.settings} onOpen={() => onSheet({ settings: plan.id! })} />
        </section>
      )}
      {missing.length > 0 && (
        <p className="hint include-miss" role="status">Ingen ret med {listText(missing, 'eller')} passer til kravene.</p>
      )}
      {showHiddenBanner && plan.id && (
        <div className="notice hidden-banner" role="status">
          <span>{hiddenCountText(hidden.length)}.</span>
          <button className="btn small primary" disabled={busy} onClick={() => {
            closeHiddenBanner()
            state.swapHidden(plan.id!)
          }}><Shuffle />{hidden.length === 1 ? 'Nyt forslag' : 'Nye forslag'}</button>
          <button className="icon-btn quiet" aria-label="Luk" onClick={closeHiddenBanner}><Close /></button>
        </div>
      )}

      {draft && plan.id && (() => {
        const before = addDays(firstDate(plan), -1)
        const open = dayBefore(state.plans, plan, today)
        const why = open ? undefined : before < today ? 'Dagen før er gået.' : 'Dagen før er i en anden madplan.'
        return (
          <div className="add-day top">
            <button className="link-btn with-icon" disabled={busy || !open} title={why} aria-label={`Tilføj ${shortDate(before)}`} onClick={() => onTell(state.earlierDay(plan.id!))}><Plus />Tilføj dag</button>
          </div>
        )
      })()}
      {chunks.map((chunk, ci) => {
        const width = Math.max(6, chunks[0].filter((r) => r.slot).length)
        const pad = width - chunk.filter((r) => r.slot).length
        return (
          <ol
            key={ci}
            className={`days dated ${width <= 6 ? 'row-6' : 'row-7'}${draft ? '' : ' readonly'}`}
            style={{ '--cols': [...chunk.map((r) => (r.slot ? 'minmax(0, 1fr)' : '2.6rem')), ...Array(pad).fill('minmax(0, 1fr)')].join(' ') } as React.CSSProperties}
          >
            {chunk.map((row) => {
              if (!row.slot) {
                return (
                  <li key={row.date} className={`day gap${dragClass(row.date)}`} data-date={row.date}>
                    <span className="day-num">{dayHeading(row.date)}</span>
                    <span className="gap-text">Ingen middag</span>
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
                  slot={row.slot}
                  today={today}
                  eaten={eaten}
                  draft={draft}
                  busy={busy}
                  diet={diets.get(row.slot.day)}
                  prePrep={prePrep}
                  thaw={thaw}
                  swapped={swapped.has(row.slot.day)}
                  flash={flash === row.slot.day}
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
          <button className="link-btn with-icon" disabled={busy} aria-label={`Tilføj ${shortDate(lastDate(plan) >= today ? addDays(lastDate(plan), 1) : today)}`} onClick={() => onTell(state.moreDays(plan.id!))}><Plus />Tilføj dag</button>
        </div>
      )}

      <p className="sr-only" role="status">{said}</p>

      {draft && <SeasonLine slots={plan.slots.filter((s) => s.date >= today)} />}

      {draft && plan.id && (
        <div className="actions week-actions">
          <button className="btn" onClick={() => state.shuffleRest(plan.id!)} disabled={busy}>{busy ? <Loader /> : <Shuffle />}Nye forslag</button>
          <button className="btn primary" onClick={() => state.setStatus(plan.id!, 'locked')?.then((ok) => ok && setAskFreezer(true))} disabled={busy || plan.slots.some((s) => !s.main)}>Madplanen er klar</button>
        </div>
      )}
      {draft && plan.id && (
        <div className="plan-delete">
          <button className="link-btn with-icon danger" onClick={() => onSheet({ delete: plan.id! })} disabled={busy}><Trash />Slet madplanen</button>
        </div>
      )}
      {ready && !closed && (
        <div className="actions week-actions">
          <button className="btn" onClick={() => state.setStatus(plan.id!, 'draft')} disabled={busy}>Redigér madplanen</button>
        </div>
      )}
    </section>
  )
}

function DinnerCard({ slot: s, today, eaten, draft, busy, diet, prePrep, thaw, swapped, flash, movable, dragClass, state, onSheet, onPick }: {
  slot: Slot
  today: string
  eaten: boolean
  draft: boolean
  busy: boolean
  diet: Diet | undefined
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
  const prepOf = (r: Recipe) => [...(!past && !r.hidden && thaw.has(r.id) ? [thawText(thaw.get(r.id)!)] : []), ...(prePrep[r.id] ? [`Start ${startWhen(prePrep[r.id])}`] : [])].join('. ')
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
        {diet && !past && <span className="diet-day">{dietDayLabel[diet]}</span>}
        {s.main && <CategoryBadge recipe={s.main} />}
        {s.main && diet && !past && dietDiffers(diet, cat) && <span className="diet-note">({dietDayLabel[diet].toLowerCase()})</span>}
        {drags && <span className="drag-grip" title="Træk til en anden dag" aria-hidden="true"><Grip /></span>}
      </div>
      <div className="day-body">
        {s.main ? (
          <>
            <button className="dish" onClick={() => onSheet({ day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
            {s.main.rating != null && <span className="dish-rating"><StarsShown value={s.main.rating} /></span>}
            <DishMeta recipe={s.main} prep={prepOf(s.main)} />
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
            {!past && hiddenParts([s]).map((h) => (
              <p key={h.part} className="hidden-note">
                <span>{h.part === 'side' ? `Tilbehøret: ${hiddenText(h.recipe)}` : hiddenText(h.recipe)}</span>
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
            <button className="icon-btn" aria-pressed={s.locked} title={s.locked ? 'Behold ikke' : 'Behold'} aria-label={s.locked ? `Behold ikke ${label}` : `Behold ${label}`} onClick={() => state.toggleLock(s.day)}>
              <Pin />
            </button>
            <button className="icon-btn" title="Find selv" aria-label={`Find en ret til ${label}`} disabled={busy} onClick={() => onPick(s.day)}>
              <Search />
            </button>
            <button className="icon-btn" title="Nyt forslag" aria-label={`Byt ${label}`} disabled={s.locked || busy} onClick={() => state.shuffle(s.day)}>
              <Shuffle />
            </button>
            <button className="icon-btn day-more" title="Mere" aria-label={`Mere for ${label}`} aria-haspopup="dialog" disabled={busy} onClick={(e) => onSheet({ more: s.day, anchor: menuAnchor(e.currentTarget) })}>
              <Dots />
            </button>
          </span>
        )}
      </div>}
    </li>
  )
}

function DishMeta({ recipe, prep }: { recipe: Recipe; prep: string }) {
  const time = minutes(recipe)
  const source = host(recipe.source_url)
  if (!time && !source && !prep) return null
  return (
    <span className="meta dish-meta">
      {time && <span className="time"><Clock />{time}</span>}
      {source && <span className="source">{source}</span>}
      {prep && <span className="pre-prep-mark" role="img" title={prep} aria-label={prep}><Hourglass /></span>}
    </span>
  )
}

const menuRoom = 200

function menuAnchor(button: HTMLElement): CSSProperties {
  const r = button.getBoundingClientRect()
  const top = Math.max(16, Math.min(r.bottom + 6, window.innerHeight - menuRoom - 16))
  return { '--pop-top': `${top}px`, '--pop-right': `${Math.max(16, window.innerWidth - r.right)}px` } as CSSProperties
}

function DayMenu({ day, date, anchor, onClose, children }: { day: number; date: string; anchor: CSSProperties; onClose: () => void; children: React.ReactNode }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('button')?.focus()
    return () => {
      document.querySelector<HTMLElement>(`.days > li[data-day="${day}"] .day-more`)?.focus()
    }
  }, [day])
  return (
    <Sheet onClose={onClose} label={`Mere for ${shortDate(date)}`} className="pop day-menu" style={anchor}>
      <div ref={list} className="day-menu-list">{children}</div>
    </Sheet>
  )
}

export function usePrePrep(ids: string[]): Record<string, number> {
  const [map, setMap] = useState<Record<string, number>>({})
  const key = [...new Set(ids)].sort().join(',')
  useEffect(() => {
    let live = true
    api.prePrep(key ? key.split(',') : []).then((m) => live && setMap(m)).catch(() => {})
    return () => {
      live = false
    }
  }, [key])
  return map
}

