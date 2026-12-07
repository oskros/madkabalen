import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { StarRating } from './Stars'
import { cleanComment, COMMENT_MAX } from './ratings'
import { displayName } from './recipeText'
import { today as todayIn } from './dates'
import { dinnerOn } from './plans'
import { needsRating, promptDate } from './ratingPrompt'
import type { Recipe } from './types'

function useMinute() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function RatingCard({ household, plans, onDone }: { household: Household; plans: Plan[]; onDone: () => void }) {
  const now = useMinute()
  const date = promptDate(now, household.dinner_time)
  const slot = date ? dinnerOn(plans, date)?.slot : undefined
  const [skipped, setSkipped] = useState<string | null | undefined>(undefined)
  const [started, setStarted] = useState<string | null>(null)
  const [closed, setClosed] = useState<string | null>(null)

  useEffect(() => {
    setSkipped(undefined)
    if (!date) return
    let live = true
    api.ratingSkips([date]).then((s) => live && setSkipped(s.has(date) ? date : null)).catch(() => live && setSkipped(null))
    return () => {
      live = false
    }
  }, [date])

  if (!date || !slot?.main || skipped === undefined || skipped === date || closed === date) return null
  if (started !== date && !needsRating(slot)) return null

  const dishes = [slot.main, slot.side].filter((r): r is Recipe => r !== null)
  const tonight = date === todayIn(now)
  return (
    <section className="rating-card" aria-label="Bedøm aftensmaden">
      <h2>{tonight ? 'Hvordan var aftensmaden?' : 'Hvordan var aftensmaden i går?'}</h2>
      <p className="hint">Din egen bedømmelse. Alle kan se den.</p>
      {dishes.map((r) => <DishRating key={r.id} recipe={r} side={r === slot.side} onRated={() => setStarted(date)} />)}
      <div className="actions rating-actions">
        {started === date ? (
          <button className="btn primary small" onClick={() => {
            setClosed(date)
            onDone()
          }}>Færdig</button>
        ) : (
          <button className="btn small" onClick={() => {
            setSkipped(date)
            api.skipRating(date).catch(() => {})
          }}>Spring over</button>
        )}
      </div>
    </section>
  )
}

function DishRating({ recipe, side, onRated }: { recipe: Recipe; side: boolean; onRated: () => void }) {
  const [mine, setMine] = useState<number | null>(recipe.rating)
  const [comment, setComment] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const rate = (n: number | null) => {
    setMine(n)
    onRated()
    api.rate(recipe.id, n, n == null ? null : undefined).catch(() => setMine(recipe.rating))
  }
  const saveComment = () => {
    const c = cleanComment(comment)
    setComment(c ?? '')
    if (c === saved || mine == null) return
    setSaved(c)
    api.rate(recipe.id, mine, c).catch(() => setSaved(saved))
  }
  return (
    <div className="rating-dish">
      <div className="rating-dish-name">{side && <span className="side-label">Tilbehør</span>}{displayName(recipe.name)}</div>
      <StarRating value={mine} onChange={rate} label={`Bedøm ${displayName(recipe.name)}`} />
      {mine != null && (
        <form className="rating-comment" onSubmit={(e) => { e.preventDefault(); saveComment() }}>
          <input
            className="text-input"
            value={comment}
            maxLength={COMMENT_MAX}
            placeholder="Kort kommentar"
            aria-label={`Kort kommentar om ${displayName(recipe.name)}`}
            enterKeyHint="done"
            onChange={(e) => setComment(e.target.value)}
            onBlur={saveComment}
          />
        </form>
      )}
    </div>
  )
}
