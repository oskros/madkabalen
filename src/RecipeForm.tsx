import { useEffect, useMemo, useRef, useState } from 'react'
import './recipeForm.css'
import * as api from './api'
import type { Household, OwnRecipe } from './api'
import { Chip, Stepper } from './Controls'
import { IngredientSearch } from './IngredientSearch'
import { ConfirmSheet, Sheet } from './Sheet'
import { Close, Plus } from './icons'
import { capitalise } from './text'
import { userMessage } from './errors'
import { latestWriter } from './latestWriter'
import { reducedMotion } from './media'
import {
  blankLine, emptyForm, keepLocalForm, lineState, MEAL_TYPES, OWN_LIMITS, PREP_CHOICES, problems, sameForm,
  STEPS_MIN_CHARS, TIME_STEP, TO_TASTE, toForm, toPayload, UNITS, usedLines, usedSteps, type FormLine, type RecipeForm as Form,
} from './ownRecipe'

const SAVE_DELAY_MS = 900

/** A form to reopen after Fortryd: what was typed, and the state Annuller goes back to (null for a new recipe). */
export type FormSeed = { form: Form; base: Form | null }

/** What Annuller leaves behind: the toast text, the form to reopen, and the server step that runs once the undo has passed. */
export type Discard = { text: string; seed: FormSeed; recipe: OwnRecipe | null; id: () => string | null; commit: () => Promise<void> }

function withTrailing(f: Form): Form {
  const last = f.lines[f.lines.length - 1]
  const room = f.lines.length < OWN_LIMITS.OWN_LINES
  const lines = room && (!last || last.ingredient || last.request || last.amount.trim()) ? [...f.lines, blankLine()] : f.lines
  const steps = f.steps.length === 0 ? [''] : f.steps
  return lines === f.lines && steps === f.steps ? f : { ...f, lines, steps }
}

const scrollTo = (el: Element | null | undefined) => el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' })
const nameOf = (l: FormLine) => l.ingredient ?? l.request?.name ?? ''

function LineRow({ line, trailing, flagged, amountFlagged, focusAmount, onChange, onRemove, onAsk }: {
  line: FormLine
  trailing: boolean
  flagged: boolean
  amountFlagged: boolean
  focusAmount: boolean
  onChange: (patch: Partial<FormLine>) => void
  onRemove: () => void
  onAsk: (text: string) => void
}) {
  const [picking, setPicking] = useState(false)
  const amount = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focusAmount) amount.current?.focus({ preventScroll: true })
  }, [focusAmount])
  const state = lineState(line)
  const toTaste = line.unit === TO_TASTE
  if (trailing || picking || (!line.ingredient && !line.request)) {
    return (
      <li className="own-line finding">
        <IngredientSearch label="Ingrediens" searchLabel={trailing ? 'Tilføj ingrediens' : `Skift ${nameOf(line) || 'ingrediens'}`}
          selected={[]} max={1} single chips={false} fitKeyboard autoFocus={picking}
          placeholder={trailing ? 'Tilføj ingrediens' : 'Søg ingrediens'} search={api.ingredientPick} onRequest={onAsk} slot={trailing} invalid={flagged}
          onToggle={(v) => {
            setPicking(false)
            onChange({ ingredient: v, request: null })
          }}
          onClose={() => setPicking(false)} />
      </li>
    )
  }
  return (
    <li className={`own-line${line.ingredient ? '' : ' waiting'}`}>
      <div className={`own-qty${toTaste ? ' to-taste' : ''}${amountFlagged ? ' flagged' : ''}`}>
        {!toTaste && (
          <input ref={amount} className="own-amount" inputMode="decimal" aria-label={`Mængde ${nameOf(line)}`} value={line.amount}
            aria-invalid={amountFlagged || undefined} maxLength={8} enterKeyHint="done" onChange={(e) => onChange({ amount: e.target.value })} />
        )}
        <select className="own-unit" aria-label={`Enhed ${nameOf(line)}`} value={line.unit} onChange={(e) => onChange({ unit: e.target.value })}>
          <option value="">stk</option>
          {UNITS.filter((u) => u !== 'stk').map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      {line.ingredient ? (
        <button type="button" className="text-input own-pick" aria-label={`Skift ${line.ingredient}`} onClick={() => setPicking(true)}>
          <span className="own-pick-name">{capitalise(line.ingredient)}</span>
        </button>
      ) : (
        <button type="button" className={`text-input own-pick wait${flagged ? ' flagged' : ''}`} aria-label={`${nameOf(line)}, ${state === 'declined' ? 'afvist' : 'afventer'}. Vælg en anden`}
          onClick={() => setPicking(true)}>
          <span className="own-pick-name">{capitalise(nameOf(line))}</span>
          <span className={`own-tag${state === 'declined' ? ' declined' : ''}`}>{state === 'declined' ? 'Afvist' : 'Afventer'}</span>
        </button>
      )}
      <button type="button" className="icon-btn quiet small own-remove" aria-label={`Fjern ${nameOf(line) || 'ingrediens'}`} onClick={onRemove}><Close /></button>
    </li>
  )
}

/**
 * The one editor for an own recipe. A draft is kept on the server as it is typed, so leaving by back keeps it as a Kladde.
 * Annuller throws away what changed since the last fixed point: opening an existing recipe, or sending an ingredient request,
 * which ties the recipe to the owner's queue. A new recipe with no fixed point is deleted.
 */
export function RecipeForm({ household, recipe, seed, onClose, onSaved, onDiscard }: {
  household: Household
  recipe: OwnRecipe | null
  seed?: FormSeed
  onClose: () => void
  onSaved: (id: string) => void
  onDiscard: (d: Discard) => void
}) {
  const empty = useMemo(() => emptyForm(household.servings), [household.servings])
  const [initial] = useState(() => seed?.form ?? (recipe ? toForm(recipe) : empty))
  const [form, setFormRaw] = useState<Form>(() => withTrailing(initial))
  const [status, setStatus] = useState(recipe?.own_status ?? 'draft')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [focusLine, setFocusLine] = useState<string | null>(null)
  const [focusStep, setFocusStep] = useState<number | null>(null)
  const base = useRef<Form | null>(seed ? seed.base : recipe ? toForm(recipe) : null)
  const saved = useRef<Form>(seed ? (seed.base ?? empty) : initial)
  const id = useRef<string | null>(initial.id)
  const latest = useRef(form)
  latest.current = form
  const inflight = useRef<Promise<unknown>>(Promise.resolve())
  const timer = useRef<number | undefined>(undefined)
  const done = useRef(false)
  const saving = useRef(false)
  const scroll = useRef<HTMLDivElement>(null)
  const draft = status === 'draft'
  const p = problems(form)
  const dirty = !sameForm(form, saved.current)
  const worth = Boolean(form.name.trim() || usedLines(form).length || usedSteps(form).length)
  const changed = base.current ? !sameForm(form, base.current) : !sameForm(form, empty)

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
    const run = writer(f).catch(() => {
      if (!done.current || saving.current) return
      keepLocalForm(localStorage, household.id, { ...f, id: id.current })
    })
    inflight.current = run
    return run
  }

  useEffect(() => {
    if (done.current || saving.current || !draft || !dirty || !worth) return
    if (!id.current) keepLocalForm(localStorage, household.id, form)
    timer.current = window.setTimeout(() => keepDraft(form), SAVE_DELAY_MS)
    return () => clearTimeout(timer.current)
  })

  useEffect(() => {
    if (focusStep === null) return
    scroll.current?.querySelectorAll<HTMLTextAreaElement>('.own-step textarea')[focusStep]?.focus()
    setFocusStep(null)
  }, [focusStep])

  const ask = async (key: string, text: string) => {
    setError(null)
    try {
      if (!id.current || !draft) {
        clearTimeout(timer.current)
        await inflight.current
        await writer(latest.current)
      }
      setStatus('draft')
      const req = await api.requestIngredient(text.slice(0, OWN_LIMITS.REQUEST_NAME), id.current)
      const next = withTrailing({ ...latest.current, lines: latest.current.lines.map((l) => (l.key === key ? { ...l, ingredient: null, request: { id: req, name: text, status: 'open' as const } } : l)) })
      setFormRaw(next)
      base.current = next
      keepDraft(next)
      setFocusLine(key)
    } catch (e) {
      setError(userMessage(e))
    }
  }

  const save = async () => {
    if (done.current || saving.current) return
    const waitingOnly = [...p.lines].every((k) => lineState(form.lines.find((l) => l.key === k)!) === 'pending')
    if (p.name || p.type || p.noLines || p.steps || !waitingOnly) {
      setChecked(true)
      requestAnimationFrame(() => scrollTo(scroll.current?.querySelector('[aria-invalid="true"], .flagged')))
      return
    }
    const ready = p.lines.size === 0
    saving.current = true
    setBusy(true)
    setError(null)
    clearTimeout(timer.current)
    try {
      await inflight.current
      const r = await api.saveRecipe(toPayload({ ...form, id: id.current }, ready))
      done.current = true
      keepLocalForm(localStorage, household.id, null)
      if (ready) onSaved(r.id)
      else onClose()
    } catch (e) {
      saving.current = false
      setError(userMessage(e))
      setBusy(false)
    }
  }

  const discard = () => {
    if (done.current || saving.current) return
    done.current = true
    clearTimeout(timer.current)
    if (!changed && !(base.current === null && id.current)) return onClose()
    const back = base.current
    const flushed = inflight.current
    const wasDraft = draft
    if (!back) keepLocalForm(localStorage, household.id, null)
    onDiscard({
      text: back ? 'Ændringer kasseret.' : 'Opskrift kasseret.',
      seed: { form: { ...form, id: id.current }, base: back },
      recipe,
      id: () => id.current,
      commit: async () => {
        await flushed
        try {
          if (!back) {
            if (id.current) await api.deleteRecipe(id.current)
          } else if (wasDraft && !sameForm(saved.current, back)) {
            await api.saveRecipe(toPayload({ ...back, id: id.current }, false))
          }
        } catch {
          return
        }
      },
    })
  }

  const leave = () => {
    if (done.current || saving.current) return
    if (draft) {
      done.current = true
      clearTimeout(timer.current)
      if (!base.current && !worth) {
        keepLocalForm(localStorage, household.id, null)
        const gone = id.current ? inflight.current.then(() => (id.current ? api.deleteRecipe(id.current) : undefined)).catch(() => {}) : Promise.resolve()
        gone.finally(onClose)
        return
      }
      if (dirty && (worth || id.current)) keepDraft(form).finally(onClose)
      else onClose()
      return
    }
    if (changed) return setLeaving(true)
    done.current = true
    onClose()
  }

  const addStep = () => {
    const last = form.steps.length - 1
    if (!form.steps[last]?.trim()) return setFocusStep(last)
    setForm((f) => ({ ...f, steps: [...f.steps, ''] }))
    setFocusStep(last + 1)
  }

  const lines = form.lines
  const steps = form.steps
  const stepsText = usedSteps(form).length > 0
  const stepsFlagged = checked && p.steps
  const linesFlagged = [...p.lines].some((k) => lineState(lines.find((l) => l.key === k)!) !== 'pending')
  const cue = [p.name && 'navn', (p.noLines || linesFlagged) && 'ingredienser', p.steps && 'fremgangsmåde'].filter(Boolean).join(', ')
  return (
    <Sheet onClose={leave} title={recipe ? 'Redigér opskrift' : 'Ny opskrift'} size="full" className="recipe-form" closeX={false}
      footer={<div className="own-foot">
        {error && <p className="error own-error" role="alert">{error}</p>}
        <div className="own-foot-row">
          <button type="button" className="btn" onClick={discard}>Annuller</button>
          <button type="button" className="btn primary" aria-busy={busy || undefined} onClick={save}>Gem</button>
        </div>
      </div>}>
      <div ref={scroll} className="own-form">
        <div className="field">
          <label className="field-label" htmlFor="own-name">Navn</label>
          <input id="own-name" className="text-input" value={form.name} maxLength={OWN_LIMITS.OWN_NAME} autoComplete="off" enterKeyHint="done"
            aria-invalid={(checked && p.name) || undefined} onChange={(e) => set({ name: e.target.value })} />
        </div>

        <div className="field own-row">
          <span className="field-label" id="own-servings">Personer</span>
          <Stepper value={form.servings} min={1} max={OWN_LIMITS.OWN_SERVINGS} onChange={(n) => set({ servings: n })} less="Færre personer" more="Flere personer" label="Personer" />
        </div>

        <div className="field">
          <span className="field-label" id="own-type">Type</span>
          <div className={`own-chips${checked && p.type ? ' flagged' : ''}`} role="group" aria-labelledby="own-type">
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
            {lines.map((l, i) => {
              const trailing = i === lines.length - 1 && !l.ingredient && !l.request && !l.amount.trim()
              const state = lineState(l)
              const bad = checked && p.lines.has(l.key) && state !== 'pending'
              return (
                <LineRow key={l.key} line={l} trailing={trailing} focusAmount={focusLine === l.key}
                  flagged={trailing ? checked && p.noLines : bad && !(state === 'missing' && l.ingredient)}
                  amountFlagged={bad && state === 'missing' && Boolean(l.ingredient)}
                  onChange={(patch) => {
                    setLine(l.key, patch)
                    if (patch.ingredient) setFocusLine(l.key)
                  }}
                  onRemove={() => setForm((f) => ({ ...f, lines: f.lines.filter((x) => x.key !== l.key) }))}
                  onAsk={(text) => ask(l.key, text)} />
              )
            })}
          </ul>
        </div>

        <div className="field">
          <h3 className="field-label">Fremgangsmåde</h3>
          <ol className="own-steps">
            {steps.map((s, i) => {
              const bad = stepsFlagged && (!stepsText || Boolean(s.trim()))
              return (
                <li key={i} className="own-step">
                  <span className="own-step-num" aria-hidden>{i + 1}</span>
                  <textarea className="text-input" rows={2} value={s} aria-label={`Trin ${i + 1}`} maxLength={OWN_LIMITS.OWN_STEP}
                    aria-invalid={bad || undefined} onChange={(e) => setStep(i, e.target.value)} />
                  {steps.length === 1 && !s ? <span aria-hidden /> : (
                    <button type="button" className="icon-btn quiet small own-remove" aria-label={`Fjern trin ${i + 1}`}
                      onClick={() => setForm((f) => ({ ...f, steps: f.steps.length > 1 ? f.steps.filter((_, j) => j !== i) : [''] }))}><Close /></button>
                  )}
                </li>
              )
            })}
          </ol>
          {stepsFlagged && stepsText && <p className="own-cue">Mindst {STEPS_MIN_CHARS} tegn i alt.</p>}
          {steps.length < OWN_LIMITS.OWN_STEPS && (
            <button type="button" className="link-btn with-icon own-add-step" onClick={addStep}><Plus />Tilføj trin</button>
          )}
        </div>

        <p className="own-sr" role="status">{checked && cue ? `Mangler ${cue}.` : ''}</p>
      </div>
      {leaving && (
        <ConfirmSheet title="Kassér ændringerne?" action="Kassér" onConfirm={() => {
          done.current = true
          onClose()
        }} onClose={() => setLeaving(false)} />
      )}
    </Sheet>
  )
}
