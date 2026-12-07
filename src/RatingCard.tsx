import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { StarRating } from './Stars'
import { cleanComment, COMMENT_MAX } from './ratings'
import { displayName } from './recipeText'
import { addDays, dateLabel, today as todayIn } from './dates'
import { pendingRatings } from './ratingPrompt'
import type { Recipe, Slot } from './types'

function useMinute() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

function heading(date: string, today: string) {
  if (date === today) return 'Hvordan var aftensmaden?'
  if (date === addDays(today, -1)) return 'Hvordan var aftensmaden i går?'
  return `Hvordan var aftensmaden ${dateLabel(date)}?`
}

export function RatingCard({ household, plans, onDone }: { household: Household; plans: Plan[]; onDone: () => void }) {
  const now = useMinute()
  const today = todayIn(now)
  const [data, setData] = useState<{ dinners: Slot[]; skipped: Set<string> } | null>(null)
  const [resolved, setResolved] = useState<Set<string>>(() => new Set())
  const [started, setStarted] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.ratingDinners(today).then((d) => live && setData(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [today, plans])

  if (!data) return null
  const pending = pendingRatings(data.dinners, new Set([...data.skipped, ...resolved]), now, household.dinner_time)
  const slot = (started && !resolved.has(started) && data.dinners.find((d) => d.date === started)) || pending[0]
  if (!slot?.main) return null

  const date = slot.date
  const total = new Set([...pending.map((p) => p.date), ...resolved, date]).size
  const position = resolved.size + 1
  const resolve = () => {
    setResolved((r) => new Set(r).add(date))
    setStarted(null)
  }
  const dishes = [slot.main, slot.side].filter((r): r is Recipe => r !== null)
  return (
    <section className="rating-card" aria-label="Bedøm aftensmaden">
      <div className="rating-head">
        <h2>{heading(date, today)}</h2>
        {total > 1 && <span className="rating-count">{position} af {total}</span>}
      </div>
      <p className="hint">Din egen bedømmelse. Alle kan se den.</p>
      {dishes.map((r) => <DishRating key={`${date}-${r.id}`} recipe={r} side={r === slot.side} onRated={() => setStarted(date)} />)}
      <div className="actions rating-actions">
        {started === date ? (
          <button className="btn primary small" onClick={() => {
            resolve()
            onDone()
          }}>Færdig</button>
        ) : (
          <button className="btn small" onClick={() => {
            resolve()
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
