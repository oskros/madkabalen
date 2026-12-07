import { useState } from 'react'
import type { Plan } from './api'
import { moveChoices } from './adjust'
import { DateStrip } from './DateStrip'
import { dateLabel, daysBetween, shortDate } from './dates'
import { lastDate } from './plans'
import { displayName } from './recipeText'
import { Sheet } from './Sheet'
import type { Dinner } from './types'

export function MoveSheet({ plans, plan, dinner, today, onClose, onMove }: {
  plans: Plan[]
  plan: Plan
  dinner: Dinner
  today: string
  onClose: () => void
  onMove: (to: string) => void
}) {
  const [extra, setExtra] = useState(0)
  const [to, setTo] = useState<string | null>(null)
  const base = Math.max(14, daysBetween(today, lastDate(plan)) + 8)
  const shown = Math.min(base + extra, base + 21)
  const choices = moveChoices(plans, plan, dinner.date, today, shown)
  const target = choices.find((c) => c.date === to)
  const name = displayName(dinner.main?.name ?? 'Middagen')
  return (
    <Sheet onClose={onClose} title={`Flyt ${name}`} label="Flyt middagen">
      <p className="hint">Fra {shortDate(dinner.date)}</p>
      <DateStrip
        label="Ny dag"
        today={today}
        choices={choices}
        day={(c) => ({
          on: to === c.date,
          className: `${c.dish || c.date === dinner.date ? ' taken' : ''}${c.date === dinner.date ? ' from' : ''}`,
          label: `${dateLabel(c.date)}${c.dish ? `, har ${displayName(c.dish)}` : ''}`,
          disabled: !c.ok,
          note: c.dish && <small>{displayName(c.dish)}</small>,
        })}
        onPick={(c) => setTo(c.date)}
        onMore={shown < base + 21 ? () => setExtra((e) => e + 7) : undefined}
      />
      <p className="strip-summary" role="status">
        {target ? (target.dish ? `Byt med ${displayName(target.dish)}.` : `Til ${shortDate(target.date)}`) : 'Vælg en dag.'}
      </p>
      <div className="actions sheet-actions">
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" disabled={!target} onClick={() => to && onMove(to)}>{target?.dish ? 'Byt' : 'Flyt'}</button>
      </div>
    </Sheet>
  )
}
