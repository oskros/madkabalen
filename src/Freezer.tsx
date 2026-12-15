import type { Household, Plan } from './api'
import { useGrocery } from './useGrocery'
import { Drumstick, Right, Snowflake } from './icons'
import { Sheet } from './Sheet'
import { capitalise, listText } from './text'
import { thawText, toggleFreezer, type Freezable } from './haveStages'

export function useFreezable(plan: Plan, household: Household) {
  const g = useGrocery(plan, household.servings, household.adults + household.child_ages.length, household.frozen_fish)
  return { loaded: g.loaded, freezable: g.freezable }
}

export function FreezerLine({ chosen, onOpen }: { chosen: Freezable[]; onOpen: () => void }) {
  return (
    <button className="settings-summary plan-setting freezer-line" onClick={onOpen}>
      <span className="setting-badge"><Drumstick /></span>
      <span className="summary-text">
        {chosen.length ? <>Fra fryseren: <span className="hint">{listText(chosen.map((m) => m.name))}</span></> : 'Intet fra fryseren'}
      </span>
      <Right />
    </button>
  )
}

export function ThawNote({ date }: { date: string }) {
  return <span className="thaw-note"><Snowflake />{thawText(date)}</span>
}

function FreezerChecks({ items, chosen, onChange }: { items: Freezable[]; chosen: string[]; onChange: (keys: string[]) => void }) {
  return (
    <ul className="freezer-list">
      {items.map((m) => (
        <li key={m.key}>
          <label>
            <span className="freezer-name">{capitalise(m.name)}</span>
            {chosen.includes(m.key) && m.date && <ThawNote date={m.date} />}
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
      <FreezerChecks items={items} chosen={chosen} onChange={onChange} />
      <div className="actions sheet-actions">
        <button className="btn primary" onClick={onClose}>Færdig</button>
      </div>
    </Sheet>
  )
}
