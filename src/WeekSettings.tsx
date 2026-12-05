import { useState } from 'react'
import { clampDiet } from '../supabase/functions/chat/diet'
import { avoidCategories, ingredientLabel, listText } from './avoid'
import { Ban, Plus, Right, Sliders } from './icons'
import { IngredientPicker } from './IngredientPicker'
import { Sheet } from './Sheet'
import './weekSettings.css'
import type { Settings } from './types'

function short(items: string[]): string {
  const names = items.map((i) => ingredientLabel(i).toLowerCase())
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ')
}

const dietFields = [
  { key: 'vegDays', label: 'Vegetardage', hint: 'Uden kød og fisk', short: 'vegetar', tiny: 'veg' },
  { key: 'veganDays', label: 'Veganske dage', hint: 'Helt uden animalske varer', short: 'vegansk', tiny: 'vegan' },
  { key: 'pescDays', label: 'Fiskedage', hint: 'Pescetar: fisk eller skaldyr, intet kød', short: 'fisk', tiny: 'fisk' },
] as const

export function dietSummary(s: Settings): string {
  const parts = dietFields.filter((f) => s[f.key] > 0).map((f) => `${s[f.key]} ${f.short}`)
  return parts.length ? listText(parts) : 'Ingen'
}

function dayWord(n: number) {
  return n === 1 ? '1 dag' : `${n} dage`
}

export function SettingsLine({ settings, householdAvoid, onOpen }: { settings: Settings; householdAvoid: string[]; onOpen: () => void }) {
  const avoid = [...householdAvoid, ...settings.avoid.filter((a) => !householdAvoid.includes(a))]
  const facts = [
    ['Dage', String(settings.days)],
    ['Tid pr. aften', settings.maxMinutes ? `Højst ${settings.maxMinutes} min` : 'Ingen grænse'],
    ['Kost', dietSummary(settings)],
    ...(settings.include.length ? [['Bruger', short(settings.include)]] : []),
    ['Undgår', avoid.length ? short(avoid) : 'Intet'],
  ]
  const summary = [
    dayWord(settings.days),
    settings.maxMinutes ? `${settings.maxMinutes} min` : 'ingen tidsgrænse',
    ...dietFields.filter((f) => settings[f.key] > 0).map((f) => `${settings[f.key]} ${f.tiny}`),
  ].join(', ')
  const includeText = settings.include.length === 1 ? '1 ingrediens med' : `${settings.include.length} ingredienser med`
  const weekAvoid = settings.avoid.filter((a) => !householdAvoid.includes(a))
  const avoidText = `${weekAvoid.length} fravalgt`
  const marks = [settings.include.length > 0 && includeText, weekAvoid.length > 0 && avoidText].filter(Boolean)
  return (
    <div className="wishes">
      <button className="settings-summary" onClick={onOpen} aria-label={`Tilpas ugen: ${[summary, ...marks].join(', ')}`}>
        <Sliders />
        <span className="summary-text">{summary}</span>
        {settings.include.length > 0 && <span className="summary-mark" title={includeText}><Plus />{settings.include.length}</span>}
        {weekAvoid.length > 0 && <span className="summary-mark" title={avoidText}><Ban />{weekAvoid.length}</span>}
        <Right />
      </button>
      <button className="btn small" onClick={onOpen}><Sliders />Tilpas ugen</button>
      <dl className="facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function SettingsSheet({ settings, householdAvoid, onClose, onApply, title = 'Ugens ønsker', hint = 'Retter du beholder, bliver ikke byttet.', applyLabel = 'Lav nye forslag' }: {
  settings: Settings
  householdAvoid: string[]
  onClose: () => void
  onApply: (s: Settings) => void
  title?: string
  hint?: string
  applyLabel?: string
}) {
  const [s, set] = useState<Settings>({ ...settings, avoid: settings.avoid.filter((a) => !householdAvoid.includes(a)) })
  const dietTotal = s.vegDays + s.veganDays + s.pescDays
  return (
    <Sheet onClose={onClose} label={title}>
      <h2>{title}</h2>
      <p className="hint">{hint}</p>

      <div className="field">
        <span className="field-label">Dage</span>
        <div className="stepper">
          <button className="icon-btn" aria-label="Færre dage" disabled={s.days <= 1} onClick={() => set({ ...s, ...clampDiet(s, s.days - 1), days: s.days - 1 })}>−</button>
          <output>{s.days}</output>
          <button className="icon-btn" aria-label="Flere dage" disabled={s.days >= 7} onClick={() => set({ ...s, days: s.days + 1 })}>+</button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Tid pr. aften</span>
        <div className="segmented">
          {[30, 45, 60, null].map((m) => (
            <button key={String(m)} className={`chip${s.maxMinutes === m ? ' on' : ''}`} aria-pressed={s.maxMinutes === m} onClick={() => set({ ...s, maxMinutes: m })}>
              {m ? `${m} min` : 'Ingen grænse'}
            </button>
          ))}
        </div>
        <p className="hint">Kun tiden du står ved komfuret. Ovntid tæller ikke.</p>
      </div>

      <div className="field">
        <span className="field-label">Kost</span>
        <div className="diet-rows">
          {dietFields.map((f) => (
            <div className="diet-row" key={f.key}>
              <span>
                {f.label}
                <small>{f.hint}</small>
              </span>
              <div className="stepper">
                <button className="icon-btn small" aria-label={`Færre ${f.label.toLowerCase()}`} disabled={s[f.key] <= 0} onClick={() => set({ ...s, [f.key]: s[f.key] - 1 })}>−</button>
                <output aria-label={f.label}>{s[f.key]}</output>
                <button className="icon-btn small" aria-label={`Flere ${f.label.toLowerCase()}`} disabled={dietTotal >= s.days} onClick={() => set({ ...s, [f.key]: s[f.key] + 1 })}>+</button>
              </div>
            </div>
          ))}
        </div>
        <p className="hint diet-rest">{s.days - dietTotal === 0 ? 'Alle dage har et kostvalg.' : `${dayWord(s.days - dietTotal)} uden krav: kød, fisk eller grønt.`}</p>
      </div>

      <div className="field">
        <span className="field-label">Brug denne uge</span>
        <IngredientPicker
          label="Brug denne uge"
          selected={s.include}
          onChange={(include) => set({ ...s, include })}
          taken={[...s.avoid, ...householdAvoid]}
          suggest="season"
          max={6}
        />
        <p className="hint">Mindst én ret i ugen bruger hver af dem.</p>
      </div>

      <div className="field">
        <span className="field-label">Undgå</span>
        <IngredientPicker
          label="Undgå"
          selected={s.avoid}
          onChange={(avoid) => set({ ...s, avoid })}
          fixed={householdAvoid}
          fixedNote="Familie"
          quick={avoidCategories}
          taken={s.include}
          max={20}
        />
        {householdAvoid.length > 0 && <p className="hint">Familiens fravalg retter du under Indstillinger.</p>}
      </div>

      <div className="actions" style={{ marginTop: 28 }}>
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" onClick={() => onApply(s)}>{applyLabel}</button>
      </div>
    </Sheet>
  )
}
