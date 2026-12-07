import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { clampDiet } from '../supabase/functions/chat/diet'
import { Down, Sliders } from './icons'
import { Sheet } from './Sheet'
import { SettingsFields, settingsSummary } from './WeekSettings'
import { forDiet } from './diet'
import { defaultSettings, type Settings } from './types'
import { addDays, dateLabel, dayHeading, dayOfMonth, datesFrom, isoWeekOf, rangeLabel, weekdayLetter, weekdayNo } from './dates'
import { canReplace, dateStrip, dinnersText, stripRange, type DateChoice } from './plans'
import { displayName } from './recipeText'

export function CreateSheet({ plans, today, household, onClose, onCreate }: {
  plans: Plan[]
  today: string
  household: Household
  onClose: () => void
  onCreate: (dates: string[], settings: Settings, replace: string[]) => void
}) {
  const [extra, setExtra] = useState(0)
  const { start, shown, max } = stripRange(plans, today, extra)
  const [picked, setPicked] = useState<Set<string>>(() => new Set([start]))
  const [replace, setReplace] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState<DateChoice | null>(null)
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [wishes, setWishes] = useState(false)
  useEffect(() => {
    api.lastSettings().then((s) => setSettings((cur) => ({ ...s, days: cur.days }))).catch(() => {})
  }, [])
  const choices = dateStrip(plans, today, shown, today)
  const dates = [...picked].sort()
  const fitted = forDiet(settings, household.avoid_groups)
  const sized = { ...fitted, ...clampDiet(fitted, dates.length), days: dates.length }

  const toggle = (c: DateChoice) => {
    const next = new Set(picked)
    if (picked.has(c.date)) {
      next.delete(c.date)
      setReplace((r) => new Set([...r].filter((d) => d !== c.date)))
    } else if (c.taken) {
      setAsking(c)
      return
    } else next.add(c.date)
    setPicked(next)
  }

  const lead = (weekdayNo(today) + 6) % 7
  return (
    <Sheet onClose={onClose} title="Ny madplan" label="Ny madplan">
      <p className="hint">Vælg aftener.</p>
      <div className="date-strip" role="group" aria-label="Dage i madplanen">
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
                className={`strip-day${picked.has(c.date) ? ' on' : ''}${c.taken || c.skipped ? ' taken' : ''}${c.date === start ? ' start' : ''}`}
                aria-pressed={picked.has(c.date)}
                aria-label={`${dateLabel(c.date)}${c.taken ? `, har ${displayName(c.taken.dish ?? 'en middag')}` : c.skipped ? ', ingen middag i en madplan' : ''}`}
                disabled={!canReplace(c)}
                onClick={() => toggle(c)}
              >
                <strong>{dayOfMonth(c.date)}</strong>
                {c.taken && <small>{displayName(c.taken.dish ?? 'Middag')}</small>}
                {c.skipped && <small aria-hidden>–</small>}
              </button>
            ) : <span key={`blank-${i}`} className="strip-blank" />)}
          </div>
        ))}
        {shown < max && <button className="link-btn with-icon strip-more" onClick={() => setExtra((e) => e + 7)}>Flere dage<Down /></button>}
      </div>
      {asking && (
        <div className="notice replace-ask" role="alertdialog" aria-label="Erstat middagen">
          <span>{dayHeading(asking.date)} har {displayName(asking.taken?.dish ?? 'en middag')}. Erstat?</span>
          <button className="btn small" onClick={() => setAsking(null)}>Behold</button>
          <button className="btn small primary" onClick={() => {
            setPicked((p) => new Set([...p, asking.date]))
            setReplace((r) => new Set([...r, asking.date]))
            setAsking(null)
          }}>Erstat</button>
        </div>
      )}
      <p className="strip-summary" role="status">
        {dates.length ? `${dinnersText(dates.length)}, ${rangeLabel(dates[0], dates[dates.length - 1])}` : 'Vælg mindst én aften.'}
        {replace.size > 0 && ` ${replace.size === 1 ? '1 middag' : `${replace.size} middage`} erstattes.`}
      </p>

      <button className="settings-summary create-wishes" aria-expanded={wishes} onClick={() => setWishes((w) => !w)}>
        <Sliders />
        <span className="summary-text">Konfigurér madplan <span className="hint">{settingsSummary(sized)}</span></span>
        <Down />
      </button>
      {wishes && <SettingsFields settings={sized} onChange={setSettings} householdAvoid={household.avoid} householdGroups={household.avoid_groups} />}

      <div className="actions sheet-actions">
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" disabled={!dates.length} onClick={() => onCreate(dates, sized, [...replace])}>Lav madplan</button>
      </div>

    </Sheet>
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
