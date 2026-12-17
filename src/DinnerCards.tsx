import type { CSSProperties } from 'react'
import { DishThumb } from './DishThumb'
import { Check } from './icons'
import { displayName, minutes } from './recipeText'
import type { Recipe } from './types'
import './dinnerCards.css'

/** The dinner's parts across the top of the recipe sheet on a wide screen: the open one is marked, another opens in its place. A plain staple opens its own sheet. */
export function DinnerCards({ main, side, staple, tab, onTab, onStaple }: {
  main: Recipe; side: Recipe | null; staple: { name: string; note: string } | null
  tab: 'main' | 'side'; onTab: (t: 'main' | 'side') => void; onStaple: () => void
}) {
  const parts: ['main' | 'side', string, Recipe][] = [['main', 'Ret', main]]
  if (side) parts.push(['side', 'Tilbehør', side])
  const style = { '--dinner-cols': parts.length + (staple ? 1 : 0), '--dinner-parts': parts.length } as CSSProperties
  return (
    <div className="dinner-cards" style={style}>
      <div className="dinner-tabs" role="tablist" aria-label="Middagen">
        {parts.map(([key, label, r]) => {
          const on = tab === key
          return (
            <button key={key} type="button" role="tab" aria-selected={on} aria-label={`${label}: ${displayName(r.name)}`} className="dinner-card" onClick={() => onTab(key)}>
              <DishThumb recipe={r} />
              <span className="dinner-card-text">
                <span className="dinner-card-part">{label}</span>
                <span className="dinner-card-name">{displayName(r.name)}</span>
                {!on && minutes(r) && <span className="dinner-card-meta">{minutes(r)}</span>}
              </span>
              {on && <span className="dinner-card-check"><Check /></span>}
            </button>
          )
        })}
      </div>
      {staple && (
        <button type="button" className="dinner-card staple" aria-label={`Tilbehør: ${staple.name}`} onClick={onStaple}>
          <span className="dinner-card-text">
            <span className="dinner-card-part">Tilbehør</span>
            <span className="dinner-card-name">{staple.name}</span>
            <span className="dinner-card-meta">{staple.note}</span>
          </span>
        </button>
      )}
    </div>
  )
}
