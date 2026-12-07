import { useCallback, useEffect, useRef, useState } from 'react'
import './explore.css'
import * as api from './api'
import type { BrowseQuery, Household } from './api'
import { activeFilters, allergyNotice, hasDiet, initialFilters, keepByDiet, readByDiet, resetFilters, setMealType, toggleIngredient, toQuery, withoutFilter, type Diet, type Filters } from './exploreFilters'
import { Check, Close, Loader, Plus, Search, Sliders } from './icons'
import { IngredientSearch } from './IngredientSearch'
import { PageHeader } from './PageHeader'
import { RecipeCard } from './RecipeCard'
import { Sheet } from './Sheet'
import { Shelves } from './Shelves'
import type { Recipe } from './types'
import { capitalise } from './text'
import { BROWSE_MAX } from '../supabase/functions/chat/logic'
import { RecipeSheet, usePrefetchImages } from './RecipeSheet'
import { QUERY_MAX } from './limits'

const mealTypes = [
  { value: '', label: 'Alle' },
  { value: 'main', label: 'Aftensmad' },
  { value: 'side', label: 'Tilbehør' },
  { value: 'appetizer', label: 'Forret' },
  { value: 'dessert', label: 'Dessert' },
  { value: 'other', label: 'Andet' },
]
const dishes = ['pasta', 'suppe', 'salat', 'gryderet', 'ovnret', 'wok', 'karry', 'risotto', 'tærte', 'pizza', 'burger', 'bowl']
const PAGE = BROWSE_MAX
const MAX_INGREDIENTS = 6
const sorts = [
  { value: 'suggested', label: 'Forslag' },
  { value: 'name', label: 'Navn' },
  { value: 'time', label: 'Hurtigst' },
  { value: 'rating', label: 'Din bedømmelse' },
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

const countText = (n: number) => `${n.toLocaleString('da-DK')} ${n === 1 ? 'opskrift' : 'opskrifter'}`

export function Explore({ household, pick }: { household: Household; pick?: { label: string; onPick: (r: Recipe) => void; onClose: () => void } }) {
  const [text, setText] = useState('')
  const defaultType = pick ? 'main' : ''
  const [applied, setApplied] = useState<Filters>(() => initialFilters(defaultType))
  const [draft, setDraft] = useState<Filters | null>(null)
  const [draftCount, setDraftCount] = useState<{ key: string; total: number | null } | null>(null)
  const [sources, setSources] = useState<{ host: string; recipes: number }[]>([])
  const [results, setResults] = useState<Recipe[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Recipe | null>(null)
  const [byDiet, setByDiet] = useState(() => Boolean(pick) || readByDiet(sessionStorage))
  const diet = hasDiet(household)
  const toggleDiet = () => {
    if (!pick) keepByDiet(sessionStorage, !byDiet)
    setByDiet(!byDiet)
  }
  const latest = useRef(0)
  const query = useDebounced(text.trim())
  usePrefetchImages(results?.map((r) => r.id) ?? [])

  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])

  const q: BrowseQuery = toQuery(applied, query, diet && byDiet)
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

  const draftKey = draft && JSON.stringify(toQuery(draft, query, diet && byDiet))
  useEffect(() => {
    if (!draftKey || draftKey === key) return
    let live = true
    const t = setTimeout(() => {
      api
        .browse(JSON.parse(draftKey), 0, 1)
        .then((r) => live && setDraftCount({ key: draftKey, total: r.total }))
        .catch(() => live && setDraftCount({ key: draftKey, total: null }))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [draftKey, key])
  const draftReady = draftKey === key ? Boolean(results) && !searching : draftCount?.key === draftKey
  const draftTotal = draftKey === key ? total : draftCount?.total ?? null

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

  const active = activeFilters(applied, defaultType)
  const notice = allergyNotice(household, byDiet)
  const discard = useCallback(() => setDraft(null), [])
  const apply = () => {
    if (draft) setApplied(draft)
    setDraft(null)
  }

  const sheet = draft && (() => {
    const set = (patch: Partial<Filters>) => setDraft((d) => d && { ...d, ...patch })
    const showDishes = !draft.mealType || draft.mealType === 'main'
    return (
      <Sheet onClose={discard} title="Filtre" className="filter-sheet">
        <div className="field">
          <span className="field-label">Kategori</span>
          <div className="sheet-type">
            <div className="toggle" role="group" aria-label="Kategori">
              {mealTypes.map((m) => (
                <button key={m.value} aria-pressed={draft.mealType === m.value} onClick={() => setDraft((d) => d && setMealType(d, m.value))}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="field">
          <span className="field-label">Ingredienser</span>
          <IngredientSearch fitKeyboard label="Ingredienser" selected={draft.ingredients} max={MAX_INGREDIENTS} onToggle={(v) => setDraft((d) => d && toggleIngredient(d, v, MAX_INGREDIENTS))} />
          <p className="hint">Alle skal være med.</p>
        </div>
        {showDishes && (
          <div className="field">
            <span className="field-label">Slags ret</span>
            <div className="dish-filter" role="group" aria-label="Slags ret">
              {dishes.map((d) => (
                <button key={d} className={`chip${draft.dish === d ? ' on' : ''}`} aria-pressed={draft.dish === d} onClick={() => set({ dish: draft.dish === d ? undefined : d })}>
                  {capitalise(d)}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="field">
          <span className="field-label">Mere</span>
          <div className="pill-row">
            <Pill label="Kilde" value={draft.source} onChange={(v) => set({ source: v })}
              options={[{ value: '', label: 'Alle' }, ...sources.map((x) => ({ value: x.host, label: x.host }))]} />
            <Pill label="Tid" value={String(draft.maxMinutes ?? '')} onChange={(v) => set({ maxMinutes: v ? Number(v) : null })}
              options={[{ value: '', label: 'Alle' }, ...[15, 30, 45, 60].map((m) => ({ value: String(m), label: `Højst ${m} min` }))]} />
            <Pill label="Kost" value={draft.diet} onChange={(v) => set({ diet: v as Diet })}
              options={[{ value: '', label: 'Alle' }, { value: 'vegetar', label: 'Vegetar' }, { value: 'vegansk', label: 'Vegansk' }]} />
            <Pill label="Sortér" value={draft.sort} on={false} onChange={(v) => set({ sort: v as Filters['sort'] })} options={sorts} />
          </div>
        </div>
        <div className="filter-actions">
          <button className="btn" onClick={() => setDraft((d) => d && resetFilters(d, defaultType))}
            disabled={activeFilters(draft, defaultType).length === 0}>Nulstil</button>
          <button className="btn primary" onClick={apply}>
            {!draftReady ? <><Loader />Søger…</> : draftTotal === null ? 'Vis opskrifter' : `Vis ${countText(draftTotal)}`}
          </button>
        </div>
      </Sheet>
    )
  })()

  return (
    <div className={pick ? 'picker' : undefined}>
      <PageHeader
        title={pick ? `Ret til ${pick.label}` : 'Opskrifter'}
        trail={pick && <button className="link-btn" onClick={pick.onClose}>Luk</button>}
      />

      <div className="explore-top">
        <label className="search">
          <Search />
          <input type="search" placeholder="Søg opskrifter" value={text} onChange={(e) => setText(e.target.value)} maxLength={QUERY_MAX} autoFocus={Boolean(pick)} />
        </label>
        <button className="btn filter-btn" onClick={() => setDraft(applied)} aria-label={active.length ? `Filtre, ${active.length} valgt` : 'Filtre'}>
          <Sliders />Filtre
          {active.length > 0 && <span className="filter-badge" aria-hidden>{active.length}</span>}
        </button>
        {(active.length > 0 || diet) && (
          <ul className="active-filters" aria-label="Valgte filtre">
            {diet && (
              <li>
                <button className={`active-chip diet-chip${byDiet ? ' on' : ''}`} aria-pressed={byDiet} onClick={toggleDiet}>
                  {byDiet ? <Check /> : <Plus />}Skjul fravalgt kost
                </button>
              </li>
            )}
            {active.map((a) => (
              <li key={a.key}>
                <button className="active-chip" onClick={() => setApplied((f) => withoutFilter(f, a.key, defaultType))} aria-label={`Fjern ${a.label}`}>{a.label}<Close /></button>
              </li>
            ))}
            {active.length > 0 && <li><button className="link-btn" onClick={() => setApplied((f) => resetFilters(f, defaultType))}>Nulstil</button></li>}
          </ul>
        )}
      </div>

      {sheet}

      {!text.trim() && active.length === 0 && <Shelves household={household} onOpen={setOpen} />}

      {error && <p className="error">{error}</p>}
      {notice && <p className="hint diet-notice">{notice}</p>}
      {!results && !error && <p className="hint"><Loader /> Søger…</p>}
      {results && <p className="hint result-count">{searching && <Loader />}{total === 0 ? 'Ingen opskrifter passer.' : countText(total)}</p>}

      {results && results.length > 0 && (
        <>
          <ul className={`recipe-grid${searching ? ' stale' : ''}`} aria-busy={searching}>
            {results.map((r) => (
              <li key={r.id}><RecipeCard recipe={r} showType={!applied.mealType} onOpen={setOpen} /></li>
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

      {open && (
        <RecipeSheet
          recipe={open}
          household={household}
          browse
          onClose={() => setOpen(null)}
          onUse={pick ? () => pick.onPick(open) : undefined}
          useLabel={pick ? `Brug til ${pick.label}` : undefined}
        />
      )}
    </div>
  )
}
