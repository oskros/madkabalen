import { useState } from 'react'
import { listText } from './text'
import { Right, Sliders } from './icons'
import { dietDayKeys, forDiet, type FoodGroup } from './diet'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { InfoTitle } from './InfoTitle'
import { Sheet } from './Sheet'
import './weekSettings.css'
import type { Settings } from './types'

const dietFields = [
  { key: 'vegDays', label: 'Vegetardage', tiny: 'veg' },
  { key: 'veganDays', label: 'Veganske dage', tiny: 'vegan' },
  { key: 'pescDays', label: 'Pescetardage', tiny: 'pescetar' },
] as const

export function settingsSummary(settings: Settings): string {
  const summary = [
    settings.maxMinutes ? `${settings.maxMinutes} min` : 'ingen grænse',
    ...dietFields.filter((f) => settings[f.key] > 0).map((f) => `${settings[f.key]} ${f.tiny}`),
  ].join(', ')
  return [
    summary,
    ...(settings.include.length ? [`bruger ${listText(settings.include)}`] : []),
  ].join(', ')
}

export function SettingsLine({ settings, onOpen }: { settings: Settings; onOpen: () => void }) {
  const label = settingsSummary(settings)
  return (
    <div className="wishes">
      <button className="settings-summary" onClick={onOpen} aria-label={`Konfigurér madplan: ${label}`}>
        <Sliders />
        <span className="summary-text">Konfigurér madplan</span>
        <Right />
      </button>
      <button className="btn small" onClick={onOpen}><Sliders />Konfigurér madplan</button>
    </div>
  )
}

export function SettingsSheet({ settings, householdAvoid, householdGroups, onClose, onApply, title = 'Konfigurér madplan', hint = 'Beholdte retter byttes ikke.', applyLabel = 'Nye forslag' }: {
  settings: Settings
  householdAvoid: string[]
  householdGroups: FoodGroup[]
  onClose: () => void
  onApply: (s: Settings) => void
  title?: string
  hint?: string
  applyLabel?: string
}) {
  const [s, set] = useState<Settings>(() => ({ ...forDiet(settings, householdGroups), avoid: [] }))
  return (
    <Sheet onClose={onClose} title={title}>
      <p className="hint">{hint}</p>
      <SettingsFields settings={s} onChange={set} householdAvoid={householdAvoid} householdGroups={householdGroups} />
      <div className="actions sheet-actions">
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" onClick={() => onApply(s)}>{applyLabel}</button>
      </div>
    </Sheet>
  )
}

/** `settings.days` is the number of dinners, which caps the diet counts. */
export function SettingsFields({ settings: s, onChange: set, householdAvoid, householdGroups }: {
  settings: Settings; onChange: (s: Settings) => void; householdAvoid: string[]; householdGroups: FoodGroup[]
}) {
  const dietTotal = s.vegDays + s.veganDays + s.pescDays
  const counters = dietFields.filter((f) => dietDayKeys(householdGroups).includes(f.key))
  return (
    <>
      <div className="field">
        <span className="field-label">Højst tid pr. aften</span>
        <div className="segmented">
          {[30, 45, 60, null].map((m) => (
            <button key={String(m)} className={`chip${s.maxMinutes === m ? ' on' : ''}`} aria-pressed={s.maxMinutes === m} onClick={() => set({ ...s, maxMinutes: m })}>
              {m ? `${m} min` : 'Ingen grænse'}
            </button>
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
            <button key={v} className={`chip${(s.sides ?? 'needed') === v ? ' on' : ''}`} aria-pressed={(s.sides ?? 'needed') === v} onClick={() => set({ ...s, sides: v })}>
              {label}
            </button>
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
                <div className="stepper">
                  <button className="icon-btn small" aria-label={`Færre ${f.label.toLowerCase()}`} disabled={s[f.key] <= 0} onClick={() => set({ ...s, [f.key]: s[f.key] - 1 })}>−</button>
                  <output aria-label={f.label}>{s[f.key]}</output>
                  <button className="icon-btn small" aria-label={`Flere ${f.label.toLowerCase()}`} disabled={dietTotal >= s.days} onClick={() => set({ ...s, [f.key]: s[f.key] + 1 })}>+</button>
                </div>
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
          onToggle={(v) => set({ ...s, include: toggled(s.include, v, 6) })}
          taken={householdAvoid}
          max={6}
        />
        <p className="hint">Hver vare bruges i mindst én ret.</p>
      </div>
    </>
  )
}
