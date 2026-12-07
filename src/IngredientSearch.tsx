import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import './addSheet.css'
import * as api from './api'
import { Check, Close, Plus } from './icons'
import './ingredientSearch.css'
import { capitalise } from './text'
import { umbrellaLabel, withUmbrellas } from './allergies'
import { useKeyboardFit } from './useKeyboardFit'

const hold = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() }
const LEAVE_MS = 160
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function ingredientName(value: string): string {
  return capitalise(value)
}

export function IngredientSearch({ label, selected, onToggle, max, taken = [], umbrellas = false, fitKeyboard = false, exclude = false }: {
  label: string
  selected: string[]
  onToggle: (value: string) => void
  max: number
  taken?: string[]
  umbrellas?: boolean
  fitKeyboard?: boolean
  exclude?: boolean
}) {
  const nameOf = umbrellas ? umbrellaLabel : ingredientName
  const [text, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<{ query: string; names: string[] } | null>(null)
  const [held, setHeld] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set())
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const field = useRef<HTMLDivElement>(null)
  useKeyboardFit(field, fitKeyboard)
  const listId = useId()
  const query = text.trim().toLowerCase()

  useEffect(() => {
    if (!open || held || !query) return
    let stale = false
    setLoading(true)
    const t = setTimeout(() => {
      api.ingredientNames(query, 8)
        .then((names) => !stale && (setResult({ query, names }), setFailed(false)))
        .catch(() => !stale && (setResult({ query, names: [] }), setFailed(true)))
        .finally(() => !stale && setLoading(false))
    }, 200)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [query, open, held])

  const hits = result?.query === query ? result.names : []
  const found = umbrellas ? withUmbrellas(query, hits) : hits
  const options = (held ?? found).filter((v) => !taken.includes(v))
  const dropped = open && Boolean(query || held)
  useEffect(() => setActive(0), [query, found.length])

  const setText = (t: string) => {
    setHeld(null)
    setTyped(t)
  }
  const close = () => {
    setOpen(false)
    setText('')
  }

  useEffect(() => {
    if (!open) return
    let pointer = false
    const down = () => { pointer = true }
    const click = (e: MouseEvent) => {
      pointer = false
      if (!root.current?.contains(e.target as Node)) close()
    }
    const focus = (e: FocusEvent) => !pointer && !root.current?.contains(e.target as Node) && close()
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('click', click)
    document.addEventListener('focusin', focus)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('click', click)
      document.removeEventListener('focusin', focus)
    }
  }, [open])

  const isOn = (v: string) => selected.includes(v) && !leaving.has(v)
  const full = selected.length - leaving.size >= max

  const remove = (v: string) => {
    setFresh((prev) => new Set([...prev].filter((x) => x !== v)))
    if (reducedMotion()) return onToggle(v)
    setLeaving((prev) => new Set(prev).add(v))
    setTimeout(() => {
      onToggle(v)
      setLeaving((prev) => new Set([...prev].filter((x) => x !== v)))
    }, LEAVE_MS)
  }
  const tap = (v: string) => {
    if (leaving.has(v)) return
    if (isOn(v)) return remove(v)
    if (full) return
    onToggle(v)
    setFresh((prev) => new Set(prev).add(v))
    setHeld(options)
    setTyped('')
    input.current?.focus()
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, options.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (options[active]) tap(options[active])
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  return (
    <div className="isearch" ref={root}>
      {selected.length > 0 && (
        <div className={`isearch-chips${exclude ? ' exclude' : ''}`} role="list" aria-label={label}>
          {selected.map((v) => (
            <span key={v} role="listitem" className={`isearch-chip${fresh.has(v) ? ' fresh' : ''}${leaving.has(v) ? ' leaving' : ''}`}>
              {nameOf(v)}
              <button type="button" aria-label={`Fjern ${nameOf(v)}`} onClick={() => !leaving.has(v) && remove(v)}>
                <Close />
              </button>
            </span>
          ))}
        </div>
      )}
      <div ref={field} className={`add-field${dropped ? ' open' : ''}`}>
        <div className="add-field-bar">
          <span className="add-lead" aria-hidden><Plus /></span>
          <input
            ref={input}
            className="add-input"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            placeholder={full ? `Højst ${max} ingredienser` : 'Søg ingrediens'}
            aria-label={`Søg ingrediens til ${label.toLowerCase()}`}
            aria-expanded={open}
            aria-controls={listId}
            maxLength={40}
            autoComplete="off"
            enterKeyHint="done"
          />
          {text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" {...hold} onClick={() => setText('')}><Close /></button>}
        </div>
        {dropped && (
          <div className="add-drop" id={listId} {...hold}>
            <ul className="add-list">
              {options.map((v, i) => {
                const on = isOn(v)
                return (
                  <li key={v} className={`add-row${on ? ' on' : ''}${on && fresh.has(v) ? ' fresh' : ''}${i === active ? ' hl' : ''}`}>
                    <button type="button" className="add-hit" {...hold} onClick={() => tap(v)} onMouseMove={() => i !== active && setActive(i)}
                      aria-pressed={on} disabled={!on && full} aria-label={`${on ? 'Fjern' : 'Tilføj'} ${nameOf(v)}`}>
                      <span className="add-mark" aria-hidden>{on ? <Check /> : <Plus />}</span>
                      <span className="add-name">{nameOf(v)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {options.length === 0 && (
              <p className="add-hint">{loading ? 'Henter…' : failed ? 'Kunne ikke hente.' : 'Ingen fundet.'}</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
