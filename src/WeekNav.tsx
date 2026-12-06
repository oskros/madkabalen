import { useEffect, useRef } from 'react'
import { Down, Left, Right } from './icons'
import { PageHeader } from './PageHeader'
import { navWeeks, type SavedWeek } from './Week'
import { isoWeek, shiftWeek, weekNumber, weekRange } from './week'

function weekLabel(w: string) {
  const now = isoWeek()
  return w === now ? 'Denne uge' : w === shiftWeek(now, 1) ? 'Næste uge' : weekRange(w)
}

function neighbours(week: string, saved: SavedWeek[]) {
  const nav = navWeeks(saved, week)
  return { nav, prev: [...nav].reverse().find((w) => w < week), next: nav.find((w) => w > week) }
}

export function WeekHeader({ week, setWeek, saved, ready }: { week: string; setWeek: (w: string) => void; saved: SavedWeek[]; ready: boolean }) {
  const { nav, prev, next } = neighbours(week, saved)
  const label = weekLabel(week)
  const range = weekRange(week)
  return (
    <div className="week-header">
      <PageHeader
        lead={<button className="icon-btn quiet phone-only" aria-label="Forrige plan" disabled={!prev} onClick={() => prev && setWeek(prev)}><Left /></button>}
        title={
          <>
            <span className="desk-only">Uge {weekNumber(week)}</span>
            <span className="week-pick phone-only">
              <span aria-hidden>Uge {weekNumber(week)}</span>
              <Down />
              <select aria-label="Vælg uge" value={week} onChange={(e) => setWeek(e.target.value)}>
                {nav.map((w) => (
                  <option key={w} value={w}>
                    Uge {weekNumber(w)}, {weekLabel(w).toLowerCase()}
                  </option>
                ))}
              </select>
            </span>
          </>
        }
        trail={<button className="icon-btn quiet phone-only" aria-label="Næste plan" disabled={!next} onClick={() => next && setWeek(next)}><Right /></button>}
        sub={
          <>
            <span className="phone-only">{range}{label !== range ? `, ${label.toLowerCase()}` : ''}{ready ? '. Planen er klar' : ''}</span>
            <span className="desk-only">{range}{ready ? ' Planen er klar.' : ''}</span>
          </>
        }
      />
      <WeekNav week={week} setWeek={setWeek} saved={saved} />
    </div>
  )
}

function WeekNav({ week, setWeek, saved }: { week: string; setWeek: (w: string) => void; saved: SavedWeek[] }) {
  const { nav, prev, next } = neighbours(week, saved)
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
