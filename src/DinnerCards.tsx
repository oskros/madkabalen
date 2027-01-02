import type { CSSProperties } from 'react'
import { DishThumb } from './DishThumb'
import { Check } from './icons'
import { minutes } from './recipeText'
import type { DinnerPart, PartTab } from './dinnerParts'
import './dinnerCards.css'

/** The dinner's parts across the top of the recipe sheet on a wide screen: the open one is marked, another opens in its place. */
export function DinnerCards({ parts, tab, onTab }: { parts: PartTab[]; tab: DinnerPart; onTab: (t: DinnerPart) => void }) {
  return (
    <div className="dinner-cards" style={{ '--dinner-cols': parts.length } as CSSProperties}>
      <div className="dinner-tabs" role="tablist" aria-label="Middagen">
        {parts.map((p) => {
          const on = tab === p.key
          return (
            <button key={p.key} type="button" role="tab" aria-selected={on} aria-label={`${p.part}: ${p.name}`} className="dinner-card" onClick={() => onTab(p.key)}>
              <DishThumb recipe={p.recipe} part={p.plain} />
              <span className="dinner-card-text">
                <span className="dinner-card-part">{p.part}</span>
                <span className="dinner-card-name">{p.name}</span>
                {!on && p.recipe && minutes(p.recipe) && <span className="dinner-card-meta">{minutes(p.recipe)}</span>}
              </span>
              {on && <span className="dinner-card-check"><Check /></span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
