import type { Household, Plan } from './api'
import { useGrocery } from './useGrocery'
import { Drumstick, Right } from './icons'
import { Sheet } from './Sheet'
import { capitalise, listText } from './text'

type Meat = { key: string; name: string }

export function useFreezerMeat(plan: Plan, household: Household) {
  const g = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  return { loaded: g.loaded, meat: g.meat, chosen: g.meat.filter((m) => g.freezer.has(m.key)) }
}

export function FreezerLine({ chosen, onOpen }: { chosen: Meat[]; onOpen: () => void }) {
  return (
    <button className="settings-summary freezer-line" onClick={onOpen}>
      <Drumstick />
      <span className="summary-text">
        {chosen.length ? <>Fra fryseren: <span className="hint">{listText(chosen.map((m) => m.name))}</span></> : 'Fra fryseren?'}
      </span>
      <Right />
    </button>
  )
}

export function FreezerSheet({ meat, chosen, onChange, onClose }: { meat: Meat[]; chosen: string[]; onChange: (names: string[]) => void; onClose: () => void }) {
  const toggle = (key: string, on: boolean) => onChange(on ? [...chosen.filter((k) => k !== key), key] : chosen.filter((k) => k !== key))
  return (
    <Sheet onClose={onClose} label="Fra fryseren?" title="Fra fryseren?">
      <p className="hint">Mærkes på listen. Påmindelse om at tø op aftenen før.</p>
      <ul className="freezer-list">
        {meat.map((m) => (
          <li key={m.key}>
            <label>
              <span>{capitalise(m.name)}</span>
              <input type="checkbox" checked={chosen.includes(m.key)} onChange={(e) => toggle(m.key, e.target.checked)} />
            </label>
          </li>
        ))}
      </ul>
      <div className="actions sheet-actions">
        <button className="btn primary" onClick={onClose}>Færdig</button>
      </div>
    </Sheet>
  )
}
