import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { categoryLabel, categoryOf, type Category } from './category'
import { Explore } from './Explore'
import { Basket, Book, Calendar, Clock, Drumstick, External, Fish, House, Leaf, Left, Loader, Pig, Pin, Plate, Right, Search, Shuffle, Sliders, Spark, Sprout, Steak, Trash } from './icons'
import { ratingOptions, ReviewSheet } from './Notifications'
import { isVariantRecipe, pickServingVariants, recipeServings, splitAmount } from './grocery'
import { seasonInPlan } from './planner'
import { Sheet } from './Sheet'
import { defaultSettings, type Recipe, type Settings } from './types'
import type { usePlan } from './usePlan'
import { isoWeek, shiftWeek, weekNumber, weekRange } from './week'

type PlanState = ReturnType<typeof usePlan>
export type SavedWeek = { week: string; status: 'draft' | 'locked' }

const avoidOptions = [
  { value: 'fisk', label: 'Fisk' },
  { value: 'kød', label: 'Kød' },
  { value: 'grisekød', label: 'Gris' },
  { value: 'pasta', label: 'Pasta' },
  { value: 'svampe', label: 'Svampe' },
  { value: 'koriander', label: 'Koriander' },
]

const categoryIcon: Record<Category, ComponentType> = {
  pork: Pig, meat: Steak, poultry: Drumstick, fish: Fish, vegetarian: Sprout, vegan: Leaf, other: Plate,
}

export function CategoryBadge({ recipe }: { recipe: Recipe }) {
  const c = categoryOf(recipe)
  const Icon = categoryIcon[c]
  return <span className={`cat-badge cat-${c}`}><Icon />{categoryLabel[c]}</span>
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

function weekLabel(w: string) {
  const now = isoWeek()
  return w === now ? 'Denne uge' : w === shiftWeek(now, 1) ? 'Næste uge' : weekRange(w)
}

export function Week({ state, week, setWeek, household, saved, onRated }: {
  state: PlanState
  week: string
  setWeek: (w: string) => void
  household: Household
  saved: SavedWeek[]
  onRated: () => void
}) {
  const { plan, busy, error, swapped } = state
  const [sheet, setSheet] = useState<null | 'settings' | 'wish' | 'delete' | { create: Settings } | { review: string } | { day: number; tab: 'main' | 'side' }>(null)
  const [picking, setPicking] = useState<number | null>(null)
  const ready = plan?.status === 'locked'
  const past = week < isoWeek()
  const editable = Boolean(plan) && !ready && !past
  const nav = navWeeks(saved, week)
  const prev = [...nav].reverse().find((w) => w < week)
  const next = nav.find((w) => w > week)
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [week, nav.length])

  return (
    <>
      <header className="week-header">
        <div className="week-head">
          <div>
            <h1 className="week-title">Uge {weekNumber(week)}</h1>
            <p className="week-sub">{weekRange(week)}{ready && !past ? '. Planen er klar.' : ''}</p>
          </div>
        </div>
        <div className="week-nav-row">
          <button className="icon-btn quiet" aria-label="Forrige plan" disabled={!prev} onClick={() => prev && setWeek(prev)}><Left /></button>
          <div className="week-strip" ref={strip} role="group" aria-label="Uger med en plan">
            {nav.map((w) => (
              <button key={w} aria-current={w === week ? 'true' : undefined} onClick={() => setWeek(w)}>
                <strong>Uge {weekNumber(w)}</strong>
                <span>{weekLabel(w)}</span>
              </button>
            ))}
          </div>
          <button className="icon-btn quiet" aria-label="Næste plan" disabled={!next} onClick={() => next && setWeek(next)}><Right /></button>
        </div>
      </header>

      {editable && plan && (
        <section className="plan-tools" aria-label="Planen">
          <SettingsLine settings={plan.settings} onOpen={() => setSheet('settings')} />
          {household.llm_enabled && (
            <button className="claude-bar" onClick={() => setSheet('wish')} disabled={busy}>
              <Spark />
              <span className="claude-text">
                <strong>Ret planen med Claude</strong>
                <span>Skriv hvad der skal ændres, fx "noget asiatisk på dag 3" eller "mere fisk"</span>
              </span>
              <span className="claude-go">Skriv</span>
            </button>
          )}
        </section>
      )}

      {!plan && busy && <p className="hint">Finder retter…</p>}
      {!plan && !busy && error && <p className="error">{error}</p>}
      {!plan && !busy && !error && (
        <div className="empty-week">
          <p>{past ? `Der blev ikke lavet en plan for uge ${weekNumber(week)}.` : `Der er ingen plan for uge ${weekNumber(week)} endnu.`}</p>
          {!past && <button className="btn primary compact" onClick={() => api.lastSettings().then((s) => setSheet({ create: s })).catch(() => setSheet({ create: defaultSettings }))}><Sliders />Lav en plan</button>}
        </div>
      )}
      {plan && (
        <ol className={`days${editable ? '' : ' readonly'}`}>
          {plan.slots.map((s) => {
            const cat = s.main ? categoryOf(s.main) : 'other'
            return (
              <li key={s.day} className={`day cat-${cat}${s.locked && editable ? ' kept' : ''}${swapped.has(s.day) ? ' swapped' : ''}`}>
                <div className="day-top">
                  <span className="day-num">Dag {s.day}</span>
                  {s.main && <CategoryBadge recipe={s.main} />}
                  {s.locked && editable && <span className="kept-badge"><Pin />Beholdes</span>}
                </div>
                <div className="day-body">
                  {s.main ? (
                    <>
                      <button className="dish" onClick={() => setSheet({ day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
                      {s.side && (
                        <button className="side" onClick={() => setSheet({ day: s.day, tab: 'side' })}>
                          <span className="side-label">Tilbehør</span>{displayName(s.side.name)}
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="empty-day">Ingen ret passer. Løsn kravene, eller byt igen.</span>
                  )}
                </div>
                <div className="day-foot">
                  <span className="meta">
                    {s.main && minutes(s.main) && <span className="time"><Clock />{minutes(s.main)}</span>}
                    {s.main && host(s.main.source_url) && <span className="source">{host(s.main.source_url)}</span>}
                    {s.main?.rating === 5 && <span className="season">Lav igen</span>}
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

      {plan && !past && seasonInPlan(plan.slots).length > 0 && (
        <p className="basket">I sæson: <strong>{seasonInPlan(plan.slots).join(', ')}</strong></p>
      )}
      {plan && error && <p className="error">{error}</p>}

          {editable && plan && (
            <div className="actions week-actions">
              <button className="btn" onClick={state.shuffleRest} disabled={busy}>{busy ? <Loader /> : <Shuffle />}Nye forslag</button>
              <button className="btn primary" onClick={() => state.setStatus('locked')} disabled={busy || plan.slots.some((s) => !s.main)}>Planen er klar</button>
            </div>
          )}
          {plan && ready && !past && (
            <div className="actions week-actions">
              <button className="btn" onClick={() => state.setStatus('draft')} disabled={busy}>Ret i planen</button>
              <a className="btn primary" href="#indkob">Indkøbsliste</a>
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

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="uge" />
        </div>
      </div>

      {sheet === 'settings' && plan && (
        <SettingsSheet
          settings={plan.settings}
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
      {sheet === 'wish' && plan && (
        <WishSheet left={state.wishesLeft}
          onClose={() => setSheet(null)}
          onWish={(text) => {
            setSheet(null)
            state.applyWish(text)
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
          <p className="hint">Retterne og indkøbslisten for ugen bliver slettet. Jeres bedømmelser af retterne bliver.</p>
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
          header={slot?.side ? (
            <div className="toggle sheet-tabs" role="tablist">
              <button role="tab" aria-pressed={recipe === slot.main} aria-selected={recipe === slot.main} onClick={() => setSheet({ day: sheet.day, tab: 'main' })}>Ret</button>
              <button role="tab" aria-pressed={recipe === slot.side} aria-selected={recipe === slot.side} onClick={() => setSheet({ day: sheet.day, tab: 'side' })}>Tilbehør</button>
            </div>
          ) : undefined}
          household={household}
          ready={ready || past}
          editable={editable}
          kept={plan.slots.find((s) => s.day === sheet.day)?.locked ?? false}
          onClose={() => setSheet(null)}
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
      {state.note && <Toast text={state.note} onDone={state.clearNote} />}
    </>
  )
}

function SettingsLine({ settings, onOpen }: { settings: Settings; onOpen: () => void }) {
  const avoid = settings.avoid.map((a) => avoidOptions.find((o) => o.value === a)?.label.toLowerCase() ?? a)
  const facts = [
    ['Dage', String(settings.days)],
    ['Tid pr. aften', settings.maxMinutes ? `Højst ${settings.maxMinutes} min` : 'Ingen grænse'],
    ['Vegetardage', String(settings.vegDays)],
    ['Undgår', avoid.length ? avoid.join(', ') : 'Intet'],
  ]
  return (
    <div className="wishes">
      <div className="wishes-head">
        <h2>Ugens ønsker</h2>
        <button className="btn small" onClick={onOpen}><Sliders />Ændr ønsker</button>
      </div>
      <dl className="facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function Tabs({ current }: { current: 'uge' | 'opskrifter' | 'indkob' | 'familie' }) {
  const tabs = [
    { id: 'uge', label: 'Uge', Icon: Calendar },
    { id: 'opskrifter', label: 'Opskrifter', Icon: Book },
    { id: 'indkob', label: 'Indkøb', Icon: Basket },
    { id: 'familie', label: 'Familie', Icon: House },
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

function SettingsSheet({ settings, onClose, onApply, title = 'Ugens ønsker', hint = 'Retter du beholder, bliver ikke byttet.', applyLabel = 'Lav nye forslag' }: { settings: Settings; onClose: () => void; onApply: (s: Settings) => void; title?: string; hint?: string; applyLabel?: string }) {
  const [s, set] = useState(settings)
  const [custom, setCustom] = useState('')
  const toggleAvoid = (v: string) => set({ ...s, avoid: s.avoid.includes(v) ? s.avoid.filter((x) => x !== v) : [...s.avoid, v] })
  const extra = s.avoid.filter((a) => !avoidOptions.some((o) => o.value === a))
  return (
    <Sheet onClose={onClose} label={title}>
      <h2>{title}</h2>
      <p className="hint">{hint}</p>

      <div className="field">
        <span className="field-label">Dage</span>
        <div className="stepper">
          <button className="icon-btn" aria-label="Færre dage" onClick={() => set({ ...s, days: Math.max(1, s.days - 1), vegDays: Math.min(s.vegDays, Math.max(1, s.days - 1)) })}>−</button>
          <output>{s.days}</output>
          <button className="icon-btn" aria-label="Flere dage" onClick={() => set({ ...s, days: Math.min(7, s.days + 1) })}>+</button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Tid pr. aften</span>
        <div className="segmented">
          {[30, 45, 60, null].map((m) => (
            <button key={String(m)} className={`chip${s.maxMinutes === m ? ' on' : ''}`} aria-pressed={s.maxMinutes === m} onClick={() => set({ ...s, maxMinutes: m })}>
              {m ? `${m} min` : 'Ingen grænse'}
            </button>
          ))}
        </div>
        <p className="hint">Kun tiden du står ved komfuret. Ovntid tæller ikke.</p>
      </div>

      <div className="field">
        <span className="field-label">Vegetardage</span>
        <div className="stepper">
          <button className="icon-btn" aria-label="Færre vegetardage" onClick={() => set({ ...s, vegDays: Math.max(0, s.vegDays - 1) })}>−</button>
          <output>{s.vegDays}</output>
          <button className="icon-btn" aria-label="Flere vegetardage" onClick={() => set({ ...s, vegDays: Math.min(s.days, s.vegDays + 1) })}>+</button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Undgå</span>
        <div className="segmented">
          {[...avoidOptions, ...extra.map((e) => ({ value: e, label: e }))].map((o) => (
            <button key={o.value} className={`chip${s.avoid.includes(o.value) ? ' on' : ''}`} aria-pressed={s.avoid.includes(o.value)} onClick={() => toggleAvoid(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
        <form
          style={{ display: 'flex', gap: 8, marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault()
            const v = custom.trim().toLowerCase()
            if (v && !s.avoid.includes(v)) set({ ...s, avoid: [...s.avoid, v] })
            setCustom('')
          }}
        >
          <input className="text-input" placeholder="Andet, fx oliven" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button className="btn small" type="submit">Tilføj</button>
        </form>
      </div>

      <div className="actions" style={{ marginTop: 28 }}>
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" onClick={() => onApply(s)}>{applyLabel}</button>
      </div>
    </Sheet>
  )
}

function WishSheet({ onClose, onWish, left }: { onClose: () => void; onWish: (text: string) => void; left: number | null }) {
  const [text, setText] = useState('')
  return (
    <Sheet onClose={onClose} label="Ret planen med Claude">
      <h2 className="ai-title"><Spark />Ret planen med Claude</h2>
      <p className="hint">
        Skriv hvad der skal ændres. Claude bytter retter i planen, men ikke dem du beholder.
        {left !== null ? ` ${left} ${left === 1 ? 'forespørgsel' : 'forespørgsler'} tilbage i dag.` : ''}
      </p>
      <form
        className="stack"
        style={{ marginTop: 16 }}
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) onWish(text.trim())
        }}
      >
        <textarea autoFocus placeholder="Fx noget asiatisk til dag 3, eller suppe i et par dage" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
        <button className="btn primary" type="submit" disabled={!text.trim()}><Spark />Ret planen</button>
      </form>
    </Sheet>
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
}) {
  const { recipe } = props
  const [detail, setDetail] = useState<RecipeDetail | null>(null)
  const [rating, setRating] = useState(recipe.rating)
  useEffect(() => {
    setDetail(null)
    setRating(recipe.rating)
    let live = true
    api.recipeDetail(recipe.id).then((d) => live && setDetail(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id, recipe.rating])
  const link = safeUrl(recipe.source_url)
  const saveRating = (n: number) => {
    setRating(n)
    api.rate(props.household.id, recipe.id, n, null).catch(() => setRating(recipe.rating))
  }
  const lines = detail?.ingredients ? pickServingVariants(detail.ingredients.map((i) => ({ raw: i.item })), props.household.servings) : []
  const servings = detail ? (detail.ingredients && isVariantRecipe(detail.ingredients.map((i) => ({ raw: i.item }))) ? Math.ceil(props.household.servings) : recipeServings(detail.servings)) : null
  return (
    <Sheet onClose={props.onClose} label={recipe.name} className="recipe-sheet">
      {props.header}
      <div className="sheet-badges"><CategoryBadge recipe={recipe} /></div>
      <h2>{displayName(recipe.name)}</h2>
      <div className="recipe-meta">
        {minutes(recipe) && <span><Clock />{minutes(recipe)} aktiv{recipe.passive_minutes ? `, + ${recipe.passive_minutes} min i ovn eller gryde` : ''}</span>}
        {servings && <span>Til {servings} personer</span>}
        {link && <a href={link.href} target="_blank" rel="noreferrer"><External />{link.hostname.replace(/^www\./, '')}</a>}
        {recipe.season_hits?.length > 0 && <span className="season">{recipe.season_hits.join(', ')} i sæson</span>}
      </div>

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

      {(props.ready || props.browse) && (
        <div className="recipe-rating">
          <span className="field-label">Hvad syntes I?</span>
          <div className="rating">
            {ratingOptions.map(([n, label]) => (
              <button key={n} className={`chip${rating === n ? ' on' : ''}`} aria-pressed={rating === n} onClick={() => saveRating(n)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!detail && <p className="hint">Henter opskrift…</p>}
      {detail && (
        <div className="recipe-body">
          {lines.length > 0 && (
            <section className="ing">
              <h3>Ingredienser</h3>
              <table>
                <tbody>
                  {lines.map((l, n) => {
                    const heading = /:\s*$/.test(l.raw) && !/^\d/.test(l.raw)
                    if (heading) return <tr key={n} className="ing-group"><th colSpan={2}>{l.raw.replace(/:\s*$/, '')}</th></tr>
                    const { amount, item } = splitAmount(l.raw)
                    return <tr key={n}><td className="amt">{amount}</td><td className="item">{item}</td></tr>
                  })}
                </tbody>
              </table>
            </section>
          )}
          {detail.instructions && detail.instructions.length > 0 && (
            <section className="method">
              <h3>Sådan gør du</h3>
              <ol className="steps">
                {detail.instructions.map((step, n) => <li key={n}><span className="step-num">{n + 1}</span><p>{step}</p></li>)}
              </ol>
            </section>
          )}
        </div>
      )}
    </Sheet>
  )
}

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4000)
    return () => clearTimeout(t)
  }, [text, onDone])
  return <div className="toast" role="status">{text}</div>
}
