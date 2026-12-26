import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Household } from './api'
import { Left, Right } from './icons'
import { RecipeCard } from './RecipeCard'
import { SeasonPop } from './SeasonPop'
import { loadShelves, shelvesNow, type Shelf } from './shelfPicks'
import { useFavouritesVersion } from './favourites'
import type { Recipe } from './types'
import { reducedMotion } from './media'

function ShelfRow({ shelf, onOpen, onAll, onIngredient }: { shelf: Shelf; onOpen: (r: Recipe) => void; onAll?: () => void; onIngredient?: (name: string) => void }) {
  const id = useId()
  const row = useRef<HTMLUListElement>(null)
  const [edge, setEdge] = useState({ start: true, end: false })
  const measure = useCallback(() => {
    const el = row.current
    if (el) setEdge({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 })
  }, [])
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])
  const page = (dir: 1 | -1) => {
    const el = row.current
    if (!el) return
    const smooth = !reducedMotion()
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: smooth ? 'smooth' : 'auto' })
  }
  return (
    <section className="shelf" aria-labelledby={id}>
      <div className={`shelf-head${shelf.key === 'season' ? ' with-pill' : ''}`}>
        <h2 id={id} className="shelf-title">{shelf.title}</h2>
        {shelf.key === 'season' && <SeasonPop className="btn tiny season-pop" onIngredient={onIngredient} />}
        {shelf.note && <span className="shelf-note">{shelf.note}</span>}
        <span className="shelf-tools">
          {onAll && <button className="link-btn shelf-all" onClick={onAll}>Se alle</button>}
          <span className="shelf-nav" aria-hidden>
            <button className="icon-btn tiny" tabIndex={-1} onClick={() => page(-1)} disabled={edge.start}><Left /></button>
            <button className="icon-btn tiny" tabIndex={-1} onClick={() => page(1)} disabled={edge.end}><Right /></button>
          </span>
        </span>
      </div>
      <ul ref={row} className={`shelf-row${edge.start ? ' at-start' : ''}${edge.end ? ' at-end' : ''}`} onScroll={measure}>
        {shelf.recipes.map((r) => (
          <li key={r.id}><RecipeCard recipe={r} showType={false} onOpen={onOpen} /></li>
        ))}
        {onAll && <li className="shelf-end"><button className="shelf-end-card" tabIndex={-1} onClick={onAll}>Se alle<Right /></button></li>}
      </ul>
    </section>
  )
}

/** `later`: the shelves serve a pick for any evening, so the quick shelf does not promise tonight. `favourites`: Opskrifter has a Favoritter tab, so Forslag leaves that shelf out. */
export function Shelves({ household, onOpen, onAll, onIngredient, later = false, fits, library = false, empty, refreshed = 0, favourites = true }: {
  household: Household
  onOpen: (r: Recipe) => void
  onAll?: (key: Shelf['key']) => void
  onIngredient?: (name: string) => void
  later?: boolean
  fits?: (r: Recipe) => boolean
  library?: boolean
  empty?: ReactNode
  refreshed?: number
  favourites?: boolean
}) {
  const [loaded, setLoaded] = useState<Shelf[] | null>(() => shelvesNow(household))
  const hearts = useFavouritesVersion()
  useEffect(() => {
    let live = true
    loadShelves(household).then((v) => live && setLoaded(v), () => live && setLoaded((prev) => prev ?? []))
    return () => {
      live = false
    }
  }, [household, refreshed, hearts])
  const kept = loaded && !favourites ? loaded.filter((s) => s.key !== 'favourites') : loaded
  const shelves = kept && fits ? kept.map((s) => ({ ...s, recipes: s.recipes.filter(fits) })).filter((s) => s.recipes.length > 0) : kept

  if (!shelves) {
    return (
      <div className="shelves" aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className="shelf shelf-skel">
            <div className="shelf-head"><span className="skel-line" /></div>
            <div className="shelf-row">{[0, 1, 2, 3, 4].map((j) => <span key={j} className="skel-card" />)}</div>
          </div>
        ))}
      </div>
    )
  }
  if (shelves.length === 0) return empty ?? null
  return (
    <div className="shelves">
      {shelves.map((s) => <ShelfRow key={s.key} shelf={later && s.key === 'quick' ? { ...s, title: 'Hurtigt' } : s} onOpen={onOpen} onAll={onAll && (() => onAll(s.key))} onIngredient={onIngredient} />)}
      {library && <h2 className="shelf-title all-title">Alle opskrifter</h2>}
    </div>
  )
}
