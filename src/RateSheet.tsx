import { useEffect, useRef, useState } from 'react'
import * as api from './api'
import { categoryIcon } from './CategoryBadge'
import { categoryOf } from './category'
import { dateLabel } from './dates'
import { sizedImage } from './image'
import { draftKey, dropDrafts, keepDraft, rateWrite, readDraft, type Picked, type Stored } from './rateSheet'
import { COMMENT_MAX } from './ratings'
import { displayName } from './recipeText'
import { Sheet } from './Sheet'
import { StarRating } from './Stars'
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

export function RateSheet({ slot, draftScope, onClose, onSkip, onRecipe }: {
  slot: Slot
  draftScope: string
  onClose: () => void
  onSkip?: () => void
  onRecipe: () => void
}) {
  const dishes = [slot.main, slot.side].filter((r): r is Recipe => r !== null)
  const [stored, setStored] = useState<Record<string, Stored>>(() => Object.fromEntries(dishes.map((r) => [r.id, { rating: r.rating }])))
  const keyOf = (id: string) => draftKey(draftScope, slot.date, id)
  const [drafts] = useState(() => Object.fromEntries(dishes.flatMap((r) => {
    const d = readDraft(localStorage, keyOf(r.id))
    return d ? [[r.id, d]] : []
  })) as Record<string, Picked>)
  const [picked, setPicked] = useState<Record<string, Picked>>(() => Object.fromEntries(dishes.map((r) => [r.id, drafts[r.id] ?? { rating: r.rating, comment: '' }])))
  const touched = useRef(new Set<string>(Object.keys(drafts)))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    dishes.forEach((r) => {
      api.ratingsFor(r.id).then((rows) => {
        if (!live) return
        const me = rows.find((x) => x.is_me)
        const mine = { rating: me?.rating ?? null, comment: me?.comment ?? null }
        setStored((s) => ({ ...s, [r.id]: mine }))
        if (!touched.current.has(r.id)) setPicked((p) => ({ ...p, [r.id]: { rating: mine.rating, comment: mine.comment ?? '' } }))
      }).catch(() => {})
    })
    return () => {
      live = false
    }
  }, [slot.date])

  useEffect(() => {
    touched.current.forEach((id) => keepDraft(localStorage, keyOf(id), stored[id], picked[id]))
  }, [picked, stored])
  const dropAll = () => dropDrafts(localStorage, dishes.map((r) => keyOf(r.id)))

  const pick = (id: string, change: Partial<Picked>) => {
    touched.current.add(id)
    setPicked((p) => ({ ...p, [id]: { ...p[id], ...change } }))
  }
  const writes = dishes.flatMap((r) => {
    const w = rateWrite(stored[r.id], picked[r.id])
    return w ? [{ id: r.id, ...w }] : []
  })
  const unsaved = writes.some((w) => w.id in drafts)
  const save = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await Promise.all(writes.map((w) => api.rate(w.id, w.rating, w.comment)))
      dropAll()
      onClose()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <Sheet onClose={onClose} title="Bedøm aftensmaden" className="rate-sheet">
      <p className="rate-date">{dateLabel(slot.date)}</p>
      <ul className="rate-dishes">
        {dishes.map((r) => {
          const p = picked[r.id]
          const name = displayName(r.name)
          return (
            <li key={r.id} className="rate-dish">
              <Thumb recipe={r} />
              <div className="rate-body">
                {r === slot.side && <span className="rate-kind">Tilbehør</span>}
                <span className="rate-name">{name}</span>
                <StarRating value={p.rating} onChange={(rating) => pick(r.id, { rating })} label={`Bedøm ${name}`} />
                {p.rating != null && (
                  <input
                    className="text-input rate-comment"
                    value={p.comment}
                    maxLength={COMMENT_MAX}
                    placeholder="Kommentar"
                    aria-label={`Kommentar til ${name}`}
                    enterKeyHint="done"
                    onChange={(e) => pick(r.id, { comment: e.target.value })}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {failed && <p className="error rate-error">Kunne ikke gemme.</p>}
      {!failed && unsaved && <p className="hint rate-unsaved">Ikke gemt</p>}
      <div className="actions sheet-actions rate-actions">
        {onSkip && <button className="btn" disabled={busy} onClick={() => {
          dropAll()
          onSkip()
        }}>Spring over</button>}
        <button className="btn primary" disabled={busy || writes.length === 0} onClick={save}>Gem</button>
      </div>
      <button className="link-btn rate-recipe" onClick={onRecipe}>Se opskrift</button>
    </Sheet>
  )
}
