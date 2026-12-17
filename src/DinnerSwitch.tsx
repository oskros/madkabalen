import { Check, Right } from './icons'
import { displayName } from './recipeText'
import type { Recipe } from './types'
import './dinnerSwitch.css'

/** The dinner's parts at the top of the recipe sheet on a phone: a Ret and Tilbehør switch when there is a side, and the staple as a line that opens its own sheet. */
export function DinnerSwitch({ main, side, staple, tab, onTab, onStaple }: {
  main: Recipe; side: Recipe | null; staple: { name: string; amount: string } | null
  tab: 'main' | 'side'; onTab: (t: 'main' | 'side') => void; onStaple: () => void
}) {
  return (
    <div className="dinner-switch">
      {side && (
        <div className="dish-tabs" role="tablist" aria-label="Retter">
          {([['main', 'Ret', main], ['side', 'Tilbehør', side]] as const).map(([key, label, r]) => (
            <button key={key} role="tab" aria-selected={tab === key} aria-label={`${label}: ${displayName(r.name)}`} className="dish-tab" onClick={() => onTab(key)}>
              {tab === key && <Check />}{label}
            </button>
          ))}
        </div>
      )}
      {staple && (
        <button type="button" className="link-btn with-icon staple-link" aria-label={`Tilbehør: ${staple.name}, ${staple.amount}`} onClick={onStaple}>
          <span className="staple-link-text">+ {staple.name} · {staple.amount}</span><Right />
        </button>
      )}
    </div>
  )
}
