import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { Left, Loader, Lock, Right, Shuffle, Sliders, Spark, Unlock } from './icons'
import { isVariantRecipe, pickServingVariants, recipeServings } from './grocery'
import { seasonInPlan } from './planner'
import { Sheet } from './Sheet'
import type { Recipe, Settings } from './types'
import type { usePlan } from './usePlan'
import { isoWeek, shiftWeek, weekNumber, weekRange } from './week'

type PlanState = ReturnType<typeof usePlan>

const avoidOptions = [
  { value: 'fisk', label: 'Fisk' },
  { value: 'kød', label: 'Kød' },
  { value: 'grisekød', label: 'Gris' },
  { value: 'pasta', label: 'Pasta' },
  { value: 'svampe', label: 'Svampe' },
  { value: 'koriander', label: 'Koriander' },
]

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
  return r.active_minutes ? `${r.active_minutes} min` : 'Tid ukendt'
}

export function Week({ state, week, setWeek, household }: { state: PlanState; week: string; setWeek: (w: string) => void; household: Household }) {
  const { plan, busy, error, swapped } = state
  const [sheet, setSheet] = useState<null | 'settings' | 'wish' | 'weeks' | { recipe: Recipe; day: number }>(null)
  const locked = plan?.status === 'locked'

  return (
    <>
      <header className="week-head">
        <button className="week-title-btn" onClick={() => setSheet('weeks')} aria-label="Vælg en gemt uge">
          <h1 className="week-title">Uge {weekNumber(week)}</h1>
          <p className="week-sub">{weekRange(week)}{locked ? ', låst' : ''}</p>
        </button>
        <div className="week-nav">
          <button className="icon-btn quiet" aria-label="Forrige uge" onClick={() => setWeek(shiftWeek(week, -1))}><Left /></button>
          <button className="icon-btn quiet" aria-label="Næste uge" onClick={() => setWeek(shiftWeek(week, 1))}><Right /></button>
        </div>
      </header>

      {plan && !locked && <Chips settings={plan.settings} onOpen={() => setSheet('settings')} />}
      {plan && !locked && household.llm_enabled && (
        <button className="wish-field" onClick={() => setSheet('wish')} disabled={busy}>
          <Spark />
          <span>Spørg Claude, fx noget asiatisk til dag 3</span>
        </button>
      )}
      <Review week={shiftWeek(week, -1)} household={household} />

      {!plan && busy && <p className="hint">Finder retter…</p>}
      {!plan && !busy && error && <p className="error">{error}</p>}
      {!plan && !busy && !error && (
        <div className="empty-week">
          <p>Ingen plan for uge {weekNumber(week)}.</p>
          <button className="link-btn" onClick={() => setSheet('weeks')}>Se gemte uger</button>
        </div>
      )}
      {plan && (
        <ol className="days">
          {plan.slots.map((s) => (
            <li key={s.day} className={`day${s.locked ? ' locked' : ''}${swapped.has(s.day) ? ' swapped' : ''}`}>
              <span className="day-num" aria-label={`Dag ${s.day}`}>{s.day}</span>
              <div className="day-body">
                {s.main ? (
                  <>
                    <button className="dish" onClick={() => setSheet({ recipe: s.main!, day: s.day })}>{displayName(s.main.name)}</button>
                    {s.side && <button className="side" onClick={() => setSheet({ recipe: s.side!, day: s.day })}>{displayName(s.side.name)}</button>}
                    <div className="meta">
                      <span>{minutes(s.main)}</span>
                      {s.main.is_vegetarian && <span>Vegetar</span>}
                      {s.main.rating === 5 && <span>Favorit</span>}
                    </div>
                  </>
                ) : (
                  <span className="empty-day">Ingen ret passer. Løsn kravene, eller byt igen.</span>
                )}
              </div>
              {!locked && (
                <div className="day-actions">
                  <button className="icon-btn" aria-pressed={s.locked} aria-label={s.locked ? `Lås dag ${s.day} op` : `Lås dag ${s.day}`} onClick={() => state.toggleLock(s.day)}>
                    {s.locked ? <Lock /> : <Unlock />}
                  </button>
                  <button className="icon-btn" aria-label={`Byt dag ${s.day}`} disabled={s.locked || busy} onClick={() => state.shuffle(s.day)}>
                    <Shuffle />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {plan && seasonInPlan(plan.slots).length > 0 && (
        <p className="basket">I sæson: <strong>{seasonInPlan(plan.slots).join(', ')}</strong></p>
      )}
      {plan && error && <p className="error">{error}</p>}

      <div className="bar">
        <div className="bar-inner">
          {plan && !locked && (
            <div className="actions">
              <button className="btn" onClick={state.shuffleRest} disabled={busy}>{busy ? <Loader /> : <Shuffle />}Bland resten</button>
              <button className="btn primary" onClick={() => state.setStatus('locked')} disabled={busy || plan.slots.some((s) => !s.main)}><Lock />Lås ugen</button>
            </div>
          )}
          {plan && locked && (
            <div className="actions">
              <button className="btn" onClick={() => state.setStatus('draft')} disabled={busy}><Unlock />Lås op</button>
              <a className="btn primary" href="#indkob">Indkøbsliste</a>
            </div>
          )}
          <Tabs current="uge" />
        </div>
      </div>

      {sheet === 'weeks' && (
        <WeeksSheet
          current={week}
          onPick={(w) => {
            setWeek(w)
            setSheet(null)
          }}
          onClose={() => setSheet(null)}
        />
      )}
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
      {sheet === 'wish' && plan && (
        <WishSheet left={state.wishesLeft}
          onClose={() => setSheet(null)}
          onWish={(text) => {
            setSheet(null)
            state.applyWish(text)
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && plan && (
        <RecipeSheet
          recipe={sheet.recipe}
          household={household}
          locked={locked}
          dayLocked={plan.slots.find((s) => s.day === sheet.day)?.locked ?? false}
          onClose={() => setSheet(null)}
          onShuffle={() => {
            setSheet(null)
            state.shuffle(sheet.day)
          }}
          onLock={() => state.toggleLock(sheet.day)}
        />
      )}
      {state.note && <Toast text={state.note} onDone={state.clearNote} />}
    </>
  )
}

function WeeksSheet({ current, onPick, onClose }: { current: string; onPick: (w: string) => void; onClose: () => void }) {
  const [weeks, setWeeks] = useState<{ week: string; status: 'draft' | 'locked' }[] | null>(null)
  useEffect(() => {
    api.savedWeeks().then(setWeeks).catch(() => setWeeks([]))
  }, [])
  const thisWeek = isoWeek()
  const list = weeks && !weeks.some((w) => w.week === thisWeek) ? [{ week: thisWeek, status: null }, ...weeks] : weeks
  return (
    <Sheet onClose={onClose} label="Gemte uger">
      <h2>Gemte uger</h2>
      {!list && <p className="hint">Henter…</p>}
      <ul className="week-list">
        {list?.map((w) => (
          <li key={w.week}>
            <button onClick={() => onPick(w.week)} aria-current={w.week === current ? 'true' : undefined}>
              <span>
                Uge {weekNumber(w.week)}
                <span className="hint" style={{ marginLeft: 8 }}>{weekRange(w.week)}{w.week.slice(0, 4) !== thisWeek.slice(0, 4) ? ` ${w.week.slice(0, 4)}` : ''}</span>
              </span>
              <span className={`status${w.status === 'locked' ? ' locked' : ''}`}>
                {w.week === thisWeek ? 'Denne uge' : w.status === 'locked' ? 'Låst' : 'Kladde'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

function Chips({ settings, onOpen }: { settings: Settings; onOpen: () => void }) {
  const avoid = settings.avoid.map((a) => avoidOptions.find((o) => o.value === a)?.label.toLowerCase() ?? a)
  const parts = [
    `${settings.days} dage`,
    settings.maxMinutes ? `højst ${settings.maxMinutes} min` : null,
    settings.vegDays ? `${settings.vegDays} vegetar` : null,
    avoid.length ? `uden ${avoid.join(', ')}` : null,
  ].filter(Boolean)
  return (
    <div className="settings-line">
      <span>{parts.join(', ')}</span>
      <button className="link-btn with-icon" onClick={onOpen}><Sliders />Tilpas</button>
    </div>
  )
}

export function Tabs({ current }: { current: 'uge' | 'opskrifter' | 'indkob' | 'familie' }) {
  const tabs = [
    { id: 'uge', label: 'Uge', icon: 'calendar' },
    { id: 'opskrifter', label: 'Opskrifter', icon: 'book' },
    { id: 'indkob', label: 'Indkøb', icon: 'basket' },
    { id: 'familie', label: 'Familie', icon: 'house' },
  ] as const
  return (
    <nav className="tabs">
      {tabs.map((t) => (
        <a key={t.id} className="tab" href={`#${t.id}`} aria-current={current === t.id ? 'page' : undefined} style={{ textDecoration: 'none' }}>
          <TabIcon name={t.icon} />
          {t.label}
        </a>
      ))}
    </nav>
  )
}

import { Basket, Book, Calendar, House } from './icons'
function TabIcon({ name }: { name: 'calendar' | 'book' | 'basket' | 'house' }) {
  return name === 'calendar' ? <Calendar /> : name === 'book' ? <Book /> : name === 'basket' ? <Basket /> : <House />
}

function SettingsSheet({ settings, onClose, onApply }: { settings: Settings; onClose: () => void; onApply: (s: Settings) => void }) {
  const [s, set] = useState(settings)
  const [custom, setCustom] = useState('')
  const toggleAvoid = (v: string) => set({ ...s, avoid: s.avoid.includes(v) ? s.avoid.filter((x) => x !== v) : [...s.avoid, v] })
  const extra = s.avoid.filter((a) => !avoidOptions.some((o) => o.value === a))
  return (
    <Sheet onClose={onClose} label="Tilpas ugen">
      <h2>Tilpas ugen</h2>
      <p className="hint">Låste dage bliver ikke rørt.</p>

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
        <button className="btn primary" onClick={() => onApply(s)}>Bland resten</button>
      </div>
    </Sheet>
  )
}

function WishSheet({ onClose, onWish, left }: { onClose: () => void; onWish: (text: string) => void; left: number | null }) {
  const [text, setText] = useState('')
  return (
    <Sheet onClose={onClose} label="Spørg Claude">
      <h2 className="ai-title"><Spark />Spørg Claude</h2>
      <p className="hint">
        Claude bytter retter på de ulåste dage ud fra det, du skriver.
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
        <button className="btn primary" type="submit" disabled={!text.trim()}><Spark />Spørg Claude</button>
      </form>
    </Sheet>
  )
}

export function RecipeSheet(props: {
  recipe: Recipe
  household: Household
  browse?: boolean
  locked?: boolean
  dayLocked?: boolean
  onClose: () => void
  onShuffle?: () => void
  onLock?: () => void
}) {
  const { recipe } = props
  const [detail, setDetail] = useState<RecipeDetail | null>(null)
  const [rating, setRating] = useState(recipe.rating)
  useEffect(() => {
    api.recipeDetail(recipe.id).then(setDetail).catch(() => {})
  }, [recipe.id])
  const link = safeUrl(recipe.source_url)
  const saveRating = (n: number) => {
    setRating(n)
    api.rate(props.household.id, recipe.id, n, new Date().toISOString().slice(0, 10)).catch(() => setRating(recipe.rating))
  }
  return (
    <Sheet onClose={props.onClose} label={recipe.name}>
      <h2>{displayName(recipe.name)}</h2>
      <div className="meta">
        <span>{minutes(recipe)} aktiv</span>
        {recipe.passive_minutes ? <span>+ {recipe.passive_minutes} min i ovn eller gryde</span> : null}
        {detail && <span>Til {detail.ingredients && isVariantRecipe(detail.ingredients.map((i) => ({ raw: i.item }))) ? Math.ceil(props.household.servings) : recipeServings(detail.servings)}</span>}
        {recipe.season_hits.length > 0 && <span className="season">{recipe.season_hits.join(', ')} i sæson</span>}
      </div>

      <div className="actions" style={{ marginTop: 16 }}>
        {!props.locked && !props.browse && (
          <>
            <button className="btn" onClick={props.onShuffle} disabled={props.dayLocked}><Shuffle />Byt</button>
            <button className="btn" onClick={props.onLock}>{props.dayLocked ? <><Unlock />Lås op</> : <><Lock />Lås</>}</button>
          </>
        )}
        {link && <a className="btn" href={link.href} target="_blank" rel="noreferrer">{link.hostname.replace(/^www\./, '')}</a>}
      </div>

      {(props.locked || props.browse) && (
        <div className="field">
          <span className="field-label">Hvordan var den?</span>
          <div className="rating">
            {[
              [5, 'Lav igen'],
              [4, 'God'],
              [3, 'Ok'],
              [1, 'Nej tak'],
            ].map(([n, label]) => (
              <button key={n} className={`chip${rating === n ? ' on' : ''}`} aria-pressed={rating === n} onClick={() => saveRating(n as number)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!detail && <p className="hint">Henter opskrift…</p>}
      {detail?.ingredients && detail.ingredients.length > 0 && (
        <>
          <h3>Ingredienser</h3>
          <ul className="ingredients">
            {pickServingVariants(detail.ingredients.map((i) => ({ raw: i.item })), props.household.servings).map((i, n) => <li key={n}>{i.raw}</li>)}
          </ul>
        </>
      )}
      {detail?.instructions && detail.instructions.length > 0 && (
        <>
          <h3>Sådan gør du</h3>
          <ol className="steps">
            {detail.instructions.map((step, n) => <li key={n}>{step}</li>)}
          </ol>
        </>
      )}
    </Sheet>
  )
}

function Review({ week, household }: { week: string; household: Household }) {
  const key = `reviewed-${household.id}-${week}`
  const [done, setDone] = useState(() => localStorage.getItem(key) === '1')
  const [plan, setPlan] = useState<api.Plan | null>(null)
  const [given, setGiven] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!done) api.loadPlan(week).then(setPlan).catch(() => {})
  }, [week, done])
  if (done || !plan || plan.status !== 'locked') return null
  const dishes = plan.slots.map((s) => s.main).filter((r): r is Recipe => Boolean(r) && !r!.rating)
  if (dishes.length === 0) return null
  const finish = () => {
    localStorage.setItem(key, '1')
    setDone(true)
  }
  const give = (r: Recipe, n: number) => {
    setGiven((g) => ({ ...g, [r.id]: n }))
    if (n > 0) api.rate(household.id, r.id, n, null).catch(() => {})
  }
  return (
    <section className="review card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <strong>Hvordan var uge {weekNumber(week)}?</strong>
        <button className="btn small" style={{ border: 0, background: 'none' }} onClick={finish}>{Object.keys(given).length ? 'Færdig' : 'Spring over'}</button>
      </div>
      {dishes.map((r) => (
        <div className="review-row" key={r.id}>
          <div className="review-name">{displayName(r.name)}</div>
          <div className="rating">
            {[
              [5, 'Lav igen'],
              [3, 'Ok'],
              [1, 'Nej tak'],
              [0, 'Lavede den ikke'],
            ].map(([n, label]) => (
              <button key={n} className={`chip${given[r.id] === n ? ' on' : ''}`} aria-pressed={given[r.id] === n} onClick={() => give(r, n as number)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4000)
    return () => clearTimeout(t)
  }, [text, onDone])
  return <div className="toast" role="status">{text}</div>
}
