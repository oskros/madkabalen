import type { Household, Plan } from './api'
import { useGrocery } from './useGrocery'
import { Drumstick, Right } from './icons'
import { Sheet } from './Sheet'
import { capitalise, listText } from './text'
import { toggleFreezer, type Freezable } from './haveStages'

export function useFreezable(plan: Plan, household: Household) {
  const g = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  return { loaded: g.loaded, freezable: g.freezable, chosen: g.freezable.filter((m) => g.freezer.has(m.key)) }
}

export function FreezerLine({ chosen, onOpen }: { chosen: Freezable[]; onOpen: () => void }) {
  return (
    <button className="settings-summary freezer-line" onClick={onOpen}>
      <Drumstick />
      <span className="summary-text">
        {chosen.length ? <>Fra fryseren: <span className="hint">{listText(chosen.map((m) => m.name))}</span></> : 'Intet fra fryseren'}
      </span>
      <Right />
    </button>
  )
}

const hint = <p className="hint">Mærkes på listen. Påmindelse om at tø op aftenen før.</p>

function FreezerChecks({ items, chosen, onChange }: { items: Freezable[]; chosen: string[]; onChange: (keys: string[]) => void }) {
  return (
    <ul className="freezer-list">
      {items.map((m) => (
        <li key={m.key}>
          <label>
            <span>{capitalise(m.name)}</span>
            <input type="checkbox" checked={chosen.includes(m.key)} onChange={(e) => onChange(toggleFreezer(chosen, m.key, e.target.checked))} />
          </label>
        </li>
      ))}
    </ul>
  )
}

export function FreezerSheet({ items, chosen, onChange, onClose }: { items: Freezable[]; chosen: string[]; onChange: (keys: string[]) => void; onClose: () => void }) {
  return (
    <Sheet onClose={onClose} label="Fra fryseren" title="Fra fryseren">
      {hint}
      <FreezerChecks items={items} chosen={chosen} onChange={onChange} />
      <div className="actions sheet-actions">
        <button className="btn primary" onClick={onClose}>Færdig</button>
      </div>
    </Sheet>
  )
}
