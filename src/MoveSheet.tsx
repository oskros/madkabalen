import { useState } from 'react'
import type { Plan } from './api'
import { moveChoices } from './adjust'
import { weeksOf } from './CreateSheet'
import { addDays, dateLabel, dayOfMonth, datesFrom, daysBetween, shortDate, weekdayLetter, weekdayNo } from './dates'
import { Down } from './icons'
import { lastDate } from './plans'
import { displayName } from './recipeText'
import { Sheet } from './Sheet'
import type { Slot } from './types'

export function MoveSheet({ plans, plan, slot, today, onClose, onMove }: {
  plans: Plan[]
  plan: Plan
  slot: Slot
  today: string
  onClose: () => void
  onMove: (to: string) => void
}) {
  const [extra, setExtra] = useState(0)
  const [to, setTo] = useState<string | null>(null)
  const base = Math.max(14, daysBetween(today, lastDate(plan)) + 8)
  const shown = Math.min(base + extra, base + 21)
  const choices = moveChoices(plans, plan, slot.date, today, shown)
  const target = choices.find((c) => c.date === to)
  const lead = (weekdayNo(today) + 6) % 7
  const name = displayName(slot.main?.name ?? 'Middagen')
  return (
    <Sheet onClose={onClose} title={`Flyt ${name}`} label="Flyt middagen">
      <p className="hint">Fra {shortDate(slot.date)}</p>
      <div className="date-strip" role="group" aria-label="Ny dag">
        <div className="strip-head" aria-hidden="true">
          <span />
          {datesFrom(addDays(today, -lead), 7).map((d) => <span key={d}>{weekdayLetter(d)}</span>)}
        </div>
        {weeksOf(choices, lead).map((week) => (
          <div className="strip-week" key={week.label}>
            <span className="strip-wk">uge {week.label}</span>
            {week.days.map((c, i) => c ? (
              <button
                key={c.date}
                className={`strip-day${to === c.date ? ' on' : ''}${c.dish || c.date === slot.date ? ' taken' : ''}${c.date === slot.date ? ' from' : ''}`}
                aria-pressed={to === c.date}
                aria-label={`${dateLabel(c.date)}${c.dish ? `, har ${displayName(c.dish)}` : ''}`}
                disabled={!c.ok}
                onClick={() => setTo(c.date)}
              >
                <strong>{dayOfMonth(c.date)}</strong>
                {c.dish && <small>{displayName(c.dish)}</small>}
              </button>
            ) : <span key={`blank-${i}`} className="strip-blank" />)}
          </div>
        ))}
        {shown < base + 21 && <button className="link-btn with-icon strip-more" onClick={() => setExtra((e) => e + 7)}>Flere dage<Down /></button>}
      </div>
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
