import { useEffect, useState } from 'react'
import * as api from './api'
import { CATEGORY_ICON } from './CategoryBadge'
import { categoryOf } from './category'
import { dateLabel } from './dates'
import { sizedImage } from './image'
import { boardRows } from './reviewRules'
import { displayName } from './recipeText'
import { BoardItem, MyReview, useIsAdmin, useMyReview, useReviews } from './Reviews'
import { Sheet } from './Sheet'
import type { Recipe, Dinner } from './types'
import './rateSheet.css'

function Thumb({ recipe }: { recipe: Recipe }) {
  const [src, setSrc] = useState(() => api.knownImage(recipe.id))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (src !== undefined) return
    let live = true
    api.prefetchImages([recipe.id]).then(() => live && setSrc(api.knownImage(recipe.id) ?? null)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id])
  const Icon = CATEGORY_ICON[categoryOf(recipe)]
  return (
    <span className={`rate-thumb cat-${categoryOf(recipe)}`} aria-hidden="true">
      {src?.startsWith('https://') && !failed
        ? <img src={sizedImage(src, 240)} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <Icon />}
    </span>
  )
}

const OTHERS_SHOWN = 2

function useDishReview(recipe: Recipe | null) {
  const { rows, reload } = useReviews(recipe?.id ?? null)
  const review = useMyReview(recipe?.id ?? '', rows, reload)
  return { rows, reload, review }
}

type DishReview = ReturnType<typeof useDishReview>

function RateDish({ recipe, side, rows, reload, review, onAll }: DishReview & {
  recipe: Recipe
  side: boolean
  onAll: () => void
}) {
  const admin = useIsAdmin()
  const name = displayName(recipe.name)
  const others = rows ? boardRows(rows) : []
  const now = new Date()
  return (
    <li className="rate-dish">
      <Thumb recipe={recipe} />
      <div className="rate-body">
        {side && <span className="rate-kind">Tilbehør</span>}
        <span className="rate-name">{name}</span>
        {rows && <MyReview review={review} label={`Bedøm ${name}`} sendButton={false} starSize="l" />}
        {review.mine && others.length > 0 && (
          <>
            <ul className="reviews rate-others">
              {others.slice(0, OTHERS_SHOWN).map((r, i) => <BoardItem key={`${r.created_at}-${i}`} row={r} now={now} recipeId={recipe.id} admin={admin} reload={reload} />)}
            </ul>
            {others.length > OTHERS_SHOWN && <button className="link-btn rate-all" onClick={onAll}>Se alle anmeldelser ({others.length})</button>}
          </>
        )}
      </div>
    </li>
  )
}

export function RateSheet({ dinner, onClose, onSkip, onRecipe }: {
  dinner: Dinner
  onClose: () => void
  onSkip?: () => void
  onRecipe: (side?: boolean) => void
}) {
  const main = useDishReview(dinner.main)
  const side = useDishReview(dinner.side)
  const dishes = [{ recipe: dinner.main, side: false, ...main }, { recipe: dinner.side, side: true, ...side }]
    .filter((d): d is DishReview & { recipe: Recipe; side: boolean } => d.recipe !== null)
  const reviews = dishes.filter((d) => d.rows).map((d) => d.review)
  const toSend = reviews.filter((r) => r.mode === 'compose' && r.ready)
  const busy = reviews.some((r) => r.busy)
  const allPosted = reviews.length === dishes.length && reviews.every((r) => r.mine)

  return (
    <Sheet onClose={onClose} title="Bedøm aftensmaden" className="rate-sheet" size="s">
      <p className="rate-date">{dateLabel(dinner.date)}</p>
      <ul className="rate-dishes">
        {dishes.map((d) => (
          <RateDish key={d.recipe.id} {...d} onAll={() => onRecipe(d.side)} />
        ))}
      </ul>
      <div className="actions sheet-actions rate-actions">
        {onSkip && !allPosted && <button className="btn" disabled={busy} onClick={onSkip}>Spring over</button>}
        {toSend.length > 0 || !allPosted
          ? <button className="btn primary" disabled={busy || toSend.length === 0} onClick={() => toSend.forEach((r) => r.send())}>Send</button>
          : <button className="btn primary" onClick={onClose}>Færdig</button>}
      </div>
      <button className="link-btn rate-recipe" onClick={() => onRecipe()}>Se opskrift</button>
    </Sheet>
  )
}
