import type { CSSProperties } from 'react'
import { Check } from './icons'
import type { DinnerPart, PartTab } from './dinnerParts'
import './dinnerSwitch.css'

/** The dinner's parts at the top of the recipe sheet on a phone: one tab each for the dish, its side recipe, the staple and the topping. */
export function DinnerSwitch({ parts, tab, onTab }: { parts: PartTab[]; tab: DinnerPart; onTab: (t: DinnerPart) => void }) {
  return (
    <div className="dinner-switch">
      <div className="dish-tabs" role="tablist" aria-label="Retter" style={{ '--dish-tabs': parts.length } as CSSProperties}>
        {parts.map((p) => (
          <button key={p.key} role="tab" aria-selected={tab === p.key} aria-label={`${p.part}: ${p.name}`} className="dish-tab" onClick={() => onTab(p.key)}>
            {tab === p.key && <Check />}<span className="dish-tab-text">{p.tab}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
