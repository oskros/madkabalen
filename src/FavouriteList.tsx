import { useEffect, useRef, useState } from 'react'
import './favouriteList.css'
import * as api from './api'
import { userMessage } from './errors'
import { favouritesVersion, heartSetHere, setFavourite } from './favourites'
import { Heart, Loader } from './icons'
import { RecipeCard } from './RecipeCard'
import { Toast, useTimedValue } from './Toast'
import type { Recipe } from './types'

const UNDO_MS = 5000

let cache: { household: string; version: number; recipes: Recipe[] } | null = null

async function fetchFavourites(): Promise<Recipe[]> {
  const ids = await api.favouriteAll()
  if (!ids.length) return []
  const [cards, prep] = await Promise.all([api.recipeCards(ids), api.prePrep(ids).catch(() => ({} as Record<string, number>))])
  return ids.flatMap((id) => {
    const r = cards.get(id)
    return r && !r.hidden ? [{ ...r, pre_prep_minutes: prep[id] ?? null }] : []
  })
}

const countText = (n: number) => `${n.toLocaleString('da-DK')} ${n === 1 ? 'opskrift' : 'opskrifter'}`

/** Every recipe the household hearted, at the top of Forslag. `openId`: the recipe open in a sheet over the list. The list holds still until it closes, then drops the dish if its heart was cleared. */
export function FavouriteList({ householdId, openId, onOpen, refreshed }: { householdId: string; openId: string | null; onOpen: (r: Recipe) => void; refreshed: number }) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(() => (cache?.household === householdId ? cache.recipes : null))
  const [error, setError] = useState<string | null>(null)
  const [removed, showRemoved, clearRemoved] = useTimedValue<{ recipe: Recipe; at: number }>(UNDO_MS)
  const shown = useRef(recipes)
  shown.current = recipes
  const lastOpen = useRef<string | null>(null)
  const seenRefresh = useRef(refreshed)
  const version = favouritesVersion()
  const sheetOpen = openId !== null

  const keep = (next: Recipe[]) => {
    cache = { household: householdId, version: favouritesVersion(), recipes: next }
    setRecipes(next)
  }

  useEffect(() => {
    if (sheetOpen) {
      lastOpen.current = openId
      return
    }
    const closed = lastOpen.current
    lastOpen.current = null
    const list = shown.current
    if (closed && list && heartSetHere(closed) === false) {
      const at = list.findIndex((r) => r.id === closed)
      if (at >= 0) {
        keep(list.filter((r) => r.id !== closed))
        showRemoved({ recipe: list[at], at })
      }
    }
    const fresh = seenRefresh.current !== refreshed
    seenRefresh.current = refreshed
    if (!fresh && cache?.household === householdId && cache.version === version) return
    let live = true
    fetchFavourites().then((next) => {
      if (!live) return
      keep(next)
      setError(null)
    }, (e) => live && !shown.current && setError(userMessage(e)))
    return () => {
      live = false
    }
  }, [householdId, sheetOpen, openId, version, refreshed])

  const undo = () => {
    if (!removed) return
    clearRemoved()
    const { recipe, at } = removed
    const list = shown.current ?? []
    const back = [...list.slice(0, at), recipe, ...list.slice(at)]
    setRecipes(back)
    setFavourite(recipe.id, true).then(() => keep(back), () => keep(list))
  }

  const toast = removed && <Toast text="Fjernet fra favoritter" onAction={undo} />
  return (
    <section className="fav-section" aria-labelledby="fav-title">
      <div className="fav-head">
        <h2 id="fav-title" className="shelf-title">Favoritter</h2>
        {recipes && recipes.length > 0 && <span className="shelf-note">{countText(recipes.length)}</span>}
      </div>
      {!recipes ? (error ? <p className="error">{error}</p> : <p className="hint"><Loader /> Henter…</p>)
        : recipes.length === 0 ? (
          <>
            <p className="fav-empty-title">Ingen favoritter endnu</p>
            <p className="hint fav-empty-hint">Tryk på <span className="fav-heart"><Heart />Favorit</span> på en opskrift.</p>
          </>
        ) : (
          <ul className="recipe-grid">
            {recipes.map((r) => (
              <li key={r.id}><RecipeCard recipe={r} showType onOpen={onOpen} /></li>
            ))}
          </ul>
        )}
      {toast}
    </section>
  )
}
