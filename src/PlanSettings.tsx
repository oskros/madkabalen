import { useState } from 'react'
import { capitalise, listText } from './text'
import { Right, Sliders } from './icons'
import { dietDayKeys, forDiet, type FoodGroup } from './diet'
import { DIET_DAY_WORDS } from '../supabase/functions/_shared/diet'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { InfoTitle } from './InfoTitle'
import { Sheet } from './Sheet'
import { Segmented, Stepper } from './Controls'
import './planSettings.css'
import type { PlanSettings } from './types'
import { limitsText } from './settingsSummary'

const DIET_FIELDS = Object.values(DIET_DAY_WORDS)

const INCLUDE_MAX = 6

export function settingsSummary(settings: PlanSettings): string {
  return [
    ...DIET_FIELDS.filter((f) => settings[f.key] > 0).map((f) => `${settings[f.key]} ${f.tiny}`),
    ...(settings.include.length ? [`bruger ${listText(settings.include)}`] : []),
    ...(settings.sides === 'always' ? ['altid tilbehør'] : []),
  ].join(', ')
}

export function SettingsLine({ settings, dates, onOpen }: { settings: PlanSettings; dates: string[]; onOpen: () => void }) {
  const chosen = settingsSummary(settings)
  const label = chosen || 'Konfigurér madplan'
  const rules = limitsText(settings.limits ?? {}, dates)
  return (
    <div className="plan-settings">
      <button className="settings-summary" onClick={onOpen} aria-label={`Konfigurér madplan${chosen ? `: ${chosen}` : ''}${rules ? `. ${capitalise(rules)}` : ''}`}>
        <Sliders />
        <span className="summary-text">{capitalise(label)}{rules && <span className="summary-rules">{capitalise(rules)}</span>}</span>
        <Right />
      </button>
      <button className="btn small" onClick={onOpen}><Sliders />Konfigurér madplan</button>
    </div>
  )
}

export function SettingsSheet({ settings, householdAvoid, householdGroups, onClose, onApply }: {
  settings: PlanSettings
  householdAvoid: string[]
  householdGroups: FoodGroup[]
  onClose: () => void
  onApply: (s: PlanSettings) => void
}) {
  const [s, set] = useState<PlanSettings>(() => ({ ...forDiet(settings, householdGroups), avoid: [] }))
  return (
    <Sheet onClose={onClose} title="Konfigurér madplan">
      <p className="hint">Kun retter der ikke passer, byttes.</p>
      <SettingsFields settings={s} onChange={set} householdAvoid={householdAvoid} householdGroups={householdGroups} />
      <div className="actions sheet-actions">
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" onClick={() => onApply(s)}>Gem</button>
      </div>
    </Sheet>
  )
}

/** `settings.days` is the number of dinners, which caps the diet counts. */
export function SettingsFields({ settings: s, onChange: set, householdAvoid, householdGroups }: {
  settings: PlanSettings; onChange: (s: PlanSettings) => void; householdAvoid: string[]; householdGroups: FoodGroup[]
}) {
  const dietTotal = s.vegDays + s.veganDays + s.pescDays
  const counters = DIET_FIELDS.filter((f) => dietDayKeys(householdGroups).includes(f.key))
  return (
    <>
      <div className="field">
        <div className="field-label">
          <InfoTitle id="sides" title="Tilbehør" info="Efter behov: når retten mangler fx kartofler eller grønt. Hver dag: til alle retter." />
        </div>
        <Segmented<'needed' | 'always'> label="Tilbehør" value={s.sides ?? 'needed'} onChange={(v) => set({ ...s, sides: v })}
          options={[{ value: 'needed', label: 'Efter behov' }, { value: 'always', label: 'Hver dag' }]} />
      </div>

      {counters.length > 0 && (
        <div className="field">
          <span className="field-label">Kost · minimum</span>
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
          </div>
        </div>
      )}

      <div className="field">
        <span className="field-label">Inkluderede ingredienser</span>
        <IngredientSearch
          label="Inkluderede ingredienser"
          selected={s.include}
          onToggle={(v) => set({ ...s, include: toggled(s.include, v, INCLUDE_MAX) })}
          taken={householdAvoid}
          max={INCLUDE_MAX}
          fitKeyboard
          inline
        />
        <p className="hint">Hver vare bruges i mindst én ret.</p>
      </div>
    </>
  )
}
