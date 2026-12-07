import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { Household } from './api'
import { Left, Right } from './icons'
import { RecipeCard } from './RecipeCard'
import { loadShelves, type Shelf } from './shelves'
import type { Recipe } from './types'

function ShelfRow({ shelf, onOpen }: { shelf: Shelf; onOpen: (r: Recipe) => void }) {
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
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: smooth ? 'smooth' : 'auto' })
  }
  return (
    <section className="shelf" aria-labelledby={id}>
      <div className="shelf-head">
        <h2 id={id} className="shelf-title">{shelf.title}</h2>
        {shelf.note && <span className={`shelf-note${shelf.key === 'season' ? ' season' : ''}`}>{shelf.note}</span>}
        <span className="shelf-nav" aria-hidden>
          <button className="icon-btn" tabIndex={-1} onClick={() => page(-1)} disabled={edge.start}><Left /></button>
          <button className="icon-btn" tabIndex={-1} onClick={() => page(1)} disabled={edge.end}><Right /></button>
        </span>
      </div>
      <ul ref={row} className="shelf-row" onScroll={measure}>
        {shelf.recipes.map((r) => (
          <li key={r.id}><RecipeCard recipe={r} showType={false} onOpen={onOpen} /></li>
        ))}
      </ul>
    </section>
  )
}

export function Shelves({ household, onOpen }: { household: Household; onOpen: (r: Recipe) => void }) {
  const [shelves, setShelves] = useState<Shelf[] | null>(null)
  useEffect(() => {
    let live = true
    loadShelves(household).then((s) => live && setShelves(s)).catch(() => live && setShelves([]))
    return () => {
      live = false
    }
  }, [household])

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
  if (shelves.length === 0) return null
  return (
    <div className="shelves">
      {shelves.map((s) => <ShelfRow key={s.key} shelf={s} onOpen={onOpen} />)}
      <h2 className="shelf-title all-title">Alle opskrifter</h2>
    </div>
  )
}
