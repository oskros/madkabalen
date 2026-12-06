import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import type { Household } from './api'
import { Bell } from './icons'
import { Sheet } from './Sheet'
import { StarRating, StarsShown } from './Stars'
import type { Recipe } from './types'
import type { Release } from './changelog'
import { isoWeek, weekNumber, weekRange } from './week'
import { displayName, type SavedWeek } from './Week'

export type WeekReview = { week: string; dishes: Recipe[]; rated: number; dismissed: boolean }

const dismissKey = (householdId: string, week: string) => `review-dismissed-${householdId}-${week}`

export function isOpen(r: WeekReview) {
  return !r.dismissed && r.rated < r.dishes.length
}

export function useReviews(household: Household, saved: SavedWeek[]) {
  const [reviews, setReviews] = useState<WeekReview[]>([])
  const weeks = saved.filter((w) => w.week < isoWeek() && w.status === 'locked').slice(0, 8).map((w) => w.week)
  const key = weeks.join(',')

  const load = useCallback(() => {
    Promise.all(
      key.split(',').filter(Boolean).map(async (week) => {
        const plan = await api.loadPlan(week)
        const dishes = plan.slots.map((s) => s.main).filter((r): r is Recipe => Boolean(r))
        return { week, dishes, rated: dishes.filter((d) => d.rating !== null).length, dismissed: localStorage.getItem(dismissKey(household.id, week)) === '1' }
      }),
    )
      .then((r) => setReviews(r.filter((x) => x.dishes.length > 0)))
      .catch(() => {})
  }, [key, household.id])

  useEffect(load, [load])

  const dismiss = (week: string) => {
    localStorage.setItem(dismissKey(household.id, week), '1')
    load()
  }
  return { reviews, reload: load, dismiss }
}

export function BellButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button className="icon-btn bell" onClick={onClick} aria-label={count ? `Notifikationer, ${count} nye` : 'Notifikationer'}>
      <Bell />
      {count > 0 && <span className="dot" aria-hidden />}
    </button>
  )
}

export function NotificationsSheet({ reviews, news, onNews, onReview, onDismiss, onClose }: {
  reviews: WeekReview[]
  news: Release | null
  onNews: () => void
  onReview: (week: string) => void
  onDismiss: (week: string) => void
  onClose: () => void
}) {
  const open = reviews.filter(isOpen)
  const done = reviews.filter((r) => !isOpen(r))
  return (
    <Sheet onClose={onClose} label="Notifikationer">
      <h2>Notifikationer</h2>
      {open.length === 0 && !news && <p className="hint">Der er ikke noget nyt.</p>}
      <ul className="notif-list">
        {news && (
          <li className="notif new news">
            <div>
              <strong>Nyt i version {news.version}</strong>
              <span className="hint">{news.summary}</span>
            </div>
            <div className="notif-actions">
              <button className="btn small primary" onClick={onNews}>Se nyt</button>
            </div>
          </li>
        )}
        {open.map((r) => (
          <li key={r.week} className="notif new">
            <div>
              <strong>Hvordan var uge {weekNumber(r.week)}?</strong>
              <span className="hint">{weekRange(r.week)}. {r.rated} af {r.dishes.length} retter bedømt.</span>
            </div>
            <div className="notif-actions">
              <button className="btn small primary" onClick={() => onReview(r.week)}>Bedøm</button>
              <button className="btn small" onClick={() => onDismiss(r.week)}>Afvis</button>
            </div>
          </li>
        ))}
      </ul>
      {done.length > 0 && (
        <>
          <h3>Tidligere</h3>
          <ul className="notif-list">
            {done.map((r) => (
              <li key={r.week} className="notif">
                <button className="notif-done" onClick={() => onReview(r.week)}>
                  <strong>Uge {weekNumber(r.week)}</strong>
                  <span className="hint">{r.rated === r.dishes.length ? 'Alle retter bedømt' : `Afvist, ${r.rated} af ${r.dishes.length} bedømt`}</span>
                  <span className="notif-ratings">
                    {r.dishes.filter((d) => d.rating !== null).map((d) => (
                      <span key={d.id}>{displayName(d.name)}: <StarsShown value={d.rating!} /></span>
                    ))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  )
}

export function ReviewSheet({ week, household, onClose }: { week: string; household: Household; onClose: () => void }) {
  const [plan, setPlan] = useState<api.Plan | null>(null)
  const [given, setGiven] = useState<Record<string, number | null>>({})
  useEffect(() => {
    api.loadPlan(week).then(setPlan).catch(() => {})
  }, [week])
  const dishes = plan ? plan.slots.map((s) => s.main).filter((r): r is Recipe => Boolean(r)) : []
  const give = (r: Recipe, n: number | null) => {
    setGiven((g) => ({ ...g, [r.id]: n }))
    api.rate(household.id, r.id, n, null).catch(() => {})
  }
  return (
    <Sheet onClose={onClose} label={`Bedøm uge ${weekNumber(week)}`}>
      <h2>Hvordan var uge {weekNumber(week)}?</h2>
      <p className="hint">Flere stjerner, oftere i planen. Én stjerne, og retten kommer ikke igen.</p>
      {!plan && <p className="hint">Henter…</p>}
      {dishes.map((r) => (
        <div className="review-row" key={r.id}>
          <div className="review-name">{displayName(r.name)}</div>
          <StarRating value={r.id in given ? given[r.id] : r.rating} onChange={(n) => give(r, n)} label={`Bedøm ${displayName(r.name)}`} />
        </div>
      ))}
      <div className="actions" style={{ marginTop: 20 }}>
        <button className="btn primary" onClick={onClose}>Færdig</button>
      </div>
    </Sheet>
  )
}
