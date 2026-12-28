import { useState, type ReactNode } from 'react'
import { ALLERGIES, toggleAllergy, umbrellaLabel, type Allergy } from './allergies'
import { Chip } from './Controls'
import { coveredBy, dietBase, FOOD_GROUPS, GROUP_BREAKS, isExtra, optionalIn, PRESET_NOTE, presets, toggleGroup, withDiet, type FoodGroup } from './diet'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { AVOID_MAX } from '../supabase/functions/chat/context'
import { Check, Close, Down, Lock, Plus, Right } from './icons'
import './dietFields.css'

/** A row that shows its value and opens its choices below it; `fixed` when there is nothing to choose. */
export function Fold({ id, label, value, unfolded, fixed, children }: { id: string; label: string; value: string; unfolded?: boolean; fixed?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (unfolded) return <div className="diet-panel" role="group" aria-label={label}>{children}</div>
  if (fixed) {
    return (
      <div className="row diet-fold diet-fixed">
        <span>{label}</span>
        <span className="row-end"><span className="diet-value">{value}</span></span>
      </div>
    )
  }
  return (
    <>
      <button type="button" className="row row-link diet-fold" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((o) => !o)}>
        <span>{label}</span>
        <span className="row-end"><span className="diet-value">{value}</span>{open ? <Down /> : <Right />}</span>
      </button>
      {open && <div className="diet-panel" id={`${id}-panel`} role="group" aria-label={label}>{children}</div>}
    </>
  )
}

export function RadioList<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: { value: T; label: string; note?: string | null }[]; onChange: (value: T) => void }) {
  return (
    <div className="diet-options">
      {options.map((o) => (
        <label key={o.value} className={`diet-option${value === o.value ? ' on' : ''}`}>
          <input type="radio" className="diet-input" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span className="diet-box" aria-hidden="true">{value === o.value && <Check />}</span>
          <span>{o.label}{o.note && <small className="row-sub">{o.note}</small>}</span>
        </label>
      ))}
    </div>
  )
}

function DietCheck({ label, on, onToggle, coveredBy, defaultOf }: { label: string; on: boolean; onToggle: () => void; coveredBy?: string; defaultOf?: string }) {
  const note = coveredBy ?? defaultOf
  return (
    <label className={`diet-check${coveredBy ? ' covered' : defaultOf ? ' preset' : ''}${!coveredBy && on ? ' on' : ''}`}>
      <input type="checkbox" className="diet-input" checked={on} disabled={!!coveredBy} onChange={onToggle} />
      <span className="diet-box" aria-hidden="true">{coveredBy ? <Lock /> : on && <Close />}</span>
      <span>{label}{note && <small className="row-sub"><span className="diet-sr">{coveredBy ? 'Dækket af ' : 'Valgfri i '}</span>{note}</small>}</span>
    </label>
  )
}

/** More picks than this show as a count, so the summary stays on the row's line. */
const SUMMARY_NAMES_MAX = 2

const pickedText = (labels: string[], none: string) =>
  !labels.length ? none : labels.length > SUMMARY_NAMES_MAX ? `${labels.length} valgt` : labels.join(', ')

/** Kost and Spiser ikke in one card: the diet's food groups and the words to leave out. */
export function DietPicker({ id = 'diet', groups, avoid, onGroups, onAvoid, searchLabel, unfolded, children }: {
  id?: string
  children?: ReactNode
  groups: FoodGroup[]
  avoid: string[]
  onGroups: (groups: FoodGroup[]) => unknown
  onAvoid: (avoid: string[]) => unknown
  searchLabel: string
  unfolded?: boolean
}) {
  const [searching, setSearching] = useState(false)
  const base = dietBase(groups)
  const toggleAvoid = (v: string) => onAvoid(toggled(avoid, v, AVOID_MAX))
  const baseLabel = presets.find((p) => p.value === base)!.label
  const extras = [...FOOD_GROUPS.filter((g) => isExtra(groups, base, g.value)).map((g) => g.label), ...avoid.map(umbrellaLabel)]
  return (
    <div className={`group group-search diet${unfolded ? ' group-pad' : ''}`}>
      <Fold id={`${id}-kost`} label="Kost" value={baseLabel} unfolded={unfolded}>
        <RadioList name={`${id}-kost`} value={base} onChange={(p) => onGroups(withDiet(groups, p))}
          options={presets.map((p) => ({ value: p.value, label: p.label, note: PRESET_NOTE[p.value] }))} />
      </Fold>
      <Fold id={`${id}-skip`} label="Spiser ikke" value={pickedText(extras, 'Intet ekstra')} unfolded={unfolded}>
        <div className="diet-checks">
          {FOOD_GROUPS.map((g) => (
            <DietCheck key={g.value} label={GROUP_BREAKS[g.value] ?? g.label} on={groups.includes(g.value)} onToggle={() => onGroups(toggleGroup(groups, g.value))}
              coveredBy={coveredBy(base, g.value) ? baseLabel : undefined} defaultOf={optionalIn(base, g.value) ? baseLabel : undefined} />
          ))}
        </div>
        <div className="diet-chips">
          {avoid.map((v) => (
            <Chip type="button" key={v} className="exclude small" on onClick={() => toggleAvoid(v)}>{umbrellaLabel(v)}</Chip>
          ))}
          {!searching && (
            <button type="button" className="chip small with-icon" onClick={() => setSearching(true)} disabled={avoid.length >= AVOID_MAX}>
              <Plus />
              Ingrediens
            </button>
          )}
        </div>
        {searching && (
          <IngredientSearch label="Spiser ikke" searchLabel={searchLabel} selected={avoid} onToggle={toggleAvoid} max={AVOID_MAX}
            umbrellas fitKeyboard exclude chips={false} autoFocus onClose={() => setSearching(false)} />
        )}
      </Fold>
      {children}
    </div>
  )
}

export function AllergyFold({ id = 'diet', allergies, onChange, unfolded }: { id?: string; allergies: Allergy[]; onChange: (allergies: Allergy[]) => unknown; unfolded?: boolean }) {
  return (
    <Fold id={`${id}-allergies`} label="Allergier" value={pickedText(ALLERGIES.filter((a) => allergies.includes(a.value)).map((a) => a.label), 'Ingen')} unfolded={unfolded}>
      <div className="diet-checks">
        {ALLERGIES.map((a) => (
          <DietCheck key={a.value} label={a.label} on={allergies.includes(a.value)} onToggle={() => onChange(toggleAllergy(allergies, a.value))} />
        ))}
      </div>
    </Fold>
  )
}

export function AllergyPicker({ id = 'diet', allergies, onChange, unfolded }: { id?: string; allergies: Allergy[]; onChange: (allergies: Allergy[]) => unknown; unfolded?: boolean }) {
  return (
    <div className={`group diet${unfolded ? ' group-pad' : ''}`}>
      <AllergyFold id={id} allergies={allergies} onChange={onChange} unfolded={unfolded} />
    </div>
  )
}
