import { type CSSProperties, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { categoryLabel, categoryOf, dietDiffers, proteinsOf, type Category } from './category'
import { splitSteps } from './steps'
import { Explore } from './Explore'
import { Book, Calendar, Clock, Close, Drumstick, External, Fish, Gear, Hourglass, Leaf, Loader, Pig, Pin, Plate, Plus, Search, Shuffle, Sliders, Sprout, Steak, Trash } from './icons'
import { hiddenCountText, hiddenDismissKey, hiddenParts, hiddenText } from './hidden'
import { ReviewSheet } from './Notifications'
import { useReorder } from './reorder'
import { StarRating, StarsShown } from './Stars'
import { Chat } from './Chat'
import { GroceryList, type GroceryState } from './Grocery'
import { isVariantRecipe, pickServingVariants, recipeServings, splitAmount } from './grocery'
import { lockedCount, missingIncludes, weekDiets } from './planner'
import { SeasonLine } from './SeasonLine'
import type { Diet } from '../supabase/functions/chat/diet'
import { listText } from './avoid'
import { Sheet } from './Sheet'
import { sizedImage } from './image'
import { WeekNav, WeekTitle } from './WeekNav'
import { SettingsLine, SettingsSheet } from './WeekSettings'
import { defaultSettings, type Recipe, type Settings } from './types'
import type { Tab, WeekView } from './route'
import type { usePlan } from './usePlan'
import { isoWeek, shiftWeek, weekNumber, weekRange } from './week'

type PlanState = ReturnType<typeof usePlan>
export type SavedWeek = { week: string; status: 'draft' | 'locked' }

const categoryIcon: Record<Category, ComponentType> = {
  pork: Pig, meat: Steak, poultry: Drumstick, fish: Fish, vegetarian: Sprout, vegan: Leaf, other: Plate,
}

const dietDayLabel: Record<Diet, string> = { pesc: 'Fiskedag', veg: 'Vegetardag', vegan: 'Vegansk dag' }

export function CategoryBadge({ recipe, extrasOnly = false }: { recipe: Recipe; extrasOnly?: boolean }) {
  const [c, ...others] = proteinsOf(recipe)
  const Icon = categoryIcon[c]
  if (extrasOnly && others.length === 0) return null
  return (
    <span className="cat-badges">
      {!extrasOnly && <span className={`cat-badge cat-${c}`}><Icon />{categoryLabel[c]}</span>}
      {others.map((o) => {
        const Other = categoryIcon[o]
        const label = `Også ${categoryLabel[o].toLowerCase()}`
        return <span key={o} className={`cat-badge cat-extra cat-${o}`} title={label} aria-label={label} role="img"><Other /></span>
      })}
    </span>
  )
}

function SheetTabs({ main, side, tab, onTab }: { main: Recipe; side: Recipe; tab: 'main' | 'side'; onTab: (t: 'main' | 'side') => void }) {
  return (
    <div className="dish-tabs" role="tablist" aria-label="Retter">
      {([['main', 'Ret', main], ['side', 'Tilbehør', side]] as const).map(([key, label, r]) => {
        const Icon = categoryIcon[categoryOf(r)]
        return (
          <button key={key} role="tab" aria-selected={tab === key} className={`dish-tab cat-${categoryOf(r)}`} onClick={() => onTab(key)}>
            <span className="dish-tab-label"><Icon />{label}</span>
            <span className="dish-tab-name">{displayName(r.name)}</span>
          </button>
        )
      })}
    </div>
  )
}

export function displayName(name: string) {
  return name.replace(/\s*\(\d+(?:\s*-\s*\d+)?\s*pers\.?\)\s*$/i, '')
}

function safeUrl(url: string | null) {
  try {
    const u = new URL(url ?? '')
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null
  } catch {
    return null
  }
}

function minutes(r: Recipe) {
  return r.active_minutes ? `${r.active_minutes} min` : null
}

function timeText(r: Recipe) {
  if (!r.active_minutes) return null
  return r.passive_minutes ? `${r.active_minutes} min arbejdstid, ${r.active_minutes + r.passive_minutes} min i alt` : `${r.active_minutes} min arbejdstid`
}

function duration(m: number) {
  if (m < 60) return `${m} min`
  const h = Math.round(m / 30) / 2
  return `${String(h).replace('.', ',')} ${h === 1 ? 'time' : 'timer'}`
}

function startWhen(m: number) {
  const a = ahead(m)
  return a.charAt(0).toLowerCase() + a.slice(1)
}

function ahead(m: number) {
  if (m === 720) return 'Natten over'
  if (m >= 1440) {
    const d = Math.round(m / 1440)
    return d === 1 ? 'Dagen før' : `${d} dage før`
  }
  return `${duration(m)} før`
}

export function host(url: string | null) {
  return safeUrl(url)?.hostname.replace(/^www\./, '') ?? null
}

export const maxWeeksAhead = 12

export function navWeeks(saved: SavedWeek[], selected?: string, now = isoWeek()): string[] {
  const limit = shiftWeek(now, maxWeeksAhead)
  const weeks = new Set([...saved.map((w) => w.week), now, shiftWeek(now, 1)])
  const lastSaved = saved.map((w) => w.week).filter((w) => w >= now).sort().at(-1)
  if (lastSaved) {
    const following = shiftWeek(lastSaved, 1)
    if (following <= limit) weeks.add(following)
  }
  if (selected && selected >= now && selected <= limit) weeks.add(selected)
  return [...weeks].sort()
}

export function Week({ state, week, setWeek, household, saved, onRated, view, setView, grocery }: {
  state: PlanState
  week: string
  setWeek: (w: string) => void
  household: Household
  saved: SavedWeek[]
  onRated: () => void
  view: WeekView
  setView: (v: WeekView) => void
  grocery: GroceryState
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
  const { listRef, drag } = useReorder(editable && !busy, (from, to) => state.moveDay(from, to))
  const hiddenKey = hiddenDismissKey(week, hidden)
  const [hiddenSeen, setHiddenSeen] = useState<string | null>(null)
  const showHiddenBanner = editable && hidden.length > 0 && hiddenSeen !== hiddenKey && !localStorage.getItem(hiddenKey)
  const closeHiddenBanner = () => {
    localStorage.setItem(hiddenKey, '1')
    setHiddenSeen(hiddenKey)
  }
  const list = view === 'liste'
  const openList = () => {
    setView('liste')
    window.scrollTo(0, 0)
  }

  return (
    <>
      <header className="week-header">
        <WeekTitle week={week} setWeek={setWeek} saved={saved} note={ready && !past ? 'Planen er klar' : undefined} />
        <div className="week-head">
          <div>
            <h1 className="week-title">Uge {weekNumber(week)}</h1>
            <p className="week-sub">{weekRange(week)}{ready && !past ? ' Planen er klar.' : ''}</p>
          </div>
        </div>
        <WeekNav week={week} setWeek={setWeek} saved={saved} />
        <div className="toggle view-switch" role="group" aria-label="Vis">
          <button aria-pressed={!list} onClick={() => setView('plan')}>Madplan</button>
          <button aria-pressed={list} onClick={openList}>
            Indkøbsliste
            {grocery.toBuy.length > 0 && <span className="view-count">{grocery.done}/{grocery.toBuy.length}</span>}
          </button>
        </div>
      </header>

      <div className="week-bar">
        {!list && editable && plan && (
          <section className="plan-tools" aria-label="Planen">
            <SettingsLine settings={plan.settings} householdAvoid={household.avoid} onOpen={() => setSheet('settings')} />
          </section>
        )}
      </div>

      {list && <GroceryList grocery={grocery} plan={plan} week={week} past={past} onMakePlan={() => setView('plan')} />}

      {!list && (
        <>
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
              {!past && <button className="btn primary compact" onClick={() => api.lastSettings().then((s) => setSheet({ create: s })).catch(() => setSheet({ create: defaultSettings }))}><Sliders />Lav en plan</button>}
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
                                <span className="side-label">Tilbehør</span>{displayName(s.side.name)}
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
                          {!past && ([['main', s.main], ['side', s.side]] as const).map(([part, r]) => r && prePrep[r.id] ? (
                            <button key={part} className="prep-alert" onClick={() => setSheet({ day: s.day, tab: part })}>
                              <Hourglass />
                              <span>{part === 'side' ? 'Tilbehøret: start ' : 'Start '}<strong>{startWhen(prePrep[r.id])}</strong></span>
                            </button>
                          ) : null)}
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
              <button className="btn primary" onClick={openList}>Indkøbsliste</button>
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
        </>
      )}

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="uge" />
        </div>
      </div>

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
          applyLabel="Lav planen"
          onClose={() => setSheet(null)}
          onApply={(s) => {
            setSheet(null)
            state.create(s)
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'review' in sheet && (
        <ReviewSheet week={sheet.review} household={household} onClose={() => {
          setSheet(null)
          onRated()
          state.reload()
        }} />
      )}
      {sheet === 'delete' && plan && (
        <Sheet onClose={() => setSheet(null)} label="Slet planen">
          <h2>Slet planen for uge {weekNumber(week)}?</h2>
          <p className="hint">Sletter ugens retter og indkøbsliste. Bedømmelser bevares.</p>
          <div className="actions" style={{ marginTop: 20 }}>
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
      {!list && editable && plan?.id && household.llm_enabled && (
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

export function Tabs({ current }: { current: Tab }) {
  const tabs = [
    { id: 'uge', label: 'Uge', Icon: Calendar },
    { id: 'opskrifter', label: 'Opskrifter', Icon: Book },
    { id: 'indstillinger', label: 'Indstillinger', Icon: Gear },
  ] as const
  return (
    <nav className="tabs">
      {tabs.map(({ id, label, Icon }) => (
        <a key={id} className="tab" href={`#${id}`} aria-current={current === id ? 'page' : undefined} style={{ textDecoration: 'none' }}>
          <Icon />
          {label}
        </a>
      ))}
    </nav>
  )
}

function DishPhoto({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  if (state === 'failed' || !src.startsWith('https://')) return null
  return (
    <div className={`dish-photo${state === 'loaded' ? ' loaded' : ''}`}>
      <img src={sizedImage(src)} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onLoad={() => setState('loaded')} onError={() => setState('failed')} />
    </div>
  )
}

export function RecipeSheet(props: {
  recipe: Recipe
  household: Household
  browse?: boolean
  ready?: boolean
  editable?: boolean
  kept?: boolean
  onClose: () => void
  onShuffle?: () => void
  shuffleLabel?: string
  onShuffleDay?: () => void
  onKeep?: () => void
  onSearch?: () => void
  onUse?: () => void
  useLabel?: string
  header?: ReactNode
  footer?: ReactNode
  notice?: ReactNode
}) {
  const { recipe } = props
  const [detail, setDetail] = useState<RecipeDetail | null>(null)
  const [rating, setRating] = useState(recipe.rating)
  const [hadIt, setHadIt] = useState(false)
  useEffect(() => {
    setDetail(null)
    setRating(recipe.rating)
    setHadIt(false)
    let live = true
    document.querySelector('.recipe-sheet .sheet-scroll')?.scrollTo({ top: 0 })
    api.recipeDetail(recipe.id).then((d) => live && setDetail(d)).catch(() => {})
    if (props.browse && recipe.rating == null) api.hadInPlan(recipe.id, isoWeek()).then((had) => live && setHadIt(had)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id, recipe.rating])
  const link = safeUrl(recipe.source_url)
  const saveRating = (n: number | null) => {
    setRating(n)
    api.rate(props.household.id, recipe.id, n, null).catch(() => setRating(recipe.rating))
  }
  const lines = detail?.ingredients ? pickServingVariants(detail.ingredients.map((i) => ({ raw: i.item })), props.household.servings) : []
  const isHeading = (raw: string) => /:\s*$/.test(raw) && !/^\d/.test(raw)
  const hasAmounts = lines.some((l) => !isHeading(l.raw) && splitAmount(l.raw).amount)
  const servings = detail ? (detail.ingredients && isVariantRecipe(detail.ingredients.map((i) => ({ raw: i.item }))) ? Math.ceil(props.household.servings) : recipeServings(detail.servings)) : null
  return (
    <Sheet onClose={props.onClose} label={recipe.name} className="recipe-sheet">
      {props.header}
      <div className="sheet-head">
        {detail?.id === recipe.id && detail.image_url && <DishPhoto key={detail.image_url} src={detail.image_url} alt={displayName(recipe.name)} />}
        <div className="sheet-head-text">
          {props.header ? (
            proteinsOf(recipe).length > 1 && <div className="sheet-badges"><CategoryBadge recipe={recipe} extrasOnly /></div>
          ) : (
            <div className="sheet-badges"><CategoryBadge recipe={recipe} /></div>
          )}
          <h2>{displayName(recipe.name)}</h2>
          <div className="recipe-meta">
            {timeText(recipe) && <span><Clock />{timeText(recipe)}</span>}
            {detail?.id === recipe.id && detail.pre_prep_minutes ? <span className="prep-meta"><Hourglass />{ahead(detail.pre_prep_minutes)}</span> : null}
            {servings && <span>Til {servings} personer</span>}
            {link && <a href={link.href} target="_blank" rel="noreferrer"><External />{link.hostname.replace(/^www\./, '')}</a>}
            {recipe.season_hits?.length > 0 && <span className="season">{recipe.season_hits.join(', ')} i sæson</span>}
          </div>
          {props.notice}

          {(props.onUse || props.editable) && (
            <div className="recipe-actions">
              {props.onUse && <button className="btn small primary" onClick={props.onUse}>{props.useLabel}</button>}
              {props.editable && (
                <>
                  <button className="btn small" onClick={props.onKeep} aria-pressed={props.kept}><Pin />{props.kept ? 'Behold ikke' : 'Behold'}</button>
                  <button className="btn small" onClick={props.onShuffle} disabled={props.kept}><Shuffle />{props.shuffleLabel ?? 'Nyt forslag'}</button>
                  {props.onShuffleDay && <button className="btn small" onClick={props.onShuffleDay} disabled={props.kept}><Shuffle />Hele dagen</button>}
                  <button className="btn small" onClick={props.onSearch}><Search />Find selv</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {(props.ready || (props.browse && (recipe.rating != null || hadIt))) && (
        <div className="recipe-rating">
          <span className="field-label">Hvad syntes I?</span>
          <StarRating value={rating} onChange={saveRating} label="Hvad syntes I?" />
        </div>
      )}

      {!detail && <p className="hint">Henter opskrift…</p>}
      {detail && (
        <div className="recipe-body">
          {lines.length > 0 && (
            <section className="ing">
              <h3>Ingredienser</h3>
              <table className={hasAmounts ? undefined : 'no-amounts'}>
                <tbody>
                  {lines.map((l, n) => {
                    if (isHeading(l.raw)) return <tr key={n} className="ing-group"><th colSpan={hasAmounts ? 2 : 1}>{l.raw.replace(/:\s*$/, '')}</th></tr>
                    const { amount, item } = splitAmount(l.raw)
                    return hasAmounts
                      ? <tr key={n}><td className="amt">{amount}</td><td className="item">{item}</td></tr>
                      : <tr key={n}><td className="item">{l.raw.trim()}</td></tr>
                  })}
                </tbody>
              </table>
            </section>
          )}
          {((detail.instructions && detail.instructions.length > 0) || detail.pre_prep_note) && (
            <section className="method">
              <h3>Sådan gør du</h3>
              {detail.pre_prep_minutes && detail.pre_prep_note ? (
                <div className="pre-prep"><Hourglass /><div><strong>{ahead(detail.pre_prep_minutes)}</strong><p>{detail.pre_prep_note}</p></div></div>
              ) : null}
              <ol className="steps">
                {splitSteps(detail.instructions ?? []).map((step, n) => <li key={n}><span className="step-num">{n + 1}</span><p>{step}</p></li>)}
              </ol>
              {props.footer}
            </section>
          )}
        </div>
      )}
    </Sheet>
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
