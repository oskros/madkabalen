import { useRef, useState, type CSSProperties } from 'react'
import * as api from './api'
import { Check, Close, Gear, News, Person } from './icons'
import { Sheet } from './Sheet'
import { popAnchor } from './media'
import { headlines, type Release } from './changelog'
import { displayName } from './recipeText'
import { dinnerDay, dishesToRate, type RatingEntry } from './ratingPrompt'
import { Star } from './Stars'
import { CATEGORY_ICON } from './CategoryBadge'
import { categoryOf } from './category'
import { COMMENT_MAX } from './reviewRules'
import { failed, openNote, pickStars, QUICK_START, retry, saveNote, stored, syncReview, undo, type QuickRate, type Review, type ReviewWriter } from './quickRate'
import { count } from './text'
import { settingsHash } from './route'
import type { Recipe } from './types'
import { NavRows } from './NavMenu'
import './avatar.css'

export const PROFILE_LABEL = 'Profil'
export const NEWS_LABEL = 'Nyheder'
export const SETTINGS_LABEL = 'Indstillinger'

export const initialOf = (name: string | null | undefined) => name?.trim().charAt(0).toLocaleUpperCase('da-DK') || null

export function AvatarButton({ name, count, open, onClick }: { name: string | null; count: number; open: boolean; onClick: () => void }) {
  const initial = initialOf(name)
  return (
    <button type="button" className="avatar-btn" onClick={onClick} aria-haspopup="dialog" aria-expanded={open} aria-label={count ? `${PROFILE_LABEL}, ${count} nye` : PROFILE_LABEL}>
      {initial ? <span aria-hidden="true">{initial}</span> : <Person />}
      {count > 0 && <span className="dot" aria-hidden>{count > 9 ? '9+' : count}</span>}
    </button>
  )
}

function avatarAnchor(): CSSProperties | undefined {
  const avatar = document.querySelector('.avatar-btn')
  return avatar ? popAnchor(avatar, 8) : undefined
}

export const NEWS_KEY = 'news'

function Remove({ label, onClick, tiny = false }: { label: string; onClick: () => void; tiny?: boolean }) {
  return (
    <button className={`icon-btn quiet ${tiny ? 'tiny' : 'small'} notif-remove`} onClick={onClick} aria-label={label}>
      <Close />
    </button>
  )
}

export function QuickStars({ name, value, busy, onPick }: { name: string; value: number; busy: boolean; onPick: (n: number) => void }) {
  return (
    <span className="quick-stars" role="radiogroup" aria-label={`Bedøm ${name}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          className={n <= value ? 'on' : undefined}
          aria-label={count(n, 'stjerne', 'stjerner')}
          disabled={busy}
          onClick={() => n !== value && onPick(n)}
        >
          <Star on={n <= value} />
        </button>
      ))}
    </span>
  )
}

function NoteField({ initial, busy, onSave, onCancel }: { initial: string; busy: boolean; onSave: (note: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial)
  return (
    <form className="rate-note" onSubmit={(e) => {
      e.preventDefault()
      onSave(text)
    }}>
      <textarea
        className="text-input"
        value={text}
        maxLength={COMMENT_MAX}
        rows={2}
        autoFocus
        placeholder="Skriv en note"
        aria-label="Note"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="rate-note-actions">
        <button type="button" className="btn tiny" disabled={busy} onClick={onCancel}>Annuller</button>
        <button className="btn tiny primary" disabled={busy}>Gem</button>
      </div>
    </form>
  )
}

export type RateRowProps = {
  recipe: Recipe
  side: boolean
  state: QuickRate
  onOpen: () => void
  onPick: (n: number) => void
  onNote: (open: boolean) => void
  onSaveNote: (note: string) => void
  onUndo: () => void
  onRetry: () => void
}

export function RateRow({ recipe, side, state, onOpen, onPick, onNote, onSaveNote, onUndo, onRetry }: RateRowProps) {
  const Icon = CATEGORY_ICON[categoryOf(recipe)]
  const name = displayName(recipe.name)
  const { want, saved, status, noteOpen } = state
  const busy = status === 'saving'
  return (
    <div className={`rate-row${status === 'idle' ? '' : ` ${status}`}`}>
      <span className={`rate-tile cat-${categoryOf(recipe)}`} aria-hidden="true"><Icon /></span>
      <div className="rate-main">
        <button type="button" className="rate-name" onClick={onOpen}>
          {side && <span className="rate-side">Tilbehør</span>}
          {name}
        </button>
        <QuickStars name={name} value={want.stars} busy={busy} onPick={onPick} />
      </div>
      <div className="rate-status" aria-live="polite">
        {status === 'saving' && <span className="rate-saving">Gemmer…</span>}
        {status === 'saved' && saved && (
          <>
            <span className="rate-saved"><Check />Gemt</span>
            {!noteOpen && <button type="button" className="link-btn" onClick={() => onNote(true)}>{saved.note ? 'Ret note' : 'Tilføj note'}</button>}
            <button type="button" className="link-btn" onClick={onUndo}>Fortryd</button>
          </>
        )}
        {status === 'failed' && (
          <>
            <span className="error" role="alert">Kunne ikke gemme.</span>
            <button type="button" className="link-btn" onClick={onRetry}>Prøv igen</button>
          </>
        )}
      </div>
      {saved?.note && !noteOpen && <p className="rate-note-text">{saved.note}</p>}
      {noteOpen && <NoteField initial={want.note} busy={busy} onSave={onSaveNote} onCancel={() => onNote(false)} />}
    </div>
  )
}

const REVIEWS: ReviewWriter = { post: api.postReview, edit: api.editReview, remove: api.deleteReview }

/** One dish's quick rating in the bell; it stays in the list until the bell closes, so a tap can be changed or undone. */
function useQuickRate(recipeId: string, onStored: (rated: boolean) => void) {
  const [state, setState] = useState<QuickRate>(QUICK_START)
  const saved = useRef<Review | null>(null)
  const run = (next: QuickRate) => {
    setState(next)
    syncReview(REVIEWS, recipeId, saved.current, next.want).then((now) => {
      saved.current = now
      setState((s) => stored(s, now))
      onStored(now !== null)
    }, () => setState(failed))
  }
  return {
    state,
    pick: (n: number) => run(pickStars(state, n)),
    note: (open: boolean) => setState((s) => openNote(s, open)),
    saveNote: (note: string) => run(saveNote(state, note)),
    undo: () => run(undo(state)),
    retry: () => run(retry(state)),
  }
}

function QuickRateRow({ recipe, side, onOpen, onTouch, onStored }: { recipe: Recipe; side: boolean; onOpen: () => void; onTouch: () => void; onStored: (rated: boolean) => void }) {
  const q = useQuickRate(recipe.id, onStored)
  const pick = (n: number) => {
    onTouch()
    q.pick(n)
  }
  return <RateRow recipe={recipe} side={side} state={q.state} onOpen={onOpen} onPick={pick} onNote={q.note} onSaveNote={q.saveNote} onUndo={q.undo} onRetry={q.retry} />
}

export function NotificationsSheet({ name, news, ratings, unread, today, onNews, onSettings, onRate, onDismissNews, onDismiss, onClose }: {
  name: string | null
  news: Release | null
  ratings: RatingEntry[]
  unread: Set<string>
  today: string
  onNews: () => void
  onSettings: () => void
  onRate: (entry: RatingEntry) => void
  onDismissNews: () => void
  onDismiss: (dates: string[]) => void
  onClose: () => void
}) {
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set())
  const [rated, setRated] = useState<ReadonlySet<string>>(() => new Set())
  const state = (key: string) => (unread.has(key) ? 'new' : 'read')
  const dinners = dishesToRate(ratings, touched)
  const left = dinners.reduce((n, d) => n + d.dishes.filter((x) => !rated.has(x.recipe.id)).length, 0)
  const onStored = (id: string) => (isRated: boolean) => setRated((s) => {
    const next = new Set(s)
    if (isRated) next.add(id)
    else next.delete(id)
    return next
  })
  const clearAll = () => {
    if (news) onDismissNews()
    onDismiss(dinners.map((d) => d.date))
  }
  return (
    <Sheet onClose={onClose} title={name?.trim() || PROFILE_LABEL} label={PROFILE_LABEL} className="notif-sheet" pop style={avatarAnchor()}>
      <NavRows label={PROFILE_LABEL} className="avatar-nav" rows={[
        { id: 'news', label: NEWS_LABEL, Icon: News, onClick: onNews },
        { id: 'settings', label: SETTINGS_LABEL, Icon: Gear, href: settingsHash(), onClick: onSettings },
      ]} />
      {!news && dinners.length === 0 && <p className="hint notif-none">Intet nyt.</p>}
      {news && (
        <section className="notif-group" aria-label="Nyt">
          <h3 className="notif-head">Nyt</h3>
          <div className={`notif ${state(NEWS_KEY)} news`}>
            <button className="notif-open" onClick={onNews}>
              <strong>Nyt i version {news.version}</strong>
              <span className="hint">{headlines(news)}</span>
            </button>
            <Remove label="Fjern" onClick={onDismissNews} />
          </div>
        </section>
      )}
      {dinners.length > 0 && (
        <section className="notif-group" aria-label="Bedøm">
          <h3 className="notif-head">Bedøm</h3>
          <div className="notif rate-card">
            <p className="rate-count">{left ? `${count(left, 'ret', 'retter')} at bedømme` : 'Alt er bedømt.'}</p>
            <ul className="rate-days">
              {dinners.map((d) => {
                const entry = ratings.find((e) => e.dinner.date === d.date)!
                const day = dinnerDay(d.date, today)
                return (
                  <li key={d.date} className={`rate-day ${state(d.date)}`}>
                    <div className="rate-day-head">
                      <span>{day}</span>
                      <Remove label={`Fjern ${day}`} onClick={() => onDismiss([d.date])} tiny />
                    </div>
                    {d.dishes.map(({ recipe, side }) => (
                      <QuickRateRow
                        key={recipe.id}
                        recipe={recipe}
                        side={side}
                        onOpen={() => onRate(entry)}
                        onTouch={() => setTouched((s) => new Set([...s, recipe.id]))}
                        onStored={onStored(recipe.id)}
                      />
                    ))}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      )}
      {(news ? 1 : 0) + dinners.length > 1 && (
        <button className="link-btn notif-clear" onClick={clearAll}>Ryd alle</button>
      )}
    </Sheet>
  )
}
