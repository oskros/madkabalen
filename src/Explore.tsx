import { useEffect, useRef, useState } from 'react'
import './explore.css'
import * as api from './api'
import type { BrowseQuery, Household } from './api'
import { categoryOf } from './category'
import { Clock, Close, Loader, Search, Sliders } from './icons'
import { IngredientPicker, ingredientName } from './IngredientPicker'
import { Sheet } from './Sheet'
import { StarsShown } from './Stars'
import type { Recipe } from './types'
import { CategoryBadge, displayName, host, RecipeSheet, Tabs } from './Week'

const mealTypes = [
  { value: '', label: 'Alle' },
  { value: 'main', label: 'Aftensmad' },
  { value: 'side', label: 'Tilbehør' },
  { value: 'appetizer', label: 'Forret' },
  { value: 'dessert', label: 'Dessert' },
  { value: 'other', label: 'Andet' },
]
const dishes = ['pasta', 'suppe', 'salat', 'gryderet', 'ovnret', 'wok', 'karry', 'risotto', 'tærte', 'pizza', 'burger', 'bowl']
const mealLabel: Record<string, string> = { main: 'Aftensmad', side: 'Tilbehør', appetizer: 'Forret', dessert: 'Dessert', other: 'Andet' }
const dishLabel = (d: string) => d[0].toUpperCase() + d.slice(1)
const dietLabel = { vegetar: 'Vegetar', vegansk: 'Vegansk' } as const
const PAGE = 48
const sorts = [
  { value: 'suggested', label: 'Forslag' },
  { value: 'name', label: 'Navn' },
  { value: 'time', label: 'Hurtigst først' },
  { value: 'rating', label: 'Jeres bedømmelse' },
]

function Pill({ label, value, options, onChange, on = Boolean(value) }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; on?: boolean }) {
  return (
    <label className={`pill${on ? ' on' : ''}`}>
      <span>{label}</span>
      <b>{options.find((o) => o.value === value)?.label ?? value}</b>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function Explore({ household, pick }: { household: Household; pick?: { day: number; onPick: (r: Recipe) => void; onClose: () => void } }) {
  const [text, setText] = useState('')
  const [ingredients, setIngredients] = useState<string[]>([])
  const defaultType = pick ? 'main' : ''
  const [f, setF] = useState<Omit<BrowseQuery, 'query' | 'ingredients'>>({ mealType: defaultType, sort: 'suggested' })
  const [showFilters, setShowFilters] = useState(false)
  const [diet, setDiet] = useState<'' | 'vegetar' | 'vegansk'>('')
  const [sources, setSources] = useState<{ host: string; recipes: number }[]>([])
  const [results, setResults] = useState<Recipe[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Recipe | null>(null)
  const latest = useRef(0)
  const query = useDebounced(text.trim())

  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])

  const q: BrowseQuery = {
    ...f,
    query: query.length >= 2 ? query.slice(0, 60) : '',
    ingredients,
    vegetarian: diet === 'vegetar',
    vegan: diet === 'vegansk',
  }
  const key = JSON.stringify(q)

  useEffect(() => {
    const id = ++latest.current
    setError(null)
    setSearching(true)
    api
      .browse(JSON.parse(key), 0, PAGE)
      .then((r) => {
        if (id !== latest.current) return
        setResults(r.recipes)
        setTotal(r.total)
      })
      .catch((e) => id === latest.current && setError(e.message))
      .finally(() => id === latest.current && setSearching(false))
  }, [key])

  const more = () => {
    if (!results) return
    const id = latest.current
    setLoadingMore(true)
    api
      .browse(q, results.length, PAGE)
      .then((r) => id === latest.current && setResults((prev) => [...(prev ?? []), ...r.recipes]))
      .catch((e) => setError(e.message))
      .finally(() => setLoadingMore(false))
  }

  const set = (patch: Partial<BrowseQuery>) => setF((x) => ({ ...x, ...patch }))
  const showDishes = !f.mealType || f.mealType === 'main'
  const active: { key: string; label: string; remove: () => void }[] = [
    ...((f.mealType ?? '') !== defaultType ? [{ key: 'type', label: mealLabel[f.mealType ?? ''] ?? 'Alle typer', remove: () => set({ mealType: defaultType }) }] : []),
    ...ingredients.map((i) => ({ key: `i-${i}`, label: ingredientName(i), remove: () => setIngredients((xs) => xs.filter((x) => x !== i)) })),
    ...(diet ? [{ key: 'diet', label: dietLabel[diet], remove: () => setDiet('') }] : []),
    ...(f.dish ? [{ key: 'dish', label: dishLabel(f.dish), remove: () => set({ dish: undefined }) }] : []),
    ...(f.source ? [{ key: 'source', label: f.source, remove: () => set({ source: '' }) }] : []),
    ...(f.maxMinutes ? [{ key: 'time', label: `Højst ${f.maxMinutes} min`, remove: () => set({ maxMinutes: null }) }] : []),
  ]
  const reset = () => {
    setIngredients([])
    setDiet('')
    setF((x) => ({ ...x, mealType: defaultType, source: '', maxMinutes: null, dish: undefined }))
  }
  const countText = (n: number) => `${n.toLocaleString('da-DK')} ${n === 1 ? 'opskrift' : 'opskrifter'}`

  const typeSwitch = (
    <div className="toggle" role="group" aria-label="Type">
      {mealTypes.map((m) => (
        <button key={m.value} aria-pressed={(f.mealType ?? '') === m.value} onClick={() => set({ mealType: m.value, dish: m.value && m.value !== 'main' ? undefined : f.dish })}>
          {m.label}
        </button>
      ))}
    </div>
  )
  const ingredientPicker = <IngredientPicker label="Ingredienser" selected={ingredients} onChange={setIngredients} max={6} />
  const pills = (
    <>
      <Pill label="Kilde" value={f.source ?? ''} onChange={(v) => set({ source: v })}
        options={[{ value: '', label: 'Alle' }, ...sources.map((x) => ({ value: x.host, label: x.host }))]} />
      <Pill label="Tid" value={String(f.maxMinutes ?? '')} onChange={(v) => set({ maxMinutes: v ? Number(v) : null })}
        options={[{ value: '', label: 'Al tid' }, ...[15, 30, 45, 60].map((m) => ({ value: String(m), label: `Højst ${m} min` }))]} />
      <Pill label="Kost" value={diet} onChange={(v) => setDiet(v as typeof diet)}
        options={[{ value: '', label: 'Alt' }, { value: 'vegetar', label: 'Vegetar' }, { value: 'vegansk', label: 'Vegansk' }]} />
      <Pill label="Sortér" value={f.sort ?? 'suggested'} on={false} onChange={(v) => set({ sort: v as BrowseQuery['sort'] })} options={sorts} />
    </>
  )
  const dishChips = showDishes && (
    <div className="dish-filter" role="group" aria-label="Slags ret">
      {dishes.map((d) => (
        <button key={d} className={`chip${f.dish === d ? ' on' : ''}`} aria-pressed={f.dish === d} onClick={() => set({ dish: f.dish === d ? undefined : d })}>
          {dishLabel(d)}
        </button>
      ))}
    </div>
  )

  return (
    <div className={pick ? 'picker' : undefined}>
      <div className="page-head explore-head">
        <h1 className="page-title">{pick ? `Find en ret til dag ${pick.day}` : 'Opskrifter'}</h1>
        {pick && <button className="link-btn" onClick={pick.onClose}>Luk</button>}
      </div>

      <div className="explore-top">
        <div className="search-row">
          <label className="search">
            <Search />
            <input type="search" placeholder="Søg opskrifter" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoFocus={Boolean(pick)} />
          </label>
          <button className="btn filter-btn" onClick={() => setShowFilters(true)} aria-label={active.length ? `Filtre, ${active.length} valgt` : 'Filtre'}>
            <Sliders />Filtre
            {active.length > 0 && <span className="filter-badge" aria-hidden>{active.length}</span>}
          </button>
        </div>
        <div className="filters desk-only">{typeSwitch}</div>
      </div>

      {active.length > 0 && (
        <ul className="active-filters phone-only" aria-label="Valgte filtre">
          {active.map((a) => (
            <li key={a.key}>
              <button className="active-chip" onClick={a.remove} aria-label={`Fjern ${a.label}`}>{a.label}<Close /></button>
            </li>
          ))}
          <li><button className="link-btn" onClick={reset}>Nulstil</button></li>
        </ul>
      )}

      <div className="desk-only">
        <div className="ing-filter">
          <span className="ing-filter-label">Ingredienser</span>
          {ingredientPicker}
        </div>
        <div className="pill-row">
          {pills}
          {active.length > 0 && <button className="link-btn reset" onClick={reset}>Nulstil</button>}
        </div>
        {dishChips}
      </div>

      {showFilters && (
        <Sheet onClose={() => setShowFilters(false)} label="Filtre" className="filter-sheet">
          <h2>Filtre</h2>
          <div className="field">
            <span className="field-label">Type</span>
            <div className="sheet-type">{typeSwitch}</div>
          </div>
          <div className="field">
            <span className="field-label">Ingredienser</span>
            {ingredientPicker}
            <p className="hint">Opskrifterne skal have dem alle.</p>
          </div>
          <div className="field">
            <span className="field-label">Mere</span>
            <div className="pill-row sheet-pills">{pills}</div>
          </div>
          {dishChips && (
            <div className="field">
              <span className="field-label">Slags ret</span>
              {dishChips}
            </div>
          )}
          <div className="filter-actions">
            <button className="btn" onClick={reset} disabled={active.length === 0}>Nulstil</button>
            <button className="btn primary" onClick={() => setShowFilters(false)}>
              {results && !searching ? `Vis ${countText(total)}` : <><Loader />Søger…</>}
            </button>
          </div>
        </Sheet>
      )}

      {error && <p className="error">{error}</p>}
      {!results && !error && <p className="hint"><Loader /> Søger…</p>}
      {results && <p className="hint result-count">{searching && <Loader />}{total === 0 ? 'Ingen opskrifter passer. Prøv et andet ord eller færre filtre.' : countText(total)}</p>}

      {results && results.length > 0 && (
        <>
          <ul className={`recipe-grid${searching ? ' stale' : ''}`} aria-busy={searching}>
            {results.map((r) => (
              <li key={r.id}>
                <button className={`rcard cat-${categoryOf(r)}`} onClick={() => setOpen(r)}>
                  <span className="rcard-top">
                    <CategoryBadge recipe={r} />
                    {!f.mealType && r.meal_type && <span className="rcard-type">{mealLabel[r.meal_type] ?? r.meal_type}</span>}
                  </span>
                  <span className="rcard-name">{displayName(r.name)}</span>
                  <span className="rcard-foot">
                    <span className="time"><Clock />{r.active_minutes ? `${r.active_minutes} min` : 'Tid ukendt'}</span>
                    {host(r.source_url) && <span className="source">{host(r.source_url)}</span>}
                    {r.rating != null && <StarsShown value={r.rating} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {results.length < total && (
            <div className="more">
              <button className="btn compact" onClick={more} disabled={loadingMore}>
                {loadingMore && <Loader />}Vis flere ({(total - results.length).toLocaleString('da-DK')} tilbage)
              </button>
            </div>
          )}
        </>
      )}

      {!pick && (
        <div className="bar">
          <div className="bar-inner">
            <Tabs current="opskrifter" />
          </div>
        </div>
      )}

      {open && (
        <RecipeSheet
          recipe={open}
          household={household}
          browse
          onClose={() => setOpen(null)}
          onUse={pick ? () => pick.onPick(open) : undefined}
          useLabel={pick ? `Brug på dag ${pick.day}` : undefined}
        />
      )}
    </div>
  )
}
