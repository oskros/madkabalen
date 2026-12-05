import { useEffect, useRef } from 'react'
import { Left, Right } from './icons'
import { navWeeks, type SavedWeek } from './Week'
import { isoWeek, shiftWeek, weekNumber, weekRange } from './week'

function weekLabel(w: string) {
  const now = isoWeek()
  return w === now ? 'Denne uge' : w === shiftWeek(now, 1) ? 'Næste uge' : weekRange(w)
}

export function WeekNav({ week, setWeek, saved }: { week: string; setWeek: (w: string) => void; saved: SavedWeek[] }) {
  const nav = navWeeks(saved, week)
  const prev = [...nav].reverse().find((w) => w < week)
  const next = nav.find((w) => w > week)
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [week, nav.length])

  return (
    <div className="week-nav-row">
      <button className="icon-btn quiet" aria-label="Forrige plan" disabled={!prev} onClick={() => prev && setWeek(prev)}><Left /></button>
      <div className="week-strip" ref={strip} role="group" aria-label="Uger med en plan">
        {nav.map((w) => (
          <button key={w} aria-current={w === week ? 'true' : undefined} onClick={() => setWeek(w)}>
            <strong>Uge {weekNumber(w)}</strong>
            <span>{weekLabel(w)}</span>
          </button>
        ))}
      </div>
      <button className="icon-btn quiet" aria-label="Næste plan" disabled={!next} onClick={() => next && setWeek(next)}><Right /></button>
    </div>
  )
}
