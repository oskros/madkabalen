import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import './recipeForm.css'
import * as api from './api'
import type { Household, OwnRecipe } from './api'
import { Chip, Stepper } from './Controls'
import { IngredientSearch } from './IngredientSearch'
import { ConfirmSheet, Sheet } from './Sheet'
import { Close, Down, Plus, Trash, Up } from './icons'
import { MenuItem, MoreMenu } from './MoreMenu'
import { PhotoField } from './OwnPhoto'
import { PageView } from './PageView'
import { accept, openDoubts, type Doubt, type LineMark, type Mark } from './fromPhoto'
import { takeImport, type ImportSession } from './importStash'
import { ingredientLabel, useIngredientNames } from './ingredientNames'
import { latestWriter } from './latestWriter'
import { reducedMotion } from './media'
import { dropRow, startsRun, stepRow, type Sectioned } from './rowOrder'
import { useRowDrag } from './useRowDrag'
import {
  blankLine, COMMON_MEAL_TYPES, emptyForm, isCommonMealType, keepLocalForm, lineState, MEAL_TYPES, NEW_SERVINGS, newStep, OWN_LIMITS, ownMessage, parseAmount, PREP_CHOICES, problems,
  sameForm, TIME_STEP, TO_TASTE, toForm, toPayload, UNITS, usedLines, usedSteps, type FormLine, type MealType, type RecipeForm as Form,
} from './ownRecipe'

const SAVE_DELAY_MS = 900

/** A form to reopen after Fortryd: what was typed, and the state Annuller goes back to (null for a new recipe). */
export type FormSeed = { form: Form; base: Form | null }

/** What Annuller leaves behind: the toast text, the form to reopen, and the server step that runs once the undo has passed. */
export type Discard = { text: string; seed: FormSeed; recipe: OwnRecipe | null; id: () => string | null; commit: () => Promise<void> }

function withTrailing(f: Form): Form {
  const last = f.lines[f.lines.length - 1]
  const room = f.lines.length < OWN_LIMITS.OWN_LINES
  const lines = room && (!last || last.ingredient || last.request || last.written || last.amount.trim()) ? [...f.lines, blankLine(last?.group ?? null)] : f.lines
  const steps = f.steps.length === 0 ? [newStep()] : f.steps
  return lines === f.lines && steps === f.steps ? f : { ...f, lines, steps }
}

const scrollTo = (el: Element | null | undefined) => el?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' })
const nameOf = (l: FormLine) => l.ingredient ?? l.request?.name ?? ''
const hasAmount = (l: FormLine) => l.unit === TO_TASTE || parseAmount(l.amount) !== null
/** A line waiting on the owner can wait, as long as its amount is filled in. */
const waits = (l: FormLine) => lineState(l) === 'pending' && hasAmount(l)

function FieldError({ id, text }: { id: string; text: string | false }) {
  return text ? <p id={id} className="own-field-error">{text}</p> : null
}

/** Words read from the page the model was unsure of, still in the text: one tap takes its other reading, Behold keeps it. */
function Doubts({ doubts, onAccept, onKeep }: { doubts: Doubt[]; onAccept: (d: Doubt) => void; onKeep: (d: Doubt) => void }) {
  if (doubts.length === 0) return null
  return (
    <ul className="own-doubts" aria-label="Usikre ord">
      {doubts.map((d) => (
        <li key={d.word} className="own-doubt">
          <mark>{d.word}</mark>
          {d.alternative && <button type="button" className="chip small" aria-label={`Ret ${d.word} til ${d.alternative}`} onClick={() => onAccept(d)}>{d.alternative}</button>}
          <button type="button" className="link-btn small" aria-label={`Behold ${d.word}`} onClick={() => onKeep(d)}>Behold</button>
        </li>
      ))}
    </ul>
  )
}

/** The text with the words still in doubt marked. */
function Marked({ text, doubts }: { text: string; doubts: Doubt[] }) {
  const words = doubts.map((d) => d.word).filter(Boolean)
  if (words.length === 0) return <>{text}</>
  const out: (string | { mark: string })[] = []
  let rest = text
  while (rest) {
    const hits = words.map((w) => ({ w, at: rest.indexOf(w) })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at)
    if (hits.length === 0) {
      out.push(rest)
      break
    }
    const { w, at } = hits[0]
    if (at > 0) out.push(rest.slice(0, at))
    out.push({ mark: w })
    rest = rest.slice(at + w.length)
  }
  return <>{out.map((x, i) => (typeof x === 'string' ? x : <mark key={i}>{x.mark}</mark>))}</>
}

function Guess({ on }: { on: boolean }) {
  return on ? <span className="own-tag own-guess">Gæt</span> : null
}

function TypeChips({ value, flagged, onPick }: { value: MealType | null; flagged: boolean; onPick: (t: MealType) => void }) {
  const [more, setMore] = useState(false)
  const group = useRef<HTMLDivElement>(null)
  const all = more || !isCommonMealType(value)
  return (
    <div ref={group} className={`own-chips${flagged ? ' flagged' : ''}`} role="group" aria-labelledby="own-type"
      aria-describedby={flagged ? 'own-type-error' : undefined}>
      {(all ? MEAL_TYPES : MEAL_TYPES.slice(0, COMMON_MEAL_TYPES)).map((m) => (
        <Chip key={m.value} className="small" on={value === m.value} onClick={() => onPick(m.value)}>{m.label}</Chip>
      ))}
      {!all && (
        <button type="button" className="chip small with-icon" aria-expanded={false} onClick={() => {
          setMore(true)
          requestAnimationFrame(() => (group.current?.children[COMMON_MEAL_TYPES] as HTMLElement | undefined)?.focus())
        }}><Down />Flere</button>
      )}
    </div>
  )
}

function Heading({ id, value, label, onChange, onRemove }: { id: string; value: string; label: string; onChange: (v: string) => void; onRemove: () => void }) {
  return (
    <li className="own-heading" data-head>
      <input className="text-input" data-heading={id} value={value} placeholder="Afsnit, fx Dej" aria-label={label} maxLength={OWN_LIMITS.OWN_SECTION}
        autoComplete="off" enterKeyHint="done" onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="icon-btn quiet small own-remove" aria-label={`Fjern afsnit ${value}`.trim()} onClick={onRemove}><Close /></button>
    </li>
  )
}

/** The keys of the run of rows that share a section with row i. */
function runOf<T extends { key: string; group: string | null }>(xs: T[], i: number): Set<string> {
  const out = new Set<string>()
  for (let j = i; j < xs.length && xs[j].group === xs[i].group; j++) out.add(xs[j].key)
  return out
}

/** Gives the rows a section: all of them when none has one yet, else a new one from the last row on. */
function addSection<T extends { key: string; group: string | null }>(xs: T[], from: string): T[] {
  if (!xs.some((x) => x.group !== null)) return xs.map((x) => ({ ...x, group: '' }))
  return xs.map((x) => (x.key === from ? { ...x, group: '' } : x))
}

/** Taking a heading away puts its rows in the section above. */
function dropSection<T extends { key: string; group: string | null }>(xs: T[], i: number): T[] {
  const run = runOf(xs, i)
  const above = i > 0 ? xs[i - 1].group : null
  return xs.map((x) => (run.has(x.key) ? { ...x, group: above } : x))
}

function renameSection<T extends { key: string; group: string | null }>(xs: T[], i: number, name: string): T[] {
  const run = runOf(xs, i)
  return xs.map((x) => (run.has(x.key) ? { ...x, group: name } : x))
}

/** The grip of a row: drag it to move the row, or tap it for Flyt op, Flyt ned and Fjern. */
function RowMenu({ label, canMove, onMove, onRemove }: { label: string; canMove: (dir: -1 | 1) => boolean; onMove: (dir: -1 | 1) => void; onRemove: () => void }) {
  const [can, setCan] = useState({ up: true, down: true })
  return (
    <MoreMenu grip label={label} className="own-grip" onOpen={() => setCan({ up: canMove(-1), down: canMove(1) })}>
      <MenuItem icon={<Up />} disabled={!can.up} onClick={() => onMove(-1)}>Flyt op</MenuItem>
      <MenuItem icon={<Down />} disabled={!can.down} onClick={() => onMove(1)}>Flyt ned</MenuItem>
      <MenuItem icon={<Close />} danger onClick={onRemove}>Fjern</MenuItem>
    </MoreMenu>
  )
}

type Review = {
  page: ImportSession['page']
  name: Mark
  lines: Map<string, LineMark>
  steps: Map<string, Mark>
  guess: { type: boolean; times: boolean; prep: boolean }
  kept: Set<string>
}

function reviewOf(s: ImportSession | null, f: Form): Review | null {
  if (!s) return null
  const lines = s.review.lines.length === f.lines.length ? new Map(f.lines.map((l, n) => [l.key, s.review.lines[n]])) : new Map<string, LineMark>()
  const steps = s.review.steps.length === f.steps.length ? new Map(f.steps.map((x, n) => [x.key, s.review.steps[n]])) : new Map<string, Mark>()
  return { page: s.page, name: s.review.name, lines, steps, guess: { type: true, times: true, prep: true }, kept: new Set() }
}

function LineRow({ line, trailing, flagged, amountFlagged, problem, focusAmount, mark, doubts, onChange, onRemove, canMove, onMove, onAsk, onNext, onAccept, onKeep }: {
  line: FormLine
  mark?: LineMark
  doubts: Doubt[]
  onAccept: (d: Doubt) => void
  onKeep: (d: Doubt) => void
  problem: string | false
  trailing: boolean
  flagged: boolean
  amountFlagged: boolean
  focusAmount: boolean
  onChange: (patch: Partial<FormLine>) => void
  onRemove: () => void
  canMove: (dir: -1 | 1) => boolean
  onMove: (dir: -1 | 1) => void
  onAsk: (text: string) => void
  onNext: () => void
}) {
  useIngredientNames()
  const [picking, setPicking] = useState(false)
  const amount = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focusAmount) amount.current?.focus({ preventScroll: true })
  }, [focusAmount])
  const state = lineState(line)
  const toTaste = line.unit === TO_TASTE
  const errorId = `own-line-error-${line.key}`
  const written = mark && (
    <p className={`own-written${mark.confidence === 'high' ? '' : ' unsure'}`}>
      <span className="own-written-label">Står der</span> <Marked text={mark.written} doubts={doubts} />
    </p>
  )
  const doubtRow = <Doubts doubts={doubts} onAccept={onAccept} onKeep={onKeep} />
  if (trailing || picking || (!line.ingredient && !line.request)) {
    return (
      <li className="own-line finding" data-row={line.key} data-pin={trailing || undefined}>
        {written}
        <IngredientSearch label="Ingrediens" searchLabel={trailing ? 'Tilføj ingrediens' : `Skift ${nameOf(line) || line.written || 'ingrediens'}`}
          selected={[]} max={1} single chips={false} fitKeyboard="reveal" autoFocus={picking} initial={line.written ? mark?.name || line.written : ''}
          placeholder={trailing ? 'Tilføj ingrediens' : 'Søg ingrediens'} search={api.ingredientPick} onRequest={onAsk} slot={trailing} invalid={flagged}
          onToggle={(v) => {
            setPicking(false)
            onChange({ ingredient: v, request: null, written: null })
          }}
          onClose={() => setPicking(false)} />
        {doubtRow}
        {!trailing && <FieldError id={errorId} text={problem} />}
      </li>
    )
  }
  return (
    <li className={`own-line${line.ingredient ? '' : ' waiting'}${mark ? ' read' : ''}`} data-row={line.key}>
      {written}
      <div className={`own-qty${toTaste ? ' to-taste' : ''}${amountFlagged ? ' flagged' : ''}`}>
        {!toTaste && (
          <input ref={amount} className="own-amount" inputMode="decimal" aria-label={`Mængde ${nameOf(line)}`} value={line.amount}
            aria-invalid={amountFlagged || undefined} aria-describedby={amountFlagged && problem ? errorId : undefined} maxLength={8} enterKeyHint="next" onChange={(e) => onChange({ amount: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              onNext()
            }} />
        )}
        <select className="own-unit" aria-label={`Enhed ${nameOf(line)}`} value={line.unit} onChange={(e) => onChange({ unit: e.target.value })}>
          <option value="">stk</option>
          {UNITS.filter((u) => u !== 'stk').map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      {line.ingredient ? (
        <button type="button" className="text-input own-pick" aria-label={`Skift ${line.ingredient}`} onClick={() => setPicking(true)}>
          <span className="own-pick-name">{ingredientLabel(line.ingredient)}</span>
        </button>
      ) : (
        <button type="button" className={`text-input own-pick wait${flagged ? ' flagged' : ''}`} aria-describedby={flagged && problem ? errorId : undefined} aria-label={`${nameOf(line)}, ${state === 'declined' ? 'afvist' : 'afventer'}. Vælg en anden`}
          onClick={() => setPicking(true)}>
          <span className="own-pick-name">{ingredientLabel(nameOf(line))}</span>
          <span className={`own-tag${state === 'declined' ? ' declined' : ''}`}>{state === 'declined' ? 'Afvist' : 'Afventer'}</span>
        </button>
      )}
      <RowMenu label={`Mere om ${nameOf(line) || 'ingrediens'}`} canMove={canMove} onMove={onMove} onRemove={onRemove} />
      {doubtRow}
      <FieldError id={errorId} text={problem} />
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
  const empty = useMemo(() => emptyForm(), [])
  const [session] = useState(() => (seed ? null : takeImport(recipe?.id)))
  const [initial] = useState(() => seed?.form ?? (recipe ? toForm(recipe) : empty))
  const [review, setReview] = useState(() => reviewOf(session, initial))
  const [form, setFormRaw] = useState<Form>(() => withTrailing(initial))
  const [status, setStatus] = useState(recipe?.own_status ?? 'draft')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [checked, setChecked] = useState(false)
  const [focusLine, setFocusLine] = useState<string | null>(null)
  const [focusStep, setFocusStep] = useState<number | null>(null)
  const [focusHeading, setFocusHeading] = useState<string | null>(null)
  const [focusGrip, setFocusGrip] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const base = useRef<Form | null>(seed ? seed.base : recipe && !session ? toForm(recipe) : null)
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
  const setStep = (key: string, text: string) => setForm((f) => ({ ...f, steps: f.steps.map((s) => (s.key === key ? { ...s, text } : s)) }))
  const unguess = (k: keyof Review['guess']) => review?.guess[k] && setReview((r) => r && { ...r, guess: { ...r.guess, [k]: false } })
  const doubtsOf = (scope: string, text: string, mark: Mark | undefined) =>
    mark ? openDoubts(text, mark.doubts).filter((d) => !review!.kept.has(`${scope}:${d.word}`)) : []
  const keep = (scope: string) => (d: Doubt) => setReview((r) => r && { ...r, kept: new Set(r.kept).add(`${scope}:${d.word}`) })

  const acceptLine = async (key: string, d: Doubt) => {
    const mark = review?.lines.get(key)
    if (!mark) return
    const next = { ...mark, written: accept(mark.written, d), name: accept(mark.name, d) }
    setReview((r) => r && { ...r, lines: new Map(r.lines).set(key, next) })
    const line = latest.current.lines.find((l) => l.key === key)
    if (line?.written) setLine(key, { written: next.name || next.written })
    try {
      const [m] = await api.importMatch([[...new Set([next.name, next.written].filter(Boolean))]])
      if (m?.ingredient) setLine(key, { ingredient: m.ingredient, request: null, written: null })
    } catch {
      return
    }
  }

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

  useEffect(() => {
    if (focusGrip === null) return
    scroll.current?.querySelector<HTMLElement>(`[data-row="${focusGrip}"] [data-grip]`)?.focus()
    setFocusGrip(null)
  }, [focusGrip])

  const placeLines = (next: FormLine[], key: string, keepFocus = false) => {
    const i = next.findIndex((l) => l.key === key)
    const l = next[i]
    let n = 1
    while (n <= i && next[i - n].group === l.group) n++
    setForm((f) => ({ ...f, lines: next }))
    setSaid(`${ingredientLabel(nameOf(l) || l.written || 'Ingrediens')} flyttet til plads ${n}${l.group ? ` i ${l.group}` : ''}.`)
    if (keepFocus) setFocusGrip(key)
  }
  const placeSteps = (next: Form['steps'], key: string, keepFocus = false) => {
    const from = latest.current.steps.findIndex((x) => x.key === key)
    setForm((f) => ({ ...f, steps: next }))
    setSaid(`Trin ${from + 1} er nu trin ${next.findIndex((x) => x.key === key) + 1}.`)
    if (keepFocus) setFocusGrip(key)
  }
  const lineDrag = useRowDrag((key, slot) => {
    const xs = latest.current.lines
    const next = dropRow(xs, key, slot, true)
    if (next !== xs) placeLines(next, key)
  })
  const stepDrag = useRowDrag((key, slot) => {
    const xs = latest.current.steps
    const next = dropRow(xs, key, slot)
    if (next !== xs) placeSteps(next, key)
  })
  const mover = <T extends Sectioned>(xs: () => T[], key: string, pin: boolean, place: (next: T[], key: string, keepFocus: boolean) => void) => ({
    canMove: (dir: -1 | 1) => stepRow(xs(), key, dir, pin) !== null,
    onMove: (dir: -1 | 1) => {
      const next = stepRow(xs(), key, dir, pin)
      if (next) place(next, key, true)
    },
  })

  useEffect(() => {
    if (focusHeading === null) return
    scroll.current?.querySelector<HTMLInputElement>(`[data-heading="${focusHeading}"]`)?.focus()
    setFocusHeading(null)
  }, [focusHeading])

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
      const next = withTrailing({ ...latest.current, lines: latest.current.lines.map((l) => (l.key === key ? { ...l, ingredient: null, written: null, request: { id: req, name: text, status: 'open' as const } } : l)) })
      setFormRaw(next)
      base.current = next
      keepDraft(next)
      setFocusLine(key)
    } catch (e) {
      setError(ownMessage(e))
    }
  }

  const save = async () => {
    if (done.current || saving.current) return
    const waitingOnly = [...p.lines].every((k) => waits(form.lines.find((l) => l.key === k)!))
    if (p.name || p.servings || p.type || p.noLines || p.steps || !waitingOnly) {
      setChecked(true)
      requestAnimationFrame(() => scrollTo(scroll.current?.querySelector('[aria-invalid="true"], .flagged')))
      return
    }
    saving.current = true
    setBusy(true)
    setError(null)
    clearTimeout(timer.current)
    try {
      await inflight.current
      const r = await api.saveRecipe(toPayload({ ...form, id: id.current }, true))
      done.current = true
      keepLocalForm(localStorage, household.id, null)
      if (r.own_status !== 'draft') onSaved(r.id)
      else onClose()
    } catch (e) {
      saving.current = false
      setError(ownMessage(e))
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

  const ensureId = async () => {
    if (!id.current) {
      clearTimeout(timer.current)
      await inflight.current
      if (!id.current) await writer(latest.current)
    }
    return id.current!
  }

  const nextLine = () => scroll.current?.querySelector<HTMLInputElement>('.own-line.finding:last-child input')?.focus({ preventScroll: true })

  const remove = async () => {
    setDeleting(false)
    done.current = true
    saving.current = true
    clearTimeout(timer.current)
    try {
      await inflight.current
      if (id.current) await api.deleteRecipe(id.current)
      if (!base.current) keepLocalForm(localStorage, household.id, null)
      onClose()
    } catch (e) {
      done.current = false
      saving.current = false
      setError(ownMessage(e))
    }
  }

  const addStep = () => {
    const last = form.steps.length - 1
    if (!form.steps[last]?.text.trim()) return setFocusStep(last)
    setForm((f) => ({ ...f, steps: [...f.steps, newStep('', f.steps[last]?.group ?? null)] }))
    setFocusStep(last + 1)
  }

  const addLineSection = () => {
    const trailing = form.lines[form.lines.length - 1]
    if (!trailing) return
    const first = !form.lines.some((l) => l.group !== null)
    if (!first && form.lines[form.lines.length - 2]?.group === '' ) return setFocusHeading(form.lines.find((l) => l.group === '')!.key)
    const lines = addSection(form.lines, trailing.key)
    setForm((f) => ({ ...f, lines }))
    setFocusHeading((first ? lines[0] : trailing).key)
  }

  const addStepSection = () => {
    const last = form.steps[form.steps.length - 1]
    const first = !form.steps.some((x) => x.group !== null)
    if (first) {
      setForm((f) => ({ ...f, steps: addSection(f.steps, '') }))
      return setFocusHeading(form.steps[0].key)
    }
    if (form.steps.length >= OWN_LIMITS.OWN_STEPS) return
    const fresh = last && !last.text.trim() ? last : newStep()
    setForm((f) => ({ ...f, steps: fresh === last ? f.steps.map((x) => (x.key === fresh.key ? { ...x, group: '' } : x)) : [...f.steps, { ...fresh, group: '' }] }))
    setFocusHeading(fresh.key)
  }

  const lines = form.lines
  const steps = form.steps
  const stepsText = usedSteps(form).length > 0
  const stepsFlagged = checked && p.steps
  const linesFlagged = [...p.lines].some((k) => !waits(lines.find((l) => l.key === k)!))
  const cue = [p.name && 'navn', p.servings && 'personer', (p.noLines || linesFlagged) && 'ingredienser', p.steps && 'fremgangsmåde'].filter(Boolean).join(', ')
  const nameDoubts = doubtsOf('name', form.name, review?.name)
  return (
    <Sheet onClose={leave} title={review ? 'Tjek opskrift' : recipe ? 'Redigér opskrift' : 'Ny opskrift'} size="full" className="recipe-form" closeX={false}
      action={draft && recipe ? (
        <MoreMenu label="Mere om opskriften" disabled={busy}>
          <MenuItem icon={<Trash />} danger onClick={() => setDeleting(true)}>Slet</MenuItem>
        </MoreMenu>
      ) : undefined}
      footer={<div className="own-foot">
        {error && <p className="error own-error" role="alert">{error}</p>}
        <div className="own-foot-row">
          <button type="button" className="btn" onClick={discard}>Annuller</button>
          <button type="button" className="btn primary" aria-busy={busy || undefined} onClick={save}>Gem</button>
        </div>
      </div>}>
      <div ref={scroll} className={`own-form${review ? ' checking' : ''}`}>
        {review && (
          <div className="own-page">
            <PageView src={review.page.url} label="Siden" />
            <p className="own-page-hint">Tjek mod billedet. Usikre ord er markeret.</p>
          </div>
        )}
        <div className="own-fields">
        <div className="field">
          <PhotoField recipeId={initial.id} ensureId={ensureId} offers={session?.crops} picked={session?.pick ?? null} />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="own-name">Navn</label>
          <input id="own-name" className="text-input" value={form.name} maxLength={OWN_LIMITS.OWN_NAME} autoComplete="off" enterKeyHint="done"
            aria-invalid={(checked && p.name) || undefined} aria-describedby={checked && p.name ? 'own-name-error' : undefined}
            onChange={(e) => set({ name: e.target.value })} />
          <Doubts doubts={nameDoubts} onAccept={(d) => set({ name: accept(form.name, d) })} onKeep={keep('name')} />
          <FieldError id="own-name-error" text={checked && p.name && 'Mangler navn'} />
        </div>

        <div className="field">
          <div className="own-row">
            <span className="field-label" id="own-servings">Personer</span>
            <Stepper value={form.servings} min={1} max={OWN_LIMITS.OWN_SERVINGS} start={NEW_SERVINGS} invalid={checked && p.servings} onChange={(n) => set({ servings: n })}
              less="Færre personer" more="Flere personer" label="Personer" />
          </div>
          <FieldError id="own-servings-error" text={checked && p.servings && 'Vælg antal personer'} />
        </div>

        <div className="field">
          <span className="field-label" id="own-type">Type<Guess on={Boolean(review?.guess.type)} /></span>
          <TypeChips value={form.mealType} flagged={Boolean(checked && p.type)} onPick={(t) => {
            unguess('type')
            set({ mealType: t })
          }} />
          <FieldError id="own-type-error" text={checked && p.type && 'Vælg en type'} />
        </div>

        <div className="field own-times">
          <div className="own-row">
            <span className="field-label">Tid</span>
            <Stepper value={form.active} min={0} max={OWN_LIMITS.OWN_ACTIVE} step={TIME_STEP} onChange={(n) => {
              unguess('times')
              set({ active: n })
            }} less="Kortere tid" more="Længere tid" label="Tid i minutter" />
            <span aria-hidden>min</span>
            <Guess on={Boolean(review?.guess.times)} />
          </div>
          <div className="own-row">
            <span className="field-label">Ventetid</span>
            <Stepper value={form.passive} min={0} max={OWN_LIMITS.OWN_PASSIVE} step={TIME_STEP} onChange={(n) => {
              unguess('times')
              set({ passive: n })
            }} less="Kortere ventetid" more="Længere ventetid" label="Ventetid i minutter" />
            <span aria-hidden>min</span>
            <Guess on={Boolean(review?.guess.times)} />
          </div>
        </div>

        <div className="field">
          <span className="field-label" id="own-prep">Forberedelse<Guess on={Boolean(review?.guess.prep)} /></span>
          <div className="own-chips" role="group" aria-labelledby="own-prep">
            {PREP_CHOICES.map((c) => <Chip key={c.value} className="small" on={form.prep === c.value} onClick={() => {
              unguess('prep')
              set({ prep: c.value })
            }}>{c.label}</Chip>)}
          </div>
          {form.prep > 0 && (
            <input className="text-input own-prep-note" aria-label="Hvad skal forberedes" placeholder="Hvad?" value={form.prepNote}
              maxLength={OWN_LIMITS.OWN_PREP_NOTE} onChange={(e) => set({ prepNote: e.target.value })} />
          )}
        </div>

        <div className="field">
          <h3 className="field-label">Ingredienser</h3>
          <ul ref={lineDrag.rootRef} className="own-lines">
            {lines.map((l, i) => {
              const trailing = i === lines.length - 1 && !l.ingredient && !l.request && !l.amount.trim()
              const state = lineState(l)
              const bad = checked && p.lines.has(l.key) && !waits(l)
              const amountOnly = Boolean(l.ingredient || state === 'pending') && state !== 'declined' && !hasAmount(l)
              const mark = review?.lines.get(l.key)
              return (
                <Fragment key={l.key}>
                {startsRun(lines, i) && (
                  <Heading id={l.key} value={l.group ?? ''} label="Afsnit" onChange={(v) => setForm((f) => ({ ...f, lines: renameSection(f.lines, i, v) }))}
                    onRemove={() => setForm((f) => ({ ...f, lines: dropSection(f.lines, i) }))} />
                )}
                <LineRow line={l} trailing={trailing} focusAmount={focusLine === l.key}
                  mark={mark} doubts={mark ? doubtsOf(l.key, mark.written, mark) : []}
                  onAccept={(d) => acceptLine(l.key, d)} onKeep={keep(l.key)}
                  flagged={trailing ? checked && p.noLines : bad && !amountOnly}
                  amountFlagged={bad && amountOnly}
                  problem={bad && (amountOnly ? 'Mangler mængde' : state === 'declined' ? 'Afvist. Vælg en anden' : 'Vælg en ingrediens')}
                  onChange={(patch) => {
                    setLine(l.key, patch)
                    if (patch.ingredient) setFocusLine(l.key)
                  }}
                  onRemove={() => setForm((f) => ({ ...f, lines: f.lines.filter((x) => x.key !== l.key) }))}
                  {...mover(() => latest.current.lines, l.key, true, placeLines)}
                  onAsk={(text) => ask(l.key, text)} onNext={nextLine} />
                </Fragment>
              )
            })}
          </ul>
          <FieldError id="own-lines-error" text={checked && p.noLines && 'Mangler ingrediens'} />
          <button type="button" className="link-btn with-icon own-add-section" onClick={addLineSection}><Plus />Tilføj afsnit</button>
        </div>

        <div className="field">
          <h3 className="field-label">Fremgangsmåde</h3>
          <ol ref={stepDrag.rootRef} className="own-steps">
            {steps.map((s, i) => {
              const bad = stepsFlagged && (!stepsText || Boolean(s.text.trim()))
              const doubts = doubtsOf(s.key, s.text, review?.steps.get(s.key))
              return (
                <Fragment key={s.key}>
                  {startsRun(steps, i) && (
                    <Heading id={s.key} value={s.group ?? ''} label="Afsnit i fremgangsmåden" onChange={(v) => setForm((f) => ({ ...f, steps: renameSection(f.steps, i, v) }))}
                      onRemove={() => setForm((f) => ({ ...f, steps: dropSection(f.steps, i) }))} />
                  )}
                  <li className="own-step" data-row={s.key}>
                    <span className="own-step-num" aria-hidden>{i + 1}</span>
                    <textarea className="text-input" rows={2} value={s.text} aria-label={`Trin ${i + 1}`} maxLength={OWN_LIMITS.OWN_STEP}
                      aria-invalid={bad || undefined} aria-describedby={bad ? 'own-steps-error' : undefined} onChange={(e) => setStep(s.key, e.target.value)} />
                    {steps.length === 1 && !s.text ? <span aria-hidden /> : (
                      <RowMenu label={`Mere om trin ${i + 1}`} {...mover(() => latest.current.steps, s.key, false, placeSteps)}
                        onRemove={() => setForm((f) => ({ ...f, steps: f.steps.length > 1 ? f.steps.filter((x) => x.key !== s.key) : [newStep()] }))} />
                    )}
                    <Doubts doubts={doubts} onAccept={(d) => setStep(s.key, accept(s.text, d))} onKeep={keep(s.key)} />
                  </li>
                </Fragment>
              )
            })}
          </ol>
          <FieldError id="own-steps-error" text={stepsFlagged && (stepsText ? 'Mangler et rigtigt trin' : 'Mangler trin')} />
          {steps.length < OWN_LIMITS.OWN_STEPS && (
            <button type="button" className="link-btn with-icon own-add-step" onClick={addStep}><Plus />Tilføj trin</button>
          )}
          <button type="button" className="link-btn with-icon own-add-step" onClick={addStepSection}><Plus />Tilføj afsnit</button>
        </div>
        </div>

        <p className="own-sr" role="status">{checked && cue ? `Mangler ${cue}.` : ''}</p>
        <p className="own-sr" role="status">{said}</p>
      </div>
      {leaving && (
        <ConfirmSheet title="Kassér ændringerne?" action="Kassér" onConfirm={() => {
          done.current = true
          onClose()
        }} onClose={() => setLeaving(false)} />
      )}
      {deleting && <ConfirmSheet title="Slet opskriften?" action="Slet" onConfirm={remove} onClose={() => setDeleting(false)} />}
    </Sheet>
  )
}
