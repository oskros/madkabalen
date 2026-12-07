import type { ReactNode } from 'react'
import { addDays, dayOfMonth, datesFrom, isoWeekOf, weekdayLetter, weekdayNo } from './dates'
import { Down } from './icons'

export type StripDay = { className: string; on: boolean; label: string; disabled: boolean; note: ReactNode }

export function DateStrip<T extends { date: string }>({ label, today, choices, day, onPick, onMore }: {
  label: string
  today: string
  choices: T[]
  day: (c: T) => StripDay
  onPick: (c: T) => void
  onMore?: () => void
}) {
  const lead = (weekdayNo(today) + 6) % 7
  return (
    <div className="date-strip" role="group" aria-label={label}>
      <div className="strip-head" aria-hidden="true">
        <span />
        {datesFrom(addDays(today, -lead), 7).map((d) => <span key={d}>{weekdayLetter(d)}</span>)}
      </div>
      {weeksOf(choices, lead).map((week) => (
        <div className="strip-week" key={week.label}>
          <span className="strip-wk">uge {week.label}</span>
          {week.days.map((c, i) => {
            if (!c) return <span key={`blank-${i}`} className="strip-blank" />
            const d = day(c)
            return (
              <button
                key={c.date}
                className={`strip-day${d.on ? ' on' : ''}${d.className}`}
                aria-pressed={d.on}
                aria-label={d.label}
                disabled={d.disabled}
                onClick={() => onPick(c)}
              >
                <strong>{dayOfMonth(c.date)}</strong>
                {d.note}
              </button>
            )
          })}
        </div>
      ))}
      {onMore && <button className="link-btn with-icon strip-more" onClick={onMore}>Flere dage<Down /></button>}
    </div>
  )
}

export function weeksOf<T extends { date: string }>(choices: T[], lead: number): { label: number; days: (T | null)[] }[] {
  const cells: (T | null)[] = [...Array(lead).fill(null), ...choices]
  const out: { label: number; days: (T | null)[] }[] = []
  for (let i = 0; i < cells.length; i += 7) {
    const days = cells.slice(i, i + 7)
    while (days.length < 7) days.push(null)
    const first = days.find((d): d is T => d !== null)!
    out.push({ label: isoWeekOf(first.date), days })
  }
  return out
}
