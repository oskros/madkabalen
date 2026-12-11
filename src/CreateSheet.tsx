import { useEffect, useId, useRef, useState } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { clampDiet } from '../supabase/functions/_shared/diet'
import { Down, Sliders } from './icons'
import { Sheet } from './Sheet'
import { SettingsFields, settingsSummary } from './PlanSettings'
import { forDiet } from './diet'
import { planRules } from './settingsSummary'
import { DEFAULT_PLAN_SETTINGS, type DayLimit, type PlanSettings } from './types'
import { DayLimits } from './DayLimits'
import { dateLabel, dayHeading, rangeLabel } from './dates'
import { DateStrip } from './DateStrip'
import { isPickable, dateStrip, dinnersText, stripRange, type DateChoice } from './plans'
import { displayName } from './recipeText'

export function CreateSheet({ plans, today, household, onClose, onCreate }: {
  plans: Plan[]
  today: string
  household: Household
  onClose: () => void
  onCreate: (dates: string[], settings: PlanSettings, replace: string[]) => void
}) {
  const [extra, setExtra] = useState(0)
  const { start, shown, max } = stripRange(plans, today, extra)
  const [picked, setPicked] = useState<Set<string>>(() => new Set([start]))
  const [replace, setReplace] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState<DateChoice | null>(null)
  const [settings, setSettings] = useState<PlanSettings>(DEFAULT_PLAN_SETTINGS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const panelId = useId()
  const [tapped, setTapped] = useState<Record<string, DayLimit>>({})
  const limitOf = (date: string): DayLimit => (date in tapped ? tapped[date] : household.max_minutes ?? null)
  const evenings = useRef(picked.size)
  evenings.current = picked.size
  useEffect(() => {
    api.lastPlanSettings().then((s) => setSettings((cur) => ({ ...s, ...clampDiet(forDiet(s, household.avoid_groups), evenings.current), days: cur.days }))).catch(() => {})
  }, [])
  const choices = dateStrip(plans, today, shown, today)
  const dates = [...picked].sort()
  const fitted = forDiet(settings, household.avoid_groups)
  const limits = Object.fromEntries(dates.flatMap((d) => { const l = limitOf(d); return l ? [[d, l]] : [] }))
  const sized = { ...fitted, ...clampDiet(fitted, dates.length), days: dates.length, limits }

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

  return (
    <Sheet onClose={onClose} title="Ny madplan" label="Ny madplan">
      <p className="hint">Vælg aftener.</p>
      <DateStrip
        label="Dage i madplanen"
        today={today}
        choices={choices}
        day={(c) => ({
          on: picked.has(c.date),
          className: `${c.taken || c.skipped ? ' taken' : ''}${c.date === start ? ' start' : ''}`,
          label: `${dateLabel(c.date)}${c.taken ? `, har ${displayName(c.taken.dish ?? 'en middag')}` : c.skipped ? ', ingen middag i en madplan' : ''}`,
          disabled: !isPickable(c),
          note: <>
            {c.taken && <small>{displayName(c.taken.dish ?? 'Middag')}</small>}
            {c.skipped && <small aria-hidden>–</small>}
          </>,
        })}
        onPick={toggle}
        onMore={shown < max ? () => setExtra((e) => e + 7) : undefined}
      />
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
        {replace.size > 0 && ` ${dinnersText(replace.size)} erstattes.`}
      </p>

      {dates.length > 0 && <DayLimits dates={dates} limitOf={limitOf} onChange={(d, l) => setTapped((t) => ({ ...t, [d]: l }))} />}

      <button className="settings-summary create-plan-settings" aria-expanded={settingsOpen} aria-controls={panelId} onClick={() => setSettingsOpen((o) => !o)}>
        <Sliders />
        <span className="summary-text">Konfigurér madplan <span className="hint">{[settingsSummary(sized), planRules(sized, dates, household.allergies)].filter(Boolean).join(' · ')}</span></span>
        <Down />
      </button>
      <div id={panelId} className={`create-plan-panel${settingsOpen ? ' open' : ''}`} inert={!settingsOpen}>
        <div>
          <SettingsFields settings={sized} onChange={setSettings} householdAvoid={household.avoid} householdGroups={household.avoid_groups} />
        </div>
      </div>

      <div className="actions sheet-actions">
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" disabled={!dates.length} onClick={() => onCreate(dates, sized, [...replace])}>Lav madplan</button>
      </div>

    </Sheet>
  )
}

