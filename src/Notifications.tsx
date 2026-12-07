import type { CSSProperties } from 'react'
import { Bell } from './icons'
import { Sheet } from './Sheet'
import type { Release } from './changelog'
import { displayName } from './recipeText'
import { ratingTitle } from './ratingPrompt'
import type { Slot } from './types'

export function BellButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button className="icon-btn bell" onClick={onClick} aria-label={count ? `Notifikationer, ${count} nye` : 'Notifikationer'}>
      <Bell />
      {count > 0 && <span className="dot" aria-hidden />}
    </button>
  )
}

function bellAnchor(): CSSProperties | undefined {
  const bell = document.querySelector('.bell')?.getBoundingClientRect()
  if (!bell) return undefined
  return { '--pop-top': `${bell.bottom + 8}px`, '--pop-right': `${window.innerWidth - bell.right}px` } as CSSProperties
}

export function NotificationsSheet({ news, ratings, today, onNews, onRate, onSkip, onClose }: {
  news: Release | null
  ratings: Slot[]
  today: string
  onNews: () => void
  onRate: (slot: Slot) => void
  onSkip: (date: string) => void
  onClose: () => void
}) {
  return (
    <Sheet onClose={onClose} title="Notifikationer" className="pop" style={bellAnchor()}>
      {!news && ratings.length === 0 && <p className="hint">Der er ikke noget nyt.</p>}
      <ul className="notif-list">
        {ratings.map((slot) => (
          <li key={slot.date} className="notif new rate">
            <button className="notif-open" onClick={() => onRate(slot)}>
              <strong>{ratingTitle(slot.date, today)}</strong>
              <span className="hint">{[slot.main, slot.side].filter((r) => r !== null).map((r) => displayName(r.name)).join(' + ')}</span>
            </button>
            <button className="link-btn notif-skip" onClick={() => onSkip(slot.date)}>Spring over</button>
          </li>
        ))}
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
      </ul>
    </Sheet>
  )
}
