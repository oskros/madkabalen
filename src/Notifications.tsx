import { useState, type CSSProperties } from 'react'
import * as api from './api'
import { Bell, Close } from './icons'
import { Sheet } from './Sheet'
import { popAnchor } from './media'
import type { Release } from './changelog'
import { displayName } from './recipeText'
import { dinnerDay, dishesToRate, type RatingEntry } from './ratingPrompt'
import { Star } from './Stars'
import { CATEGORY_ICON } from './CategoryBadge'
import { categoryOf } from './category'
import { SaveError } from './Controls'
import { count } from './text'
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
  const bell = document.querySelector('.bell')
  return bell ? popAnchor(bell, 8) : undefined
}

export const NEWS_KEY = 'news'

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="icon-btn quiet small notif-remove" onClick={onClick} aria-label={label}>
      <Close />
    </button>
  )
}

function QuickStars({ name, onPick }: { name: string; onPick: (n: number) => void }) {
  const [picked, setPicked] = useState(0)
  return (
    <span className="quick-stars" role="group" aria-label={`Bedøm ${name}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={n <= picked ? 'on' : undefined}
          aria-label={count(n, 'stjerne', 'stjerner')}
          disabled={picked > 0}
          onClick={() => {
            setPicked(n)
            onPick(n)
          }}
        >
          <Star on={n <= picked} />
        </button>
      ))}
    </span>
  )
}

function RateRow({ recipe, side, onOpen, onRated, onFailed }: { recipe: Recipe; side: boolean; onOpen: () => void; onRated: () => void; onFailed: () => void }) {
  const [rated, setRated] = useState(false)
  const Icon = CATEGORY_ICON[categoryOf(recipe)]
  const name = displayName(recipe.name)
  return (
    <div className={`rate-row${rated ? ' rated' : ''}`} onAnimationEnd={(e) => e.animationName === 'rate-out' && onRated()}>
      <span className={`rate-tile cat-${categoryOf(recipe)}`} aria-hidden="true"><Icon /></span>
      <button type="button" className="rate-name" onClick={onOpen}>
        {side && <span className="rate-side">Tilbehør</span>}
        {name}
      </button>
      <QuickStars
        key={String(rated)}
        name={name}
        onPick={(n) => {
          setRated(true)
          api.postReview(recipe.id, n, null).catch(() => {
            setRated(false)
            onFailed()
          })
        }}
      />
    </div>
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
  const [done, setDone] = useState<Set<string>>(() => new Set())
  const [failed, setFailed] = useState(false)
  const state = (key: string) => (unread.has(key) ? 'new' : 'read')
  const dinners = dishesToRate(ratings, done)
  const dishes = dinners.reduce((n, d) => n + d.dishes.length, 0)
  const clearAll = () => {
    if (news) onDismissNews()
    onDismiss(dinners.map((d) => d.date))
  }
  return (
    <Sheet onClose={onClose} title="Notifikationer" className="pop notif-sheet" style={bellAnchor()}>
      {!news && dinners.length === 0 && <p className="hint">Intet nyt.</p>}
      {news && (
        <section className="notif-group" aria-label="Nyt">
          <h3 className="notif-head"><span className="notif-tag">Nyt</span></h3>
          <div className={`notif ${state(NEWS_KEY)} news`}>
            <button className="notif-open" onClick={onNews}>
              <strong>Nyt i version {news.version}</strong>
              <span className="hint">{news.summary}</span>
            </button>
            <Remove label="Fjern" onClick={onDismissNews} />
          </div>
        </section>
      )}
      {dinners.length > 0 && (
        <section className="notif-group" aria-label="Bedøm">
          <h3 className="notif-head">Bedøm</h3>
          <div className="notif rate-card">
            <p className="rate-count">{count(dishes, 'ret', 'retter')} at bedømme</p>
            <ul className="rate-days">
              {dinners.map((d) => {
                const entry = ratings.find((e) => e.dinner.date === d.date)!
                const day = dinnerDay(d.date, today)
                return (
                  <li key={d.date} className={`rate-day ${state(d.date)}`}>
                    <div className="rate-day-head">
                      <span>{day}</span>
                      <Remove label={`Fjern ${day}`} onClick={() => onDismiss([d.date])} />
                    </div>
                    {d.dishes.map(({ recipe, side }) => (
                      <RateRow
                        key={recipe.id}
                        recipe={recipe}
                        side={side}
                        onOpen={() => onRate(entry)}
                        onRated={() => setDone((s) => new Set([...s, recipe.id]))}
                        onFailed={() => setFailed(true)}
                      />
                    ))}
                  </li>
                )
              })}
            </ul>
          </div>
          {failed && <SaveError />}
        </section>
      )}
      {(news ? 1 : 0) + dinners.length > 1 && (
        <button className="link-btn notif-clear" onClick={clearAll}>Ryd alle</button>
      )}
    </Sheet>
  )
}
