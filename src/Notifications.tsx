import type { CSSProperties } from 'react'
import { Bell, Close } from './icons'
import { Sheet } from './Sheet'
import type { Release } from './changelog'
import { displayName } from './recipeText'
import { bellItems, dinnerDay, needsRating, type RatingEntry } from './ratingPrompt'
import { StarsShown } from './Stars'
import type { Recipe } from './types'

export function BellButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button className="icon-btn bell" onClick={onClick} aria-label={count ? `Notifikationer, ${count} nye` : 'Notifikationer'}>
      <Bell />
      {count > 0 && <span className="dot" aria-hidden>{count > 9 ? '9+' : count}</span>}
    </button>
  )
}

function bellAnchor(): CSSProperties | undefined {
  const bell = document.querySelector('.bell')?.getBoundingClientRect()
  if (!bell) return undefined
  return { '--pop-top': `${bell.bottom + 8}px`, '--pop-right': `${window.innerWidth - bell.right}px` } as CSSProperties
}

export const newsKey = 'news'

function Remove({ onClick }: { onClick: () => void }) {
  return (
    <button className="icon-btn quiet small notif-remove" onClick={onClick} aria-label="Fjern">
      <Close />
    </button>
  )
}

function Dish({ recipe }: { recipe: Recipe }) {
  return (
    <span className="notif-dish">
      {displayName(recipe.name)}
      {recipe.rating != null && <StarsShown value={recipe.rating} />}
    </span>
  )
}

export function NotificationsSheet({ news, ratings, unread, today, onNews, onRate, onDismissNews, onDismiss, onClose }: {
  news: Release | null
  ratings: RatingEntry[]
  unread: Set<string>
  today: string
  onNews: () => void
  onRate: (entry: RatingEntry) => void
  onDismissNews: () => void
  onDismiss: (dates: string[]) => void
  onClose: () => void
}) {
  const state = (key: string) => (unread.has(key) ? 'new' : 'read')
  const clearAll = () => {
    if (news) onDismissNews()
    onDismiss(ratings.map((e) => e.slot.date))
  }
  return (
    <Sheet onClose={onClose} title="Notifikationer" className="pop" style={bellAnchor()}>
      {!news && ratings.length === 0 && <p className="hint">Intet nyt.</p>}
      <ul className="notif-list">
        {bellItems(news && { date: news.date, unread: unread.has(newsKey) }, ratings).map((item) => {
          if (item.kind === 'news') {
            if (!news) return null
            return (
              <li key={newsKey} className={`notif ${state(newsKey)} news`}>
                <button className="notif-open" onClick={onNews}>
                  <strong>Nyt i version {news.version}</strong>
                  <span className="hint">{news.summary}</span>
                </button>
                <Remove onClick={onDismissNews} />
              </li>
            )
          }
          const e = item.entry
          return (
            <li key={e.slot.date} className={`notif ${state(e.slot.date)} rate`}>
              <button className="notif-open" onClick={() => onRate(e)}>
                <strong>{needsRating(e.slot) ? 'Bedøm opskrift' : 'Bedømt'}</strong>
                <span className="hint notif-dishes">
                  {dinnerDay(e.slot.date, today)}:{' '}
                  {[e.slot.main, e.slot.side].filter((r) => r !== null).map((r, i) => (
                    <span key={r.id}>{i > 0 && ' + '}<Dish recipe={r} /></span>
                  ))}
                </span>
              </button>
              <Remove onClick={() => onDismiss([e.slot.date])} />
            </li>
          )
        })}
      </ul>
      {(news ? 1 : 0) + ratings.length > 1 && (
        <button className="link-btn notif-clear" onClick={clearAll}>Ryd alle</button>
      )}
    </Sheet>
  )
}
