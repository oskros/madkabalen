import { useEffect, useRef, useState } from 'react'
import * as api from './api'
import { categoryIcon } from './CategoryBadge'
import { categoryOf } from './category'
import { dateLabel } from './dates'
import { sizedImage } from './image'
import { boardRows } from './ratings'
import { displayName } from './recipeText'
import { BoardItem, MyReview, useIsAdmin, useMyReview, useReviews, type MyReviewState } from './Reviews'
import { Sheet } from './Sheet'
import type { Recipe, Slot } from './types'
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
  const Icon = categoryIcon[categoryOf(recipe)]
  return (
    <span className={`rate-thumb cat-${categoryOf(recipe)}`} aria-hidden="true">
      {src?.startsWith('https://') && !failed
        ? <img src={sizedImage(src, 240)} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <Icon />}
    </span>
  )
}

const OTHERS_SHOWN = 2

function RateDish({ recipe, side, onState, onAll }: {
  recipe: Recipe
  side: boolean
  onState: (id: string, review: MyReviewState | null) => void
  onAll: () => void
}) {
  const { rows, reload } = useReviews(recipe.id)
  const review = useMyReview(recipe.id, rows, reload)
  const admin = useIsAdmin()
  useEffect(() => onState(recipe.id, rows ? review : null))
  const name = displayName(recipe.name)
  const others = rows ? boardRows(rows) : []
  const now = new Date()
  return (
    <li className="rate-dish">
      <Thumb recipe={recipe} />
      <div className="rate-body">
        {side && <span className="rate-kind">Tilbehør</span>}
        <span className="rate-name">{name}</span>
        {rows && <MyReview review={review} label={`Bedøm ${name}`} sendButton={false} />}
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

export function RateSheet({ slot, onClose, onSkip, onRecipe }: {
  slot: Slot
  onClose: () => void
  onSkip?: () => void
  onRecipe: (side?: boolean) => void
}) {
  const dishes = [slot.main, slot.side].filter((r): r is Recipe => r !== null)
  const states = useRef<Record<string, MyReviewState | null>>({})
  const [, render] = useState(0)
  const onState = (id: string, review: MyReviewState | null) => {
    const before = states.current[id]
    states.current[id] = review
    const sig = (r: MyReviewState | null | undefined) => r ? `${r.mode}:${r.ready}:${r.busy}:${r.failed}:${Boolean(r.mine)}` : ''
    if (sig(before) !== sig(review)) render((n) => n + 1)
  }
  const reviews = dishes.map((r) => states.current[r.id]).filter((r): r is MyReviewState => Boolean(r))
  const toSend = reviews.filter((r) => r.mode === 'compose' && r.ready)
  const busy = reviews.some((r) => r.busy)
  const allPosted = reviews.length === dishes.length && reviews.every((r) => r.mine)

  return (
    <Sheet onClose={onClose} title="Bedøm aftensmaden" className="rate-sheet">
      <p className="rate-date">{dateLabel(slot.date)}</p>
      <ul className="rate-dishes">
        {dishes.map((r) => (
          <RateDish key={r.id} recipe={r} side={r === slot.side} onState={onState} onAll={() => onRecipe(r === slot.side)} />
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
