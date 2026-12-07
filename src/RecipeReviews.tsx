import { useEffect, useState } from 'react'
import * as api from './api'
import { averageText, boardRows, PAGE } from './reviewRules'
import { BoardItem, MyReview, useIsAdmin, useMyReview, useReviews } from './Reviews'
import { Star } from './Stars'
import type { Recipe } from './types'
import { today } from './dates'

export function RecipeReviews({ recipe, ready, browse }: { recipe: Recipe; ready?: boolean; browse?: boolean }) {
  const { rows, reload } = useReviews(recipe.id)
  const review = useMyReview(recipe.id, rows, reload)
  const admin = useIsAdmin()
  const [hidden, setHidden] = useState(false)
  const [hadIt, setHadIt] = useState(false)
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    let live = true
    setHidden(false)
    setHadIt(false)
    setShown(PAGE)
    api.isHiddenForHousehold(recipe.id).then((h) => live && setHidden(h)).catch(() => {})
    if (browse && recipe.rating == null) api.hadBefore(recipe.id, today()).then((had) => live && setHadIt(had)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id])

  if (!rows) return null
  const { mine } = review
  const board = boardRows(rows)
  const canCompose = Boolean(ready || (browse && hadIt))
  const avg = averageText(rows)
  const hide = (on: boolean) => {
    setHidden(on)
    api.setHiddenForHousehold(recipe.id, on).catch(() => setHidden(!on))
  }

  if (!canCompose && !mine && !hidden && board.length === 0 && review.mode !== 'edit') return null
  const now = new Date()
  return (
    <section className="recipe-reviews">
      <div className="reviews-head">
        <span className="field-label">Anmeldelser</span>
        {avg && <span className="reviews-avg"><Star on />{avg}</span>}
      </div>
      <MyReview review={review} label="Bedøm opskrift" canCompose={canCompose} />
      {mine?.rating != null && mine.rating <= 2 && !hidden && <button className="link-btn hide-dish" onClick={() => hide(true)}>Skjul retten</button>}
      {hidden && (
        <p className="hint rating-hidden">Skjult for familien. <button className="link-btn" onClick={() => hide(false)}>Vis igen</button></p>
      )}
      {board.length > 0 && (
        <ul className="reviews">
          {board.slice(0, shown).map((r, i) => <BoardItem key={`${r.created_at}-${i}`} row={r} now={now} recipeId={recipe.id} admin={admin} reload={reload} />)}
        </ul>
      )}
      {board.length > shown && <button className="link-btn more-reviews" onClick={() => setShown((n) => n + PAGE * 2)}>Vis flere</button>}
    </section>
  )
}
