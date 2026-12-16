import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { clampDiet } from '../supabase/functions/_shared/diet'
import { Down, Sliders } from './icons'
import { Sheet } from './Sheet'
import { Collapse } from './Collapse'
import { SettingsFields, settingsSummary } from './PlanSettings'
import { forDiet } from './diet'
import { limitsText } from './settingsSummary'
import { DEFAULT_PLAN_SETTINGS, type DayLimit, type PlanSettings } from './types'
import { DayLimits } from './DayLimits'
import { dateLabel, dayHeading, rangeLabel } from './dates'
import { DateStrip } from './DateStrip'
import { isPickable, dateStrip, dinnersText, stripRange, type DateChoice } from './plans'
import { displayName } from './recipeText'

const TOGGLE_GAP = 12
const UNFOLD_GIVE_UP_MS = 1000

function useUnfold(panelRef: RefObject<HTMLDivElement | null>, open: boolean) {
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    const panel = panelRef.current
    const sheet = panel?.closest<HTMLElement>('.sheet')
    const scroll = panel?.closest<HTMLElement>('.sheet-scroll')
    const toggle = panel?.previousElementSibling
    if (!panel || !sheet || !scroll || !toggle) return
    const full = panel.firstElementChild?.scrollHeight ?? 0
    const from = panel.getBoundingClientRect().height
    const to = open ? full : 0
    const scrollTop = scroll.getBoundingClientRect().top
    const header = scroll.querySelector('.sheet-top')?.getBoundingClientRect().bottom ?? scrollTop
    const toggleTop = toggle.getBoundingClientRect().top - header + scroll.scrollTop - TOGGLE_GAP
    if (Math.abs(to - from) < 0.5) {
      sheet.style.height = ''
      if (open) scroll.scrollTop = Math.max(scroll.scrollTop, Math.min(toggleTop, scroll.scrollHeight - scroll.clientHeight))
      return
    }
    const sheetFrom = sheet.getBoundingClientRect().height
    const chrome = sheetFrom - scroll.clientHeight
    const contentTo = scroll.scrollHeight + to - from
    const sheetTo = Math.min(parseFloat(getComputedStyle(sheet).maxHeight) || Infinity, contentTo + chrome)
    const scrollFrom = scroll.scrollTop
    const scrollMaxTo = Math.max(0, contentTo + chrome - sheetTo)
    const scrollTo = open ? Math.max(scrollFrom, Math.min(toggleTop, scrollMaxTo)) : Math.min(scrollFrom, scrollMaxTo)
    sheet.style.height = `${sheetFrom}px`
    const started = performance.now()
    let frame = 0
    const step = (now: number) => {
      const q = Math.min(1, Math.max(0, (panel.getBoundingClientRect().height - from) / (to - from)))
      const done = q > 0.999 || now - started > UNFOLD_GIVE_UP_MS
      sheet.style.height = done ? '' : `${sheetFrom + q * (sheetTo - sheetFrom)}px`
      scroll.scrollTop = done ? scrollTo : scrollFrom + q * (scrollTo - scrollFrom)
      if (!done) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [open])
}

export function CreateSheet({ plans, today, eaten = false, household, onClose, onCreate }: {
  plans: Plan[]
  today: string
  eaten?: boolean
  household: Household
  onClose: () => void
  onCreate: (dates: string[], settings: PlanSettings, replace: string[]) => void
}) {
  const [extra, setExtra] = useState(0)
  const { start, shown, max } = stripRange(plans, today, extra, eaten)
  const [picked, setPicked] = useState<Set<string>>(() => new Set([start]))
  const [replace, setReplace] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState<DateChoice | null>(null)
  const [settings, setSettings] = useState<PlanSettings>(DEFAULT_PLAN_SETTINGS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const panelId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  useUnfold(panelRef, settingsOpen)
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
    <Sheet onClose={onClose} title="Ny madplan" label="Ny madplan" closeX={false} grows footer={<>
      <button className="btn" onClick={onClose}>Annuller</button>
      <button className="btn primary" disabled={!dates.length} onClick={() => onCreate(dates, sized, [...replace])}>Lav madplan</button>
    </>}>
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
            {c.taken && <span className="strip-dot" aria-hidden />}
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
      <p className="strip-summary sr-only" role="status">
        {dates.length ? `${dinnersText(dates.length)}, ${rangeLabel(dates[0], dates[dates.length - 1])}` : 'Vælg mindst én aften.'}
        {replace.size > 0 && ` ${dinnersText(replace.size)} erstattes.`}
      </p>

      {dates.length > 0 && <DayLimits dates={dates} limitOf={limitOf} onChange={(d, l) => setTapped((t) => ({ ...t, [d]: l }))} />}

      <button className="settings-summary plan-setting create-plan-settings" aria-expanded={settingsOpen} aria-controls={panelId} onClick={() => setSettingsOpen((o) => !o)}>
        <span className="setting-badge"><Sliders /></span>
        <span className="summary-text">Konfigurér madplan <span className="hint">{[settingsSummary(sized), limitsText(sized.limits ?? {}, dates)].filter(Boolean).join(' · ')}</span></span>
        <Down />
      </button>
      <Collapse ref={panelRef} id={panelId} open={settingsOpen}>
        <SettingsFields settings={sized} onChange={setSettings} householdAvoid={household.avoid} householdGroups={household.avoid_groups} />
      </Collapse>

    </Sheet>
  )
}

