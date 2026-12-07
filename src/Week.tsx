import { type CSSProperties, useEffect, useState } from 'react'
import * as api from './api'
import type { Household } from './api'
import { CategoryBadge } from './CategoryBadge'
import { categoryOf, dietDiffers } from './category'
import { Explore } from './Explore'
import { Clock, Close, Hourglass, Loader, Pin, Plus, Search, Shuffle, Sliders, Trash } from './icons'
import { displayName, host, minutes, startWhen, thawText } from './recipeText'
import { hiddenCountText, hiddenDismissKey, hiddenParts, hiddenText } from './hidden'
import { ReviewSheet } from './Notifications'
import { useReorder } from './reorder'
import { StarsShown } from './Stars'
import { Chat } from './Chat'
import { lockedCount, missingIncludes, weekDiets } from './planner'
import { SeasonLine } from './SeasonLine'
import type { Diet } from '../supabase/functions/chat/diet'
import { listText } from './text'
import { Sheet } from './Sheet'
import { WeekHeader } from './WeekNav'
import { RecipeSheet, SheetTabs, usePrefetchImages } from './RecipeSheet'
import { SettingsLine, SettingsSheet } from './WeekSettings'
import { defaultSettings, type Settings } from './types'
import { listHash, planList } from './route'
import type { usePlan } from './usePlan'
import { isoWeek, weekNumber, type SavedWeek } from './week'

type PlanState = ReturnType<typeof usePlan>

const dietDayLabel: Record<Diet, string> = { pesc: 'Fiskedag', veg: 'Vegetardag', vegan: 'Vegansk dag' }

export function Week({ state, week, setWeek, household, saved, thaw = new Set(), onRated }: {
  state: PlanState
  week: string
  setWeek: (w: string) => void
  household: Household
  saved: SavedWeek[]
  thaw?: Set<string>
  onRated: () => void
}) {
  const { plan, loading, busy, error, swapped } = state
  const [sheet, setSheet] = useState<null | 'settings' | 'delete' | { create: Settings } | { review: string } | { day: number; tab: 'main' | 'side' }>(null)
  const [picking, setPicking] = useState<number | null>(null)
  const [flash, setFlash] = useState<number | null>(null)
  const showDay = (day: number) => {
    setTimeout(() => {
      document.querySelector(`.days > li[data-day="${day}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      setFlash(day)
      setTimeout(() => setFlash((f) => (f === day ? null : f)), 1600)
    }, 60)
  }
  const ready = plan?.status === 'locked'
  const past = week < isoWeek()
  const editable = Boolean(plan) && !ready && !past
  const diets = plan ? weekDiets(plan.slots, plan.settings) : null
  const hidden = plan ? hiddenParts(plan.slots) : []
  const dishIds = plan ? plan.slots.flatMap((s) => [s.main?.id, s.side?.id]).filter((x): x is string => Boolean(x)) : []
  const prePrep = usePrePrep(dishIds)
  usePrefetchImages(dishIds)
  const { listRef, drag } = useReorder(editable && !busy, (from, to) => state.moveDay(from, to))
  const hiddenKey = hiddenDismissKey(week, hidden)
  const [hiddenSeen, setHiddenSeen] = useState<string | null>(null)
  const showHiddenBanner = editable && hidden.length > 0 && hiddenSeen !== hiddenKey && !localStorage.getItem(hiddenKey)
  const closeHiddenBanner = () => {
    localStorage.setItem(hiddenKey, '1')
    setHiddenSeen(hiddenKey)
  }

  return (
    <>
      <WeekHeader week={week} setWeek={setWeek} saved={saved} ready={ready && !past} />

      <div className="week-bar">
        {editable && plan && (
          <section className="plan-tools" aria-label="Planen">
            <SettingsLine settings={plan.settings} onOpen={() => setSheet('settings')} />
          </section>
        )}
      </div>

      {editable && plan && missingIncludes(plan.slots, plan.settings.include).length > 0 && (
        <p className="hint include-miss" role="status">Ingen ret med {listText(missingIncludes(plan.slots, plan.settings.include), 'eller')} passer til ugens ønsker.</p>
      )}
      {showHiddenBanner && (
        <div className="notice hidden-banner" role="status">
          <span>{hiddenCountText(hidden.length)}.</span>
          <button className="btn small primary" disabled={busy} onClick={() => {
            closeHiddenBanner()
            state.swapHidden()
          }}><Shuffle />{hidden.length === 1 ? 'Skift den' : 'Skift dem'}</button>
          <button className="icon-btn quiet" aria-label="Luk" onClick={closeHiddenBanner}><Close /></button>
        </div>
      )}
      {plan && error && <p className="error">{error}</p>}

      {!plan && loading && <p className="hint quiet-load">Henter planen…</p>}
      {!plan && !loading && busy && <p className="hint">Finder retter…</p>}
      {!plan && !loading && !busy && error && <p className="error">{error}</p>}
      {!plan && !loading && !busy && !error && (
        <div className="empty-week">
          <p>{past ? `Der blev ikke lavet en plan for uge ${weekNumber(week)}.` : `Der er ingen plan for uge ${weekNumber(week)} endnu.`}</p>
          {!past && <button className="btn primary compact" onClick={() => api.lastSettings().then((s) => setSheet({ create: s })).catch(() => setSheet({ create: defaultSettings }))}><Sliders />Opret madplan</button>}
        </div>
      )}
      {plan && (
        <ol ref={listRef} className={`days ${plan.slots.length <= 6 ? 'row-6' : 'row-7'}${editable ? '' : ' readonly'}${drag ? ' dragging-active' : ''}`} style={{ '--n': plan.slots.length } as CSSProperties}>
          {plan.slots.map((s, i) => {
            const cat = s.main ? categoryOf(s.main) : 'other'
            const diet = diets?.get(s.day)
            return (
              <li
                key={s.day}
                data-day={s.day}
                className={`day${flash === s.day ? ' flash' : ''}${s.main ? ' clickable' : ''} cat-${cat}${swapped.has(s.day) ? ' swapped' : ''}${drag?.from === i ? ' dragging' : ''}${drag && drag.to === i && drag.from !== i ? ' drop-target' : ''}`}
                style={drag?.from === i ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
              >
                <div className="day-top">
                  <span className="day-num">Dag {s.day}</span>
                  {diet && <span className="diet-day">{dietDayLabel[diet]}</span>}
                  {s.main && <CategoryBadge recipe={s.main} />}
                  {s.main && diet && dietDiffers(diet, cat) && <span className="diet-note">({dietDayLabel[diet].toLowerCase()})</span>}
                </div>
                <div className="day-body">
                  {s.main ? (
                    <>
                      <button className="dish" onClick={() => setSheet({ day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
                      {s.side ? (
                        <div className="side-row">
                          <button className="side" onClick={() => setSheet({ day: s.day, tab: 'side' })}>
                            <span className="side-plus" aria-hidden="true"><Plus /></span><span className="side-label">Tilbehør</span>{displayName(s.side.name)}
                          </button>
                          {editable && (
                            <button className="side-remove" title="Fjern tilbehør" aria-label={`Fjern tilbehør fra dag ${s.day}`} disabled={busy} onClick={() => state.removeSide(s.day)}>
                              <Close />
                            </button>
                          )}
                        </div>
                      ) : editable && (
                        <button className="add-side" disabled={busy} onClick={() => state.shufflePart(s.day, 'side')}>
                          <Plus />Tilbehør
                        </button>
                      )}
                      {hidden.filter((h) => h.day === s.day).map((h) => (
                        <p key={h.part} className="hidden-note">
                          <span>{h.part === 'side' ? `Tilbehøret: ${hiddenText(h.recipe)}` : hiddenText(h.recipe)}</span>
                          {!past && (
                            <button className="link-btn" disabled={busy} onClick={() => state.swapHidden({ day: s.day, part: h.part })}>
                              {h.part === 'side' ? 'Nyt tilbehør' : 'Ny ret'}
                            </button>
                          )}
                        </p>
                      ))}
                    </>
                  ) : (
                    <span className="empty-day">Ingen ret passer. Løsn kravene, eller byt igen.</span>
                  )}
                </div>
                <div className="day-foot">
                  <span className="meta">
                    {(() => {
                      const prep = ([['Retten', s.main], ['Tilbehøret', s.side]] as const).filter(([, r]) => r && prePrep[r.id])
                      const thawing = !past && [s.main, s.side].some((r) => r && !r.hidden && thaw.has(r.id))
                      if (prep.length === 0 && !thawing) return null
                      const text = [...(thawing ? [thawText] : []), ...prep.map(([what, r]) => `${what}: start ${startWhen(prePrep[r!.id])}`)].join('. ')
                      return <span className="pre-prep-mark" title={text} aria-label={text}><Hourglass /></span>
                    })()}
                    {s.main && minutes(s.main) && <span className="time"><Clock />{minutes(s.main)}</span>}
                    {s.main && host(s.main.source_url) && <span className="source">{host(s.main.source_url)}</span>}
                    {s.main?.rating != null && <StarsShown value={s.main.rating} />}
                  </span>
                  {editable && (
                    <span className="day-actions">
                      <button className="icon-btn" aria-pressed={s.locked} title={s.locked ? 'Behold ikke' : 'Behold retten'} aria-label={s.locked ? `Behold ikke dag ${s.day}` : `Behold dag ${s.day}`} onClick={() => state.toggleLock(s.day)}>
                        <Pin />
                      </button>
                      <button className="icon-btn" title="Find en anden selv" aria-label={`Find en ret til dag ${s.day}`} disabled={busy} onClick={() => setPicking(s.day)}>
                        <Search />
                      </button>
                      <button className="icon-btn" title="Byt til et nyt forslag" aria-label={`Byt dag ${s.day}`} disabled={s.locked || busy} onClick={() => state.shuffle(s.day)}>
                        <Shuffle />
                      </button>
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {plan && !past && <SeasonLine slots={plan.slots} />}

      {editable && plan && (
        <div className="actions week-actions">
          <button className="btn" onClick={state.shuffleRest} disabled={busy}>{busy ? <Loader /> : <Shuffle />}Nye forslag</button>
          <button className="btn primary" onClick={() => state.setStatus('locked')} disabled={busy || plan.slots.some((s) => !s.main)}>Planen er klar</button>
        </div>
      )}
      {plan && ready && !past && (
        <div className="actions week-actions">
          <button className="btn" onClick={() => state.setStatus('draft')} disabled={busy}>Ret i planen</button>
          <a className="btn primary" href={listHash(planList)}>Indkøbsliste</a>
        </div>
      )}
      {plan && past && plan.slots.some((s) => s.main) && (
        <div className="actions week-actions">
          <button className="btn" onClick={() => setSheet({ review: week })}>Bedøm retterne</button>
        </div>
      )}
      {plan?.id && (
        <div className="delete-row">
          <button className="link-btn with-icon danger" onClick={() => setSheet('delete')}><Trash />Slet planen for uge {weekNumber(week)}</button>
        </div>
      )}


      {sheet === 'settings' && plan && (
        <SettingsSheet
          settings={plan.settings}
          householdAvoid={household.avoid}
          title="Tilpas ugen"
          hint="Kun retter der ikke længere passer, bliver byttet."
          applyLabel="Gem"
          editing
          minDays={lockedCount(plan.slots)}
          onClose={() => setSheet(null)}
          onApply={(s) => {
            setSheet(null)
            state.changeSettings(s)
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'create' in sheet && (
        <SettingsSheet
          settings={sheet.create}
          householdAvoid={household.avoid}
          title={`Plan for uge ${weekNumber(week)}`}
          hint="Vælg hvor mange dage I skal bruge aftensmad, og hvad der skal tages hensyn til."
          applyLabel="Generér"
          onClose={() => setSheet(null)}
          onApply={(s) => {
            setSheet(null)
            state.create(s)
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'review' in sheet && (
        <ReviewSheet week={sheet.review} onClose={() => {
          setSheet(null)
          onRated()
          state.reload()
        }} />
      )}
      {sheet === 'delete' && plan && (
        <Sheet onClose={() => setSheet(null)} label="Slet planen" title={`Slet planen for uge ${weekNumber(week)}?`}>
          <p className="hint">Sletter ugens retter og indkøbsliste. Bedømmelser bevares.</p>
          <div className="actions sheet-actions">
            <button className="btn" onClick={() => setSheet(null)}>Annuller</button>
            <button className="btn danger-fill" onClick={() => {
              setSheet(null)
              state.remove()
            }}>Slet planen</button>
          </div>
        </Sheet>
      )}
      {sheet && typeof sheet === 'object' && 'tab' in sheet && plan && (() => {
        const slot = plan.slots.find((s) => s.day === sheet.day)
        const recipe = sheet.tab === 'side' && slot?.side ? slot.side : slot?.main
        if (!recipe) return null
        return (
        <RecipeSheet
          recipe={recipe}
          header={slot?.side && slot.main ? (
            <SheetTabs main={slot.main} side={slot.side} tab={recipe === slot.side ? 'side' : 'main'} onTab={(tab) => setSheet({ day: sheet.day, tab })} />
          ) : undefined}
          footer={slot?.side && recipe === slot.main ? (
            <button className="link-btn next-dish" onClick={() => setSheet({ day: sheet.day, tab: 'side' })}>
              Tilbehør: <strong>{displayName(slot.side.name)}</strong>
            </button>
          ) : undefined}
          household={household}
          thaw={!past && thaw.has(recipe.id)}
          ready={ready || past}
          editable={editable}
          kept={plan.slots.find((s) => s.day === sheet.day)?.locked ?? false}
          onClose={() => setSheet(null)}
          notice={hiddenText(recipe) && (
            <p className="hidden-note sheet-note">
              <span>{hiddenText(recipe)}</span>
              {!past && (ready || slot?.locked) && (
                <button className="btn small" disabled={busy} onClick={() => state.swapHidden({ day: sheet.day, part: recipe === slot?.side ? 'side' : 'main' })}>
                  <Shuffle />{recipe === slot?.side ? 'Nyt tilbehør' : 'Ny ret'}
                </button>
              )}
            </p>
          )}
          shuffleLabel={sheet.tab === 'side' && slot?.side ? 'Nyt tilbehør' : 'Ny ret'}
          onShuffle={() => state.shufflePart(sheet.day, sheet.tab === 'side' && slot?.side ? 'side' : 'main')}
          onShuffleDay={slot?.side ? () => {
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
      {picking !== null && (
        <div className="picker-layer">
          <div className="app wide">
            <Explore
              household={household}
              pick={{
                day: picking,
                onClose: () => setPicking(null),
                onPick: (r) => {
                  setPicking(null)
                  state.setMain(picking, r)
                },
              }}
            />
          </div>
        </div>
      )}
      {editable && plan?.id && household.llm_enabled && (
        <Chat
          planId={plan.id}
          slots={plan.slots}
          busy={busy}
          onChanged={state.afterChat}
          onUndo={(day, part, recipeId) => state.putBack(day, part, recipeId)}
          onShow={showDay}
        />
      )}
    </>
  )
}

function usePrePrep(ids: string[]): Record<string, number> {
  const [map, setMap] = useState<Record<string, number>>({})
  const key = [...ids].sort().join(',')
  useEffect(() => {
    let live = true
    api.prePrep(key ? key.split(',') : []).then((m) => live && setMap(m)).catch(() => {})
    return () => {
      live = false
    }
  }, [key])
  return map
}
