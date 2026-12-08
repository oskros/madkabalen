import { useState } from 'react'
import { listText } from './text'
import { Right, Sliders } from './icons'
import { dietDayKeys, forDiet, type FoodGroup } from './diet'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { InfoTitle } from './InfoTitle'
import { Sheet } from './Sheet'
import { Chip, Stepper } from './Controls'
import './planSettings.css'
import type { PlanSettings } from './types'

const DIET_FIELDS = [
  { key: 'vegDays', label: 'Vegetardage', tiny: 'veg' },
  { key: 'veganDays', label: 'Veganske dage', tiny: 'vegan' },
  { key: 'pescDays', label: 'Pescetardage', tiny: 'pescetar' },
] as const

const INCLUDE_MAX = 6

export function settingsSummary(settings: PlanSettings): string {
  return [
    settings.maxMinutes ? `${settings.maxMinutes} min` : 'ingen grænse',
    ...DIET_FIELDS.filter((f) => settings[f.key] > 0).map((f) => `${settings[f.key]} ${f.tiny}`),
    ...(settings.include.length ? [`bruger ${listText(settings.include)}`] : []),
  ].join(', ')
}

export function SettingsLine({ settings, onOpen }: { settings: PlanSettings; onOpen: () => void }) {
  const label = settingsSummary(settings)
  return (
    <div className="plan-settings">
      <button className="settings-summary" onClick={onOpen} aria-label={`Konfigurér madplan: ${label}`}>
        <Sliders />
        <span className="summary-text">Konfigurér madplan</span>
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
        <span className="field-label">Højst tid pr. aften</span>
        <div className="segmented">
          {[30, 45, 60, null].map((m) => (
            <Chip key={String(m)} on={s.maxMinutes === m} onClick={() => set({ ...s, maxMinutes: m })}>
              {m ? `${m} min` : 'Ingen grænse'}
            </Chip>
          ))}
        </div>
        <p className="hint">Tid i alt, uden forberedelse dagen før.</p>
      </div>

      <div className="field">
        <div className="field-label">
          <InfoTitle id="sides" title="Tilbehør" info="Efter behov: kun til kød eller fisk uden andet til, fx bagt torsk. Hver dag: til alle retter." />
        </div>
        <div className="segmented">
          {([['needed', 'Efter behov'], ['always', 'Hver dag']] as const).map(([v, label]) => (
            <Chip key={v} on={(s.sides ?? 'needed') === v} onClick={() => set({ ...s, sides: v })}>
              {label}
            </Chip>
          ))}
        </div>
      </div>

      {counters.length > 0 && (
        <div className="field">
          <span className="field-label">Kost</span>
          <div className="diet-rows">
            {counters.map((f) => (
              <div className="diet-row" key={f.key}>
                <span>{f.label}</span>
                <Stepper
                  small
                  value={s[f.key]}
                  min={0}
                  max={s[f.key] + s.days - dietTotal}
                  onChange={(n) => set({ ...s, [f.key]: n })}
                  less={`Færre ${f.label.toLowerCase()}`}
                  more={`Flere ${f.label.toLowerCase()}`}
                  label={f.label}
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
        />
        <p className="hint">Hver vare bruges i mindst én ret.</p>
      </div>
    </>
  )
}
