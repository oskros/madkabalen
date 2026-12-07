import type { CSSProperties } from 'react'
import { Bell } from './icons'
import { Sheet } from './Sheet'
import type { Release } from './changelog'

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

export function NotificationsSheet({ news, onNews, onClose }: {
  news: Release | null
  onNews: () => void
  onClose: () => void
}) {
  return (
    <Sheet onClose={onClose} title="Notifikationer" className="pop" style={bellAnchor()}>
      {!news && <p className="hint">Der er ikke noget nyt.</p>}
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
      </ul>
    </Sheet>
  )
}
