import { useEffect, useMemo, useRef, useState } from 'react'
import './recipeForm.css'
import * as api from './api'
import type { Household, OwnRecipe } from './api'
import { Chip, Stepper } from './Controls'
import { IngredientSearch } from './IngredientSearch'
import { ConfirmSheet, Sheet } from './Sheet'
import { Close } from './icons'
import { capitalise } from './text'
import { userMessage } from './errors'
import { latestWriter } from './latestWriter'
import {
  blankLine, emptyForm, isComplete, keepLocalForm, lineState, MEAL_TYPES, OWN_LIMITS, PREP_CHOICES, problems, readLocalForm, sameForm,
  TIME_STEP, TO_TASTE, toForm, toPayload, UNITS, usedLines, type FormLine, type RecipeForm as Form,
} from './ownRecipe'

const SAVE_DELAY_MS = 900

function withTrailing(f: Form): Form {
  const last = f.lines[f.lines.length - 1]
  const lines = !last || last.ingredient || last.request || last.amount.trim() ? [...f.lines, blankLine()] : f.lines
  const steps = f.steps.length === 0 || f.steps[f.steps.length - 1].trim() ? [...f.steps, ''] : f.steps
  return lines === f.lines && steps === f.steps ? f : { ...f, lines, steps }
}

function LineRow({ line, flagged, onChange, onRemove, onAsk, trailing }: {
  line: FormLine
  flagged: boolean
  onChange: (patch: Partial<FormLine>) => void
  onRemove: () => void
  onAsk: (text: string) => void
  trailing: boolean
}) {
  const [picking, setPicking] = useState(false)
  const state = lineState(line)
  const waiting = state === 'pending' || state === 'declined'
  const search = (
    <IngredientSearch label="Ingrediens" searchLabel="Søg ingrediens" selected={[]} max={1} single chips={false} autoFocus={picking}
      placeholder={trailing ? 'Tilføj ingrediens' : 'Søg ingrediens'} search={api.ingredientPick} onRequest={onAsk} slot={trailing} invalid={flagged}
      onToggle={(v) => {
        setPicking(false)
        onChange({ ingredient: v, request: null })
      }}
      onClose={() => setPicking(false)} />
  )
  if (trailing) return <li className={`own-line trailing${flagged ? ' flagged' : ''}`}>{search}</li>
  const amountMissing = flagged && state === 'missing' && Boolean(line.ingredient)
  return (
    <li className={`own-line${waiting ? ' waiting' : ''}${flagged && !amountMissing ? ' flagged' : ''}`}>
      <input className="text-input own-amount" inputMode="decimal" aria-label="Mængde" placeholder="Mængde" value={line.unit === TO_TASTE ? '' : line.amount}
        disabled={line.unit === TO_TASTE} aria-invalid={amountMissing || undefined} maxLength={8} onChange={(e) => onChange({ amount: e.target.value })} />
      <select className="text-input own-unit" aria-label="Enhed" value={line.unit} onChange={(e) => onChange({ unit: e.target.value })}>
        <option value="">stk</option>
        {UNITS.filter((u) => u !== 'stk').map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
      <div className="own-ing">
        {picking || (!line.ingredient && !line.request) ? search : line.ingredient ? (
          <button type="button" className="text-input own-pick" aria-label={`Skift ${line.ingredient}`} onClick={() => setPicking(true)}>{capitalise(line.ingredient)}</button>
        ) : (
          <button type="button" className="text-input own-pick wait" aria-label={`${line.request!.name}, ${state === 'declined' ? 'afvist' : 'afventer'}. Vælg en anden`} onClick={() => setPicking(true)}>
            <span className="own-pick-name">{capitalise(line.request!.name)}</span>
            <span className={`own-tag${state === 'declined' ? ' declined' : ''}`}>{state === 'declined' ? 'Afvist' : 'Afventer'}</span>
          </button>
        )}
      </div>
      <button type="button" className="icon-btn quiet small own-remove" aria-label="Fjern ingrediens" onClick={onRemove}><Close /></button>
    </li>
  )
}

/** The one editor for an own recipe. A draft is kept on the server as it is typed; Gem makes it ready. */
export function RecipeForm({ household, recipe, onClose, onSaved }: {
  household: Household
  recipe: OwnRecipe | null
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const initial = useMemo(() => {
    if (recipe) return toForm(recipe)
    return readLocalForm(localStorage, household.id) ?? emptyForm(household.servings)
  }, [recipe, household])
  const [form, setFormRaw] = useState<Form>(() => withTrailing(initial))
  const [status, setStatus] = useState(recipe?.own_status ?? 'draft')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const saved = useRef<Form>(initial)
  const id = useRef<string | null>(initial.id)
  const draft = status === 'draft'
  const p = problems(form)
  const complete = isComplete(p)
  const touched = !sameForm(form, emptyForm(household.servings))
  const dirty = !sameForm(form, saved.current)

  const setForm = (fn: (f: Form) => Form) => setFormRaw((f) => withTrailing(fn(f)))
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  const setLine = (key: string, patch: Partial<FormLine>) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }))
  const setStep = (i: number, text: string) => setForm((f) => ({ ...f, steps: f.steps.map((s, j) => (j === i ? text : s)) }))

  const writer = useMemo(() => latestWriter(async (f: Form) => {
    const r = await api.saveRecipe(toPayload({ ...f, id: id.current }, false))
    id.current = r.id
    saved.current = { ...f, id: r.id }
    keepLocalForm(localStorage, household.id, null)
  }), [household.id])

  const keepDraft = (f: Form) => {
    keepLocalForm(localStorage, household.id, id.current ? null : f)
    return writer(f).catch(() => keepLocalForm(localStorage, household.id, { ...f, id: id.current }))
  }

  useEffect(() => {
    if (!draft || !dirty || !(form.name.trim() || usedLines(form).length)) return
    if (!id.current) keepLocalForm(localStorage, household.id, form)
    const t = setTimeout(() => keepDraft(form), SAVE_DELAY_MS)
    return () => clearTimeout(t)
  })

  const ask = async (key: string, text: string) => {
    setError(null)
    try {
      if (!id.current || !draft) await writer(form)
      setStatus('draft')
      const req = await api.requestIngredient(text.slice(0, OWN_LIMITS.REQUEST_NAME), id.current)
      setLine(key, { ingredient: null, request: { id: req, name: text, status: 'open' } })
    } catch (e) {
      setError(userMessage(e))
    }
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.saveRecipe(toPayload({ ...form, id: id.current }, true))
      keepLocalForm(localStorage, household.id, null)
      onSaved(r.id)
    } catch (e) {
      setError(userMessage(e))
      setBusy(false)
    }
  }

  const close = () => {
    if (!dirty) return onClose()
    if (draft) {
      keepDraft(form).finally(onClose)
      return
    }
    setLeaving(true)
  }

  const lines = form.lines
  const steps = form.steps
  return (
    <Sheet onClose={close} title={recipe ? 'Redigér opskrift' : 'Ny opskrift'} size="l" className="recipe-form" closeX={false}
      footer={<>
        <button type="button" className="btn" onClick={close}>Annuller</button>
        <button type="button" className="btn primary" disabled={!complete || busy} onClick={save}>Gem</button>
      </>}>
      <div className="field">
        <label className="field-label" htmlFor="own-name">Navn</label>
        <input id="own-name" className="text-input" value={form.name} maxLength={OWN_LIMITS.OWN_NAME} autoComplete="off"
          aria-invalid={(touched && p.name) || undefined} onChange={(e) => set({ name: e.target.value })} />
      </div>

      <div className="field own-row">
        <span className="field-label" id="own-servings">Til</span>
        <Stepper value={form.servings} min={1} max={OWN_LIMITS.OWN_SERVINGS} onChange={(n) => set({ servings: n })} less="Færre personer" more="Flere personer" label="Personer" />
        <span aria-hidden>personer</span>
      </div>

      <div className="field">
        <span className="field-label" id="own-type">Type</span>
        <div className="own-chips" role="group" aria-labelledby="own-type">
          {MEAL_TYPES.map((m) => <Chip key={m.value} className="small" on={form.mealType === m.value} onClick={() => set({ mealType: m.value })}>{m.label}</Chip>)}
        </div>
      </div>

      <div className="field own-times">
        <div className="own-row">
          <span className="field-label">Tid</span>
          <Stepper value={form.active} min={0} max={OWN_LIMITS.OWN_ACTIVE} step={TIME_STEP} onChange={(n) => set({ active: n })} less="Kortere tid" more="Længere tid" label="Tid i minutter" />
          <span aria-hidden>min</span>
        </div>
        <div className="own-row">
          <span className="field-label">Ventetid</span>
          <Stepper value={form.passive} min={0} max={OWN_LIMITS.OWN_PASSIVE} step={TIME_STEP} onChange={(n) => set({ passive: n })} less="Kortere ventetid" more="Længere ventetid" label="Ventetid i minutter" />
          <span aria-hidden>min</span>
        </div>
      </div>

      <div className="field">
        <span className="field-label" id="own-prep">Forberedelse</span>
        <div className="own-chips" role="group" aria-labelledby="own-prep">
          {PREP_CHOICES.map((c) => <Chip key={c.value} className="small" on={form.prep === c.value} onClick={() => set({ prep: c.value })}>{c.label}</Chip>)}
        </div>
        {form.prep > 0 && (
          <input className="text-input own-prep-note" aria-label="Hvad skal forberedes" placeholder="Hvad?" value={form.prepNote}
            maxLength={OWN_LIMITS.OWN_PREP_NOTE} onChange={(e) => set({ prepNote: e.target.value })} />
        )}
      </div>

      <div className="field">
        <h3 className="field-label">Ingredienser</h3>
        <ul className="own-lines">
          {lines.map((l, i) => (
            <LineRow key={l.key} line={l} trailing={i === lines.length - 1}
              flagged={i === lines.length - 1 ? touched && p.noLines : p.lines.has(l.key) && lineState(l) !== 'pending'}
              onChange={(patch) => setLine(l.key, patch)}
              onRemove={() => setForm((f) => ({ ...f, lines: f.lines.filter((x) => x.key !== l.key) }))}
              onAsk={(text) => ask(l.key, text)} />
          ))}
        </ul>
      </div>

      <div className="field">
        <h3 className="field-label">Fremgangsmåde</h3>
        <ol className="own-steps">
          {steps.map((s, i) => {
            const trailing = i === steps.length - 1
            return (
              <li key={i} className={`own-step${trailing ? ' trailing' : ''}${trailing && touched && p.steps ? ' flagged' : ''}`}>
                <span className="own-step-num" aria-hidden>{i + 1}</span>
                <textarea className="text-input" rows={2} value={s} aria-label={`Trin ${i + 1}`} placeholder={trailing ? 'Nyt trin' : undefined} maxLength={OWN_LIMITS.OWN_STEP}
                  onChange={(e) => setStep(i, e.target.value)} />
                {!trailing && <button type="button" className="icon-btn quiet small own-remove" aria-label={`Fjern trin ${i + 1}`}
                  onClick={() => setForm((f) => ({ ...f, steps: f.steps.filter((_, j) => j !== i) }))}><Close /></button>}
              </li>
            )
          })}
        </ol>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {leaving && (
        <ConfirmSheet title="Kassér ændringerne?" action="Kassér" onConfirm={onClose} onClose={() => setLeaving(false)} />
      )}
    </Sheet>
  )
}
