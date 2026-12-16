import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, dayOfMonth, datesFrom, isoWeekOf, weekdayLetter, weekdayNo } from './dates'
import { Check, Down } from './icons'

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
  const weeks = weeksOf(choices, lead)
  const moreAt = onMore ? (lead + choices.length) % 7 : -1
  const moreRow = moreAt === 0
  const rows = weeks.length + (moreRow ? 1 : 0)
  const [seen, setSeen] = useState(rows)
  const [added, setAdded] = useState<number[]>([])
  if (rows !== seen) {
    setSeen(rows)
    setAdded(rows > seen ? [...added, seen] : added.filter((a) => a < rows))
  }
  const moreBtn = useRef<HTMLButtonElement>(null)
  const askedMore = useRef(false)
  const lastDay = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!askedMore.current) return
    askedMore.current = false
    ;(moreBtn.current ?? lastDay.current)?.focus()
  }, [choices.length])
  const more = (
    <button key="more" ref={moreBtn} type="button" className="strip-more" aria-label="Flere dage" onClick={() => {
      askedMore.current = true
      onMore?.()
    }}>
      <Down />
    </button>
  )
  return (
    <div className="date-strip" role="group" aria-label={label}>
      <div className="strip-head" aria-hidden="true">
        <span className="strip-wk">uge</span>
        {datesFrom(addDays(today, -lead), 7).map((d) => <span key={d}>{weekdayLetter(d)}</span>)}
      </div>
      {cut(added, [
        ...weeks.map((week, w) => (
          <div className="strip-week" key={week.label}>
            <span className="strip-wk" aria-hidden="true">{week.label}</span>
            {week.days.map((c, i) => {
              if (!c && w === weeks.length - 1 && i === moreAt) return more
              if (!c) return <span key={`blank-${i}`} className="strip-blank" aria-hidden="true">{w === 0 && i < lead ? dayOfMonth(addDays(today, i - lead)) : null}</span>
              const d = day(c)
              return (
                <button
                  key={c.date}
                  ref={c === choices[choices.length - 1] ? lastDay : undefined}
                  className={`strip-day${d.on ? ' on' : ''}${d.className}`}
                  aria-pressed={d.on}
                  aria-label={d.label}
                  disabled={d.disabled}
                  onClick={() => onPick(c)}
                >
                  <strong>{dayOfMonth(c.date)}</strong>
                  {d.on ? <span className="strip-mark"><Check /></span> : d.note}
                </button>
              )
            })}
          </div>
        )),
        ...(moreRow ? [(
          <div className="strip-week" key="more">
            <span className="strip-wk" aria-hidden="true" />
            {more}
          </div>
        )] : []),
      ])}
    </div>
  )
}

function cut(starts: number[], rows: ReactNode[]): ReactNode[] {
  const edges = [0, ...starts, rows.length]
  return edges.slice(0, -1).map((from, i) => {
    const part = rows.slice(from, edges[i + 1])
    return i === 0 ? <Fragment key="shown">{part}</Fragment> : <div className="strip-added" key={`added-${from}`}><div>{part}</div></div>
  })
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
