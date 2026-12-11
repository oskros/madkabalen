import { useState } from 'react'
import type { TrashedPlan } from './api'
import { rangeLabel } from './dates'
import { Right } from './icons'
import { Collapse } from './Collapse'
import { dinnersText } from './plans'

export const TRASH_DAYS = 30

export function PlanTrash({ plans, busy, onRestore }: { plans: TrashedPlan[]; busy: boolean; onRestore: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  if (!plans.length) return null
  return (
    <section className="past-plans trash-plans" aria-labelledby="trash-plans-title">
      <h2 className="past-title">
        <button id="trash-plans-title" className="past-toggle" aria-expanded={open} aria-controls="trash-plans-list" onClick={() => setOpen(!open)}>
          Slettede madplaner<Right />
        </button>
      </h2>
      <Collapse open={open}><TrashList plans={plans} busy={busy} onRestore={onRestore} /></Collapse>
    </section>
  )
}

export function TrashList({ plans, busy, onRestore }: { plans: TrashedPlan[]; busy: boolean; onRestore: (id: string) => void }) {
  return (
    <ul id="trash-plans-list" className="trash-list">
      {plans.map((p) => {
        const label = p.first && p.last ? rangeLabel(p.first, p.last) : 'Madplan'
        return (
          <li key={p.id} className="trash-row">
            <span className="trash-text">
              <strong>{label}</strong>
              <small>{dinnersText(p.dinners)}</small>
            </span>
            <button type="button" className="btn small" disabled={busy} aria-label={`Gendan ${label}`} onClick={() => onRestore(p.id)}>Gendan</button>
          </li>
        )
      })}
    </ul>
  )
}
