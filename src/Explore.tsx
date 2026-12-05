import { useEffect, useRef, useState } from 'react'
import * as api from './api'
import type { Household } from './api'
import { Loader, Search, Shuffle } from './icons'
import type { Recipe } from './types'
import { displayName, RecipeSheet, Tabs } from './Week'

const dishes = ['pasta', 'suppe', 'salat', 'gryderet', 'ovnret', 'wok', 'karry', 'risotto', 'tærte', 'pizza', 'burger', 'bowl']
const times = [30, 45, 60, null] as const

type Filters = { query: string; side: boolean; minutes: number | null; veg: 'alle' | 'vegetar' | 'vegansk'; dish: string | null }

export function Explore({ household }: { household: Household }) {
  const [f, setF] = useState<Filters>({ query: '', side: false, minutes: null, veg: 'alle', dish: null })
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Recipe[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const [open, setOpen] = useState<Recipe | null>(null)
  const latest = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setF((x) => ({ ...x, query: query.trim() })), 300)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    const id = ++latest.current
    setError(null)
    const q = f.query.length >= 2 ? f.query.slice(0, 40) : null
    api
      .candidates({
        mealType: f.side ? 'side' : 'main',
        maxMinutes: f.minutes,
        vegetarian: f.veg === 'vegetar',
        vegan: f.veg === 'vegansk',
        dish: f.dish && !f.side ? [f.dish] : undefined,
        keywords: q ? [q] : undefined,
        limit: 60,
      })
      .then((r) => id === latest.current && setResults(r))
      .catch((e) => id === latest.current && setError(e.message))
  }, [f, round])

  const set = (patch: Partial<Filters>) => setF((x) => ({ ...x, ...patch }))

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Opskrifter</h1>
      </div>

      <label className="search">
        <Search />
        <input type="search" placeholder="Søg, fx kylling eller lasagne" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={40} />
      </label>

      <div className="filters">
        <div className="toggle" role="group" aria-label="Type">
          <button aria-pressed={!f.side} onClick={() => set({ side: false })}>Aftensmad</button>
          <button aria-pressed={f.side} onClick={() => set({ side: true, dish: null })}>Tilbehør</button>
        </div>
        <div className="toggle" role="group" aria-label="Kost">
          {(['alle', 'vegetar', 'vegansk'] as const).map((v) => (
            <button key={v} aria-pressed={f.veg === v} onClick={() => set({ veg: v })}>{v === 'alle' ? 'Alt' : v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
        <div className="toggle" role="group" aria-label="Tid">
          {times.map((m) => (
            <button key={String(m)} aria-pressed={f.minutes === m} onClick={() => set({ minutes: m })}>{m ? `${m} min` : 'Al tid'}</button>
          ))}
        </div>
      </div>
      {!f.side && (
        <div className="dish-filter" role="group" aria-label="Slags ret">
          {dishes.map((d) => (
            <button key={d} className={`chip${f.dish === d ? ' on' : ''}`} aria-pressed={f.dish === d} onClick={() => set({ dish: f.dish === d ? null : d })}>
              {d[0].toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {!results && !error && <p className="hint"><Loader /> Henter…</p>}
      {results && results.length === 0 && <p className="empty-week">Ingen opskrifter passer. Prøv et andet ord eller færre filtre.</p>}

      {results && results.length > 0 && (
        <>
          <ul className="recipe-grid">
            {results.map((r) => (
              <li key={r.id}>
                <button className="recipe-card" onClick={() => setOpen(r)}>
                  <span className="recipe-name">{displayName(r.name)}</span>
                  <span className="meta">
                    <span>{r.active_minutes ? `${r.active_minutes} min` : 'Tid ukendt'}</span>
                    {r.is_vegan ? <span>Vegansk</span> : r.is_vegetarian ? <span>Vegetar</span> : null}
                    {r.rating === 5 && <span>Favorit</span>}
                    {r.season_hits.length > 0 && <span className="season">{r.season_hits[0]} i sæson</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="more">
            <span className="hint">
              {results.length === 60 ? 'Viser 60 tilfældige, der passer.' : `${results.length} passer.`}
            </span>
            {results.length === 60 && (
              <button className="link-btn with-icon" onClick={() => setRound((n) => n + 1)}><Shuffle />Vis andre</button>
            )}
          </div>
        </>
      )}

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="opskrifter" />
        </div>
      </div>

      {open && <RecipeSheet recipe={open} household={household} browse onClose={() => setOpen(null)} />}
    </>
  )
}
