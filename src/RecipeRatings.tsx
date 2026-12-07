import { useEffect, useState } from 'react'
import * as api from './api'
import { averageText, cleanComment, COMMENT_MAX, othersOf, shownOthers, type RatingRow } from './ratings'
import { Star, StarRating, StarsShown } from './Stars'
import type { Recipe } from './types'
import { isoWeek } from './week'
import { mondayOf } from './dates'

export function RecipeRatings({ recipe, ready, browse }: { recipe: Recipe; ready?: boolean; browse?: boolean }) {
  const [mine, setMine] = useState(recipe.rating)
  const [comment, setComment] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [rows, setRows] = useState<RatingRow[]>([])
  const [hidden, setHidden] = useState(false)
  const [hadIt, setHadIt] = useState(false)

  useEffect(() => {
    let live = true
    setMine(recipe.rating)
    setComment('')
    setSaved(null)
    setRows([])
    setHidden(false)
    setHadIt(false)
    api.ratingsFor(recipe.id).then((r) => {
      if (!live) return
      const me = r.find((x) => x.is_me)
      setRows(r)
      setMine(me?.rating ?? null)
      setComment(me?.comment ?? '')
      setSaved(me?.comment ?? null)
    }).catch(() => {})
    api.hiddenForUs(recipe.id).then((h) => live && setHidden(h)).catch(() => {})
    if (browse && recipe.rating == null) api.hadBefore(recipe.id, mondayOf(isoWeek())).then((had) => live && setHadIt(had)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id, recipe.rating])

  const canRate = ready || (browse && (mine != null || hadIt))
  const others = othersOf(rows)
  const shown = shownOthers(rows)

  const saveRating = (n: number | null) => {
    const before = mine
    setMine(n)
    if (n == null) {
      setComment('')
      setSaved(null)
    }
    api.rate(recipe.id, n).catch(() => setMine(before))
  }
  const saveComment = () => {
    const c = cleanComment(comment)
    setComment(c ?? '')
    if (c === saved || mine == null) return
    const before = saved
    setSaved(c)
    api.rate(recipe.id, mine, c).catch(() => setSaved(before))
  }
  const hide = (on: boolean) => {
    setHidden(on)
    api.setHidden(recipe.id, on).catch(() => setHidden(!on))
  }

  if (!canRate && !hidden && others.length === 0) return null
  return (
    <section className="ratings">
      {canRate && (
        <div className="recipe-rating">
          <span className="field-label">Hvad syntes du?</span>
          <StarRating value={mine} onChange={saveRating} label="Hvad syntes du?" />
          {mine != null && (
            <form className="rating-comment" onSubmit={(e) => { e.preventDefault(); saveComment() }}>
              <input
                className="text-input"
                value={comment}
                maxLength={COMMENT_MAX}
                placeholder="Kort kommentar"
                aria-label="Kort kommentar"
                enterKeyHint="done"
                onChange={(e) => setComment(e.target.value)}
                onBlur={saveComment}
              />
              {cleanComment(comment) !== saved && <button className="btn small">Gem</button>}
            </form>
          )}
          {mine != null && mine <= 2 && !hidden && <button className="link-btn" onClick={() => hide(true)}>Skjul retten</button>}
        </div>
      )}
      {hidden && (
        <p className="hint rating-hidden">Skjult hos jer og foreslås ikke. <button className="link-btn" onClick={() => hide(false)}>Vis igen</button></p>
      )}
      {others.length > 0 && (
        <div className="others">
          <div className="others-head">
            <span>Andres bedømmelser</span>
            <span className="others-avg"><Star on />{averageText(others)}</span>
          </div>
          {shown.length > 0 && (
            <ul className="others-list">
              {shown.map((r, i) => (
                <li key={i}>
                  <div className="others-who"><span>{r.name}</span><StarsShown value={r.rating} /></div>
                  {r.comment && <p>{r.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
