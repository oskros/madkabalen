import { useEffect, useRef, useState } from 'react'
import './explore.css'
import * as api from './api'
import type { BrowseQuery, Household } from './api'
import { categoryOf } from './category'
import { Clock, Loader, Search } from './icons'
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
  const [ingredientText, setIngredientText] = useState('')
  const [f, setF] = useState<Omit<BrowseQuery, 'query' | 'ingredient'>>({ mealType: pick ? 'main' : '', sort: 'suggested' })
  const [diet, setDiet] = useState<'' | 'vegetar' | 'vegansk'>('')
  const [sources, setSources] = useState<{ host: string; recipes: number }[]>([])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [results, setResults] = useState<Recipe[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Recipe | null>(null)
  const latest = useRef(0)
  const query = useDebounced(text.trim())
  const ingredientTyped = useDebounced(ingredientText.trim().toLowerCase())
  const ingredient = suggestions.includes(ingredientTyped) ? ingredientTyped : ''

  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])

  useEffect(() => {
    if (ingredientTyped.length < 2) return setSuggestions([])
    api.ingredientNames(ingredientTyped).then(setSuggestions).catch(() => setSuggestions([]))
  }, [ingredientTyped])

  const q: BrowseQuery = {
    ...f,
    query: query.length >= 2 ? query.slice(0, 60) : '',
    ingredient,
    vegetarian: diet === 'vegetar',
    vegan: diet === 'vegansk',
  }
  const key = JSON.stringify(q)

  useEffect(() => {
    const id = ++latest.current
    setError(null)
    setResults(null)
    api
      .browse(JSON.parse(key), 0, PAGE)
      .then((r) => {
        if (id !== latest.current) return
        setResults(r.recipes)
        setTotal(r.total)
      })
      .catch((e) => id === latest.current && setError(e.message))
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
  const filtered = Boolean(ingredientText || f.source || f.maxMinutes || diet || f.dish)
  const reset = () => {
    setIngredientText('')
    setDiet('')
    setF((x) => ({ ...x, source: '', maxMinutes: null, dish: undefined }))
  }

  return (
    <div className={pick ? 'picker' : undefined}>
      <div className="page-head">
        <h1 className="page-title">{pick ? `Find en ret til dag ${pick.day}` : 'Opskrifter'}</h1>
        {pick && <button className="link-btn" onClick={pick.onClose}>Luk</button>}
      </div>

      <div className="explore-top">
        <label className="search">
          <Search />
          <input type="search" placeholder="Søg i navn, ingredienser og tags" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoFocus={Boolean(pick)} />
        </label>
        <div className="filters">
          <div className="toggle" role="group" aria-label="Type">
            {mealTypes.map((m) => (
              <button key={m.value} aria-pressed={(f.mealType ?? '') === m.value} onClick={() => set({ mealType: m.value, dish: m.value && m.value !== 'main' ? undefined : f.dish })}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="pill-row">
        <label className={`pill${ingredient ? ' on' : ''}`}>
          <span>Ingrediens</span>
          <input list="ingredient-names" placeholder="alle" value={ingredientText} onChange={(e) => setIngredientText(e.target.value)} maxLength={60} />
          <datalist id="ingredient-names">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
        <Pill label="Kilde" value={f.source ?? ''} onChange={(v) => set({ source: v })}
          options={[{ value: '', label: 'Alle' }, ...sources.map((x) => ({ value: x.host, label: x.host }))]} />
        <Pill label="Tid" value={String(f.maxMinutes ?? '')} onChange={(v) => set({ maxMinutes: v ? Number(v) : null })}
          options={[{ value: '', label: 'Al tid' }, ...[15, 30, 45, 60].map((m) => ({ value: String(m), label: `Højst ${m} min` }))]} />
        <Pill label="Kost" value={diet} onChange={(v) => setDiet(v as typeof diet)}
          options={[{ value: '', label: 'Alt' }, { value: 'vegetar', label: 'Vegetar' }, { value: 'vegansk', label: 'Vegansk' }]} />
        <Pill label="Sortér" value={f.sort ?? 'suggested'} on={false} onChange={(v) => set({ sort: v as BrowseQuery['sort'] })} options={sorts} />
        {filtered && <button className="link-btn reset" onClick={reset}>Nulstil</button>}
      </div>
      {ingredientTyped.length >= 2 && !ingredient && suggestions.length > 0 && <p className="hint">Vælg en ingrediens fra listen.</p>}
      {ingredientTyped.length >= 2 && suggestions.length === 0 && <p className="hint">Ingen ingrediens hedder sådan.</p>}

      {showDishes && (
        <div className="dish-filter" role="group" aria-label="Slags ret">
          {dishes.map((d) => (
            <button key={d} className={`chip${f.dish === d ? ' on' : ''}`} aria-pressed={f.dish === d} onClick={() => set({ dish: f.dish === d ? undefined : d })}>
              {d[0].toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {!results && !error && <p className="hint"><Loader /> Søger…</p>}
      {results && <p className="hint result-count">{total === 0 ? 'Ingen opskrifter passer. Prøv et andet ord eller færre filtre.' : `${total.toLocaleString('da-DK')} ${total === 1 ? 'opskrift' : 'opskrifter'}`}</p>}

      {results && results.length > 0 && (
        <>
          <ul className="recipe-grid">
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
                    {r.rating === 5 && <span className="rcard-mark good">Lav igen</span>}
                    {r.rating === 1 && <span className="rcard-mark">Nej tak</span>}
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
