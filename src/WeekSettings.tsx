import { useState } from 'react'
import { avoidCategories, ingredientLabel } from './avoid'
import { Sliders } from './icons'
import { IngredientPicker } from './IngredientPicker'
import { Sheet } from './Sheet'
import type { Settings } from './types'

function short(items: string[]): string {
  const names = items.map((i) => ingredientLabel(i).toLowerCase())
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ')
}

export function SettingsLine({ settings, householdAvoid, onOpen }: { settings: Settings; householdAvoid: string[]; onOpen: () => void }) {
  const avoid = [...householdAvoid, ...settings.avoid.filter((a) => !householdAvoid.includes(a))]
  const facts = [
    ['Dage', String(settings.days)],
    ['Tid pr. aften', settings.maxMinutes ? `Højst ${settings.maxMinutes} min` : 'Ingen grænse'],
    ['Vegetardage', String(settings.vegDays)],
    ...(settings.include.length ? [['Bruger', short(settings.include)]] : []),
    ['Undgår', avoid.length ? short(avoid) : 'Intet'],
  ]
  return (
    <div className="wishes">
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
  return (
    <Sheet onClose={onClose} label={title}>
      <h2>{title}</h2>
      <p className="hint">{hint}</p>

      <div className="field">
        <span className="field-label">Dage</span>
        <div className="stepper">
          <button className="icon-btn" aria-label="Færre dage" onClick={() => set({ ...s, days: Math.max(1, s.days - 1), vegDays: Math.min(s.vegDays, Math.max(1, s.days - 1)) })}>−</button>
          <output>{s.days}</output>
          <button className="icon-btn" aria-label="Flere dage" onClick={() => set({ ...s, days: Math.min(7, s.days + 1) })}>+</button>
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
        <span className="field-label">Vegetardage</span>
        <div className="stepper">
          <button className="icon-btn" aria-label="Færre vegetardage" onClick={() => set({ ...s, vegDays: Math.max(0, s.vegDays - 1) })}>−</button>
          <output>{s.vegDays}</output>
          <button className="icon-btn" aria-label="Flere vegetardage" onClick={() => set({ ...s, vegDays: Math.min(s.days, s.vegDays + 1) })}>+</button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Brug denne uge</span>
        <IngredientPicker
          label="Brug denne uge"
          selected={s.include}
          onChange={(include) => set({ ...s, include })}
          taken={[...s.avoid, ...householdAvoid]}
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
        {householdAvoid.length > 0 && <p className="hint">Familiens fravalg retter du under Familie.</p>}
      </div>

      <div className="actions" style={{ marginTop: 28 }}>
        <button className="btn" onClick={onClose}>Annuller</button>
        <button className="btn primary" onClick={() => onApply(s)}>{applyLabel}</button>
      </div>
    </Sheet>
  )
}
