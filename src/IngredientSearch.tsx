import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import './addSheet.css'
import * as api from './api'
import { Close, Plus, Warning } from './icons'
import { hold } from './addSearch'
import { AddRow } from './AddRow'
import { reducedMotion, TOUCH_QUERY } from './media'
import { WORD_MAX } from '../supabase/functions/_shared/planning'
import './ingredientSearch.css'
import { ingredientLabel, useIngredientNames } from './ingredientNames'
import { umbrellaLabel, withUmbrellas } from './allergies'
import { revealField, useKeyboardFit } from './useKeyboardFit'

const LEAVE_MS = 160

/** `single`: picking a name hands it over and closes the list. `onRequest`: when nothing matches, the list offers to ask for the typed name. */
export function IngredientSearch({ label, searchLabel = `Søg ingrediens til ${label.toLowerCase()}`, selected, onToggle, max, taken = [], umbrellas = false, fitKeyboard = false, exclude = false, dense = false, warn, chips = true, autoFocus = false, onClose, search = api.ingredientNames, single = false, onRequest, placeholder = 'Søg ingrediens', slot = false, invalid = false, initial = '' }: {
  label: string
  searchLabel?: string
  selected: string[]
  onToggle: (value: string) => void
  max: number
  taken?: string[]
  umbrellas?: boolean
  fitKeyboard?: boolean | 'reveal'
  exclude?: boolean
  dense?: boolean
  warn?: (value: string) => string | null
  chips?: boolean
  autoFocus?: boolean
  onClose?: () => void
  search?: (query: string, limit: number) => Promise<string[]>
  single?: boolean
  onRequest?: (text: string) => void
  placeholder?: string
  /** An empty slot still to fill: a dashed field. */
  slot?: boolean
  invalid?: boolean
  /** Text to search for at once, e.g. the words a line was written with. */
  initial?: string
}) {
  useIngredientNames()
  const nameOf = umbrellas ? umbrellaLabel : ingredientLabel
  const [text, setTyped] = useState(() => initial.slice(0, WORD_MAX))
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
      search(query, 8)
        .then((names) => !stale && (setResult({ query, names }), setFailed(false)))
        .catch(() => !stale && (setResult({ query, names: [] }), setFailed(true)))
        .finally(() => !stale && setLoading(false))
    }, 200)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [query, open, held, search])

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
    onClose?.()
  }

  useEffect(() => {
    if (!open) return
    let pointer = false
    const armed = performance.now()
    const down = () => { pointer = true }
    const click = (e: MouseEvent) => {
      pointer = false
      if (e.timeStamp < armed) return
      const target = e.target as Node
      if (target.isConnected && !root.current?.contains(target)) close()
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
  const canAsk = Boolean(onRequest) && result?.query === query && !loading && !failed && options.length === 0 && Boolean(query)
  const full = selected.length - leaving.size >= max
  const rows = options.length + Number(canAsk)
  useEffect(() => {
    if (dropped && field.current && !window.matchMedia(TOUCH_QUERY).matches) revealField(field.current)
  }, [dropped, rows, loading])

  const remove = (v: string) => {
    setFresh((prev) => new Set([...prev].filter((x) => x !== v)))
    if (reducedMotion()) return onToggle(v)
    setLeaving((prev) => new Set(prev).add(v))
    setTimeout(() => {
      onToggle(v)
      setLeaving((prev) => new Set([...prev].filter((x) => x !== v)))
    }, LEAVE_MS)
  }
  const ask = () => {
    onRequest?.(text.trim())
    close()
  }
  const tap = (v: string) => {
    if (single) {
      onToggle(v)
      close()
      return
    }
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
      else if (canAsk) ask()
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  return (
    <div className={`isearch${dense ? ' dense' : ''}${slot ? ' slot' : ''}${invalid ? ' invalid' : ''}`} ref={root}>
      {chips && selected.length > 0 && (
        <div className={`isearch-chips${exclude ? ' exclude' : ''}`} role="list" aria-label={label} style={{ '--leave': `${LEAVE_MS}ms` } as CSSProperties}>
          {selected.map((v) => (
            <span key={v} role="listitem" className={`isearch-chip${fresh.has(v) ? ' fresh' : ''}${leaving.has(v) ? ' leaving' : ''}`}>
              {warn?.(v) && <span className="isearch-warn" role="img" aria-label={warn(v)!}><Warning /></span>}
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
            type="search"
            role="combobox"
            className="add-input"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            placeholder={full ? `Højst ${max} ingredienser` : placeholder}
            aria-label={searchLabel}
            aria-expanded={open}
            aria-controls={listId}
            maxLength={WORD_MAX}
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="done"
            autoFocus={autoFocus}
          />
          {text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" {...hold} onClick={() => setText('')}><Close /></button>}
        </div>
        {dropped && (
          <div className="add-drop" id={listId} {...hold}>
            <ul className="add-list">
              {options.map((v, i) => {
                const on = isOn(v)
                return (
                  <AddRow key={v} on={on} fresh={fresh.has(v)} hl={i === active} onTap={() => tap(v)} onHover={() => i !== active && setActive(i)}
                    disabled={!on && full} label={`${on ? 'Fjern' : 'Tilføj'} ${nameOf(v)}`}>
                    {nameOf(v)}
                  </AddRow>
                )
              })}
            </ul>
            {canAsk ? (
              <ul className="add-list">
                <AddRow on={false} fresh={false} hl onTap={ask} label={`Bed om ${text.trim()}`} className="add-ask">Bed om "{text.trim()}"</AddRow>
              </ul>
            ) : options.length === 0 && (
              <p className="add-hint">{loading ? 'Henter…' : failed ? 'Kunne ikke hente.' : 'Ingen fundet.'}</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
