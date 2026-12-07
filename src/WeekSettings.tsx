import { useState } from 'react'
import { ingredientLabel } from './avoid'
import { listText } from './text'
import { Right, Sliders } from './icons'
import { IngredientPicker } from './IngredientPicker'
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
    settings.maxMinutes ? `${settings.maxMinutes} min` : 'ingen tidsgrænse',
    ...dietFields.filter((f) => settings[f.key] > 0).map((f) => `${settings[f.key]} ${f.tiny}`),
  ].join(', ')
  return [
    summary,
    ...(settings.include.length ? [`bruger ${listText(settings.include.map((i) => ingredientLabel(i).toLowerCase()))}`] : []),
  ].join(', ')
}

export function SettingsLine({ settings, onOpen }: { settings: Settings; onOpen: () => void }) {
  const label = settingsSummary(settings)
  return (
    <div className="wishes">
      <button className="settings-summary" onClick={onOpen} aria-label={`Ønsker til planen: ${label}`}>
        <Sliders />
        <span className="summary-text">Ønsker til planen</span>
        <Right />
      </button>
      <button className="btn small" onClick={onOpen}><Sliders />Ønsker til planen</button>
    </div>
  )
}

export function SettingsSheet({ settings, householdAvoid, onClose, onApply, title = 'Ønsker til planen', hint = 'Retter du beholder, bliver ikke byttet.', applyLabel = 'Lav nye forslag' }: {
  settings: Settings
  householdAvoid: string[]
  onClose: () => void
  onApply: (s: Settings) => void
  title?: string
  hint?: string
  applyLabel?: string
}) {
  const [s, set] = useState<Settings>(() => ({ ...settings, avoid: [] }))
  return (
    <Sheet onClose={onClose} title={title}>
      <p className="hint">{hint}</p>
      <SettingsFields settings={s} onChange={set} householdAvoid={householdAvoid} />
      <div className="actions sheet-actions">
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" onClick={() => onApply(s)}>{applyLabel}</button>
      </div>
    </Sheet>
  )
}

/** `settings.days` is the number of dinners, which caps the diet counts. */
export function SettingsFields({ settings: s, onChange: set, householdAvoid }: { settings: Settings; onChange: (s: Settings) => void; householdAvoid: string[] }) {
  const dietTotal = s.vegDays + s.veganDays + s.pescDays
  return (
    <>
      <div className="field">
        <span className="field-label">Maks tid pr. aften</span>
        <div className="segmented">
          {[30, 45, 60, null].map((m) => (
            <button key={String(m)} className={`chip${s.maxMinutes === m ? ' on' : ''}`} aria-pressed={s.maxMinutes === m} onClick={() => set({ ...s, maxMinutes: m })}>
              {m ? `${m} min` : 'Ingen grænse'}
            </button>
          ))}
        </div>
        <p className="hint">Kun aktiv tid, ikke ventetid.</p>
      </div>

      <div className="field">
        <div className="field-label">
          <InfoTitle id="sides" title="Tilbehør" info="Efter behov: kun når retten er kød eller fisk uden andet til, fx bagt torsk eller stegt kotelet. Hver dag: til alle retter." />
        </div>
        <div className="segmented">
          {([['needed', 'Efter behov'], ['always', 'Hver dag']] as const).map(([v, label]) => (
            <button key={v} className={`chip${(s.sides ?? 'needed') === v ? ' on' : ''}`} aria-pressed={(s.sides ?? 'needed') === v} onClick={() => set({ ...s, sides: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Kost</span>
        <div className="diet-rows">
          {dietFields.map((f) => (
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

      <div className="field">
        <span className="field-label">Inkluderede ingredienser</span>
        <IngredientPicker
          label="Inkluderede ingredienser"
          selected={s.include}
          onChange={(include) => set({ ...s, include })}
          taken={householdAvoid}
          suggest="season"
          max={6}
        />
        <p className="hint">Hver vare bruges i mindst én ret.</p>
      </div>
    </>
  )
}
