import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import * as api from './api'
import { changed, draftKey, dropDraft, EMPTY_PICK, keepDraft, readDraft, type Picked } from './reviewDraft'
import { cleanComment, COMMENT_MAX, deleteNote, editNote, myReview, reviewDate, type ReviewRow } from './reviewRules'
import { StarRating, StarsShown } from './Stars'
import './reviews.css'
import { useLoaded } from './useLoaded'

export const DraftScope = createContext('')

export function useReviews(recipeId: string | null) {
  const [state, setState] = useState<{ id: string; rows: ReviewRow[] } | null>(null)
  const reload = useCallback(async () => {
    if (!recipeId) return
    const rows = await api.recipeReviews(recipeId)
    setState({ id: recipeId, rows })
  }, [recipeId])
  useEffect(() => {
    if (!recipeId) return
    let live = true
    api.recipeReviews(recipeId).then((rows) => live && setState({ id: recipeId, rows })).catch(() => {})
    return () => {
      live = false
    }
  }, [recipeId])
  return { rows: state?.id === recipeId ? state.rows : null, reload }
}

type Mode = 'compose' | 'view' | 'edit' | 'confirm'
const asPick = (r: ReviewRow): Picked => ({ rating: r.rating, comment: r.comment ?? '' })

export type MyReviewState = ReturnType<typeof useMyReview>

export function useMyReview(recipeId: string, rows: ReviewRow[] | null, reload: () => Promise<void>) {
  const key = draftKey(useContext(DraftScope), recipeId)
  const mine = rows ? myReview(rows) : undefined
  const [picked, setPicked] = useState<Picked>(EMPTY_PICK)
  const [chosenMode, setChosenMode] = useState<Mode>('compose')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const loaded = useRef<string | null>(null)

  useEffect(() => {
    if (!rows || loaded.current === recipeId) return
    loaded.current = recipeId
    const draft = readDraft(localStorage, key)
    setFailed(false)
    if (mine && draft && changed(asPick(mine), draft)) {
      setPicked(draft)
      setChosenMode('edit')
    } else {
      setPicked(draft && !mine ? draft : EMPTY_PICK)
      setChosenMode(mine ? 'view' : 'compose')
    }
  }, [rows, recipeId])

  const mode: Mode = !mine ? 'compose' : chosenMode === 'compose' ? 'view' : chosenMode
  const base = mode === 'edit' && mine ? asPick(mine) : null
  useEffect(() => {
    if (loaded.current === recipeId && (mode === 'compose' || mode === 'edit')) keepDraft(localStorage, key, base, picked)
  }, [picked, mode])

  const run = async (write: () => Promise<void>, next: Mode) => {
    setBusy(true)
    setFailed(false)
    try {
      await write()
      dropDraft(localStorage, key)
      await reload().catch(() => {})
      if (next === 'compose') setPicked(EMPTY_PICK)
      setChosenMode(next)
    } catch {
      setFailed(true)
      reload().catch(() => {})
    } finally {
      setBusy(false)
    }
  }

  const rating = picked.rating
  const comment = cleanComment(picked.comment)
  return {
    mine,
    mode,
    picked,
    busy,
    failed,
    ready: rating != null && (mode === 'compose' || changed(base, picked)),
    pick: (change: Partial<Picked>) => setPicked((p) => ({ ...p, ...change })),
    send: () => rating == null
      ? Promise.resolve()
      : run(() => (mine ? api.editReview(recipeId, rating, comment) : api.postReview(recipeId, rating, comment)), 'view'),
    startEdit: () => {
      if (!mine) return
      setPicked(asPick(mine))
      setFailed(false)
      setChosenMode('edit')
    },
    cancel: () => {
      dropDraft(localStorage, key)
      setFailed(false)
      setChosenMode('view')
    },
    askDelete: () => setChosenMode('confirm'),
    remove: () => run(() => api.deleteReview(recipeId), 'compose'),
  }
}

/** Stars and text for a new review, or for editing your own. Without its own Send button the sheet around it sends. */
export function Composer({ review, label, sendButton = true, starSize }: { review: MyReviewState; label: string; sendButton?: boolean; starSize?: 'l' }) {
  const { picked, mode, mine, busy, failed, ready } = review
  const editing = mode === 'edit'
  const note = editing && mine ? editNote(mine, new Date()) : null
  return (
    <form className="composer" onSubmit={(e) => {
      e.preventDefault()
      if (ready && !busy) review.send()
    }}>
      <StarRating value={picked.rating} onChange={(rating) => review.pick({ rating })} label={label} size={starSize} showEffect={false} />
      <textarea
        className="text-input composer-text"
        value={picked.comment}
        maxLength={COMMENT_MAX}
        rows={2}
        placeholder="Skriv en anmeldelse"
        aria-label={`Anmeldelse af ${label.replace(/^Bedøm /, '')}`}
        onChange={(e) => review.pick({ comment: e.target.value })}
      />
      {failed && <p className="error composer-note">Kunne ikke gemme.</p>}
      {note && <p className="hint composer-note">{note}</p>}
      {(editing || sendButton) && (
        <div className="composer-actions">
          {editing && <button type="button" className="btn small" disabled={busy} onClick={review.cancel}>Annuller</button>}
          <button className="btn small primary" disabled={!ready || busy}>{editing ? 'Gem' : 'Send'}</button>
        </div>
      )}
    </form>
  )
}

export function ReviewItem({ row, now, children }: { row: ReviewRow; now: Date; children?: ReactNode }) {
  const edited = row.edited_at != null && !row.deleted
  return (
    <li className={`post${row.is_me ? ' post-mine' : ''}${row.deleted ? ' post-deleted' : ''}`}>
      <div className="post-head">
        <span className="post-name">{row.is_me ? 'Dig' : row.name}</span>
        {row.rating != null && !row.deleted && <StarsShown value={row.rating} />}
        <span className="post-date">{reviewDate(row.created_at, now)}{edited && ' (redigeret)'}</span>
      </div>
      {row.deleted
        ? <p className="post-text post-gone">Anmeldelse slettet</p>
        : row.hidden
          ? <>
              <p className="post-text post-gone">Anmeldelse fjernet</p>
              {row.comment && <p className="post-text post-removed">{row.comment}</p>}
            </>
          : row.comment && <p className="post-text">{row.comment}</p>}
      {children}
    </li>
  )
}

export function useIsAdmin(): boolean {
  return useLoaded(() => api.isAdmin(), [], false)
}

export function BoardItem({ row, now, recipeId, admin, reload }: { row: ReviewRow; now: Date; recipeId: string; admin: boolean; reload: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const author = row.author
  if (!admin || row.is_me || row.deleted || !row.comment || !author) return <ReviewItem row={row} now={now} />
  const set = async (hidden: boolean) => {
    setBusy(true)
    setFailed(false)
    try {
      await api.setReviewHidden(recipeId, author, hidden)
      await reload().catch(() => {})
      setConfirm(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <ReviewItem row={row} now={now}>
      {confirm ? (
        <div className="post-confirm">
          <span>Fjern anmeldelse?</span>
          <button className="btn small danger" disabled={busy} onClick={() => set(true)}>Fjern</button>
          <button className="btn small" disabled={busy} onClick={() => setConfirm(false)}>Annuller</button>
          {failed && <p className="error">Kunne ikke fjerne.</p>}
        </div>
      ) : (
        <div className="post-actions">
          {row.hidden
            ? <button className="link-btn" disabled={busy} onClick={() => set(false)}>Vis igen</button>
            : <button className="link-btn danger" onClick={() => setConfirm(true)}>Fjern</button>}
          {failed && <span className="error">Kunne ikke gemme.</span>}
        </div>
      )}
    </ReviewItem>
  )
}

/** Your own review: the composer until posted, then a locked card with Rediger and Slet. */
export function MyReview({ review, label, canCompose = true, sendButton, starSize }: { review: MyReviewState; label: string; canCompose?: boolean; sendButton?: boolean; starSize?: 'l' }) {
  const { mine, mode, busy, failed } = review
  if (mode === 'compose' || mode === 'edit') {
    return canCompose || mode === 'edit' ? <Composer review={review} label={label} sendButton={sendButton} starSize={starSize} /> : null
  }
  if (!mine) return null
  const now = new Date()
  const note = deleteNote(mine, now)
  return (
    <ul className="reviews my-review">
      <ReviewItem row={mine} now={now}>
        {mode === 'confirm' ? (
          <div className="post-confirm">
            <span>Slet anmeldelse?</span>
            <button className="btn small danger" disabled={busy} onClick={review.remove}>Slet</button>
            <button className="btn small" disabled={busy} onClick={review.cancel}>Annuller</button>
            {note && <p className="hint">{note}</p>}
            {failed && <p className="error">Kunne ikke slette.</p>}
          </div>
        ) : (
          <div className="post-actions">
            <button className="link-btn" onClick={review.startEdit}>Rediger</button>
            <button className="link-btn danger" onClick={review.askDelete}>Slet</button>
          </div>
        )}
      </ReviewItem>
    </ul>
  )
}
