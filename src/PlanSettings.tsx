import { useState } from 'react'
import { capitalise, listText } from './text'
import { Right, Sliders, Warning } from './icons'
import { dietDayKeys, forDiet, type FoodGroup } from './diet'
import { DIET_DAY_WORDS } from '../supabase/functions/_shared/diet'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { Sheet } from './Sheet'
import { Segmented, Stepper } from './Controls'
import './planSettings.css'
import type { PlanSettings } from './types'
import { limitsText } from './settingsSummary'
import { DayLimits } from './DayLimits'
import { limitOn, withLimit } from './planner'

const DIET_FIELDS = Object.values(DIET_DAY_WORDS)

const INCLUDE_MAX = 6

type SummaryPart = { text: string; warn?: string }

/** `unmet`: included ingredients no dish uses; `favHave`: favourites the plan holds. */
function summaryParts(settings: PlanSettings, unmet: string[] = [], favHave?: number): SummaryPart[] {
  const fav = settings.favDays ?? 0
  return [
    ...DIET_FIELDS.filter((f) => settings[f.key] > 0).map((f) => ({ text: `${settings[f.key]} ${(settings[f.key] === 1 ? f.day : f.days).toLowerCase()}` })),
    ...(!fav ? [] : favHave !== undefined && favHave < fav
      ? [{ text: `${favHave} af ${fav} favoritdage`, warn: 'for få favoritter passer' }]
      : [{ text: `${fav} ${fav === 1 ? 'favoritdag' : 'favoritdage'}` }]),
    ...(settings.include.length ? [{ text: `med ${listText(settings.include)}`, warn: unmet.length ? `${listText(unmet)} passer ikke` : undefined }] : []),
    ...(settings.sides === 'always' ? [{ text: 'altid tilbehør' }] : []),
  ]
}

export function settingsSummary(settings: PlanSettings): string {
  return summaryParts(settings).map((p) => p.text).join(', ')
}

export function SettingsLine({ settings, dates, unmet, favHave, onOpen }: { settings: PlanSettings; dates: string[]; unmet?: string[]; favHave?: number; onOpen: () => void }) {
  const parts = summaryParts(settings, unmet, favHave)
  const chosen = parts.map((p) => (p.warn ? `${p.text} (${p.warn})` : p.text)).join(', ')
  const rules = limitsText(settings.limits ?? {}, dates)
  return (
    <div className="plan-settings">
      <button className="settings-summary plan-setting" onClick={onOpen} aria-label={`Konfigurér madplan${chosen ? `: ${chosen}` : ''}${rules ? `. ${capitalise(rules)}` : ''}`}>
        <span className="setting-badge"><Sliders /></span>
        <span className="summary-text">
          {parts.length ? parts.map((p, i) => (
            <span key={i}>{i ? ', ' : ''}{i ? p.text : capitalise(p.text)}{p.warn && <span className="summary-warn" title={p.warn}><Warning /></span>}</span>
          )) : 'Konfigurér madplan'}
          {rules && <span className="summary-rules">{capitalise(rules)}</span>}
        </span>
        <Right />
      </button>
    </div>
  )
}

export function SettingsSheet({ settings, dates, householdAvoid, householdGroups, unmet, onClose, onApply }: {
  settings: PlanSettings
  dates: string[]
  unmet?: string[]
  householdAvoid: string[]
  householdGroups: FoodGroup[]
  onClose: () => void
  onApply: (s: PlanSettings) => void
}) {
  const [s, set] = useState<PlanSettings>(() => ({ ...forDiet(settings, householdGroups), avoid: [] }))
  return (
    <Sheet onClose={onClose} title="Konfigurér madplan" closeX={false} footer={<>
      <button className="btn" onClick={onClose}>Annuller</button>
      <button className="btn primary" onClick={() => onApply(s)}>Opdatér</button>
    </>}>
      {dates.length > 0 && <DayLimits dates={dates} limitOf={(d) => limitOn(s, d)} onChange={(d, l) => set({ ...s, limits: withLimit(s.limits ?? {}, d, l) })} />}
      <SettingsFields settings={s} onChange={set} householdAvoid={householdAvoid} householdGroups={householdGroups} unmet={unmet} />
    </Sheet>
  )
}

/** `settings.days` is the number of dinners, which caps the diet counts. */
export function SettingsFields({ settings: s, onChange: set, householdAvoid, householdGroups, unmet = [] }: {
  settings: PlanSettings; onChange: (s: PlanSettings) => void; householdAvoid: string[]; householdGroups: FoodGroup[]; unmet?: string[]
}) {
  const dietTotal = s.vegDays + s.veganDays + s.pescDays
  const counters = DIET_FIELDS.filter((f) => dietDayKeys(householdGroups).includes(f.key))
  return (
    <>
      <div className="field">
        <span className="field-label">Tilbehør</span>
        <Segmented<'needed' | 'always'> label="Tilbehør" className="wrap" value={s.sides ?? 'needed'} onChange={(v) => set({ ...s, sides: v })}
          options={[{ value: 'needed', label: 'Når retten mangler noget' }, { value: 'always', label: 'Til alle retter' }]} />
      </div>

      <div className="field">
        <span className="field-label">Minimum</span>
        <div className="diet-rows">
          {counters.map((f) => (
            <div className="diet-row" key={f.key}>
              <span>{f.days}</span>
              <Stepper
                small
                value={s[f.key]}
                min={0}
                max={s[f.key] + s.days - dietTotal}
                onChange={(n) => set({ ...s, [f.key]: n })}
                less={`Færre ${f.days.toLowerCase()}`}
                more={`Flere ${f.days.toLowerCase()}`}
                label={f.days}
                zero="intet krav"
              />
            </div>
          ))}
          <div className="diet-row fav-row">
            <span>Favoritdage</span>
            <Stepper
              small
              value={s.favDays ?? 0}
              min={0}
              max={s.days}
              onChange={(n) => set({ ...s, favDays: n })}
              less="Færre favoritdage"
              more="Flere favoritdage"
              label="Favoritdage"
              zero="intet krav"
            />
          </div>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Skal med i ugen</span>
        <IngredientSearch
          label="Skal med i ugen"
          searchLabel="Søg ingrediens, der skal med i ugen"
          selected={s.include}
          onToggle={(v) => set({ ...s, include: toggled(s.include, v, INCLUDE_MAX) })}
          taken={householdAvoid}
          max={INCLUDE_MAX}
          warn={(v) => (unmet.includes(v) ? `${v} passer ikke` : null)}
          fitKeyboard
        />
      </div>
    </>
  )
}
