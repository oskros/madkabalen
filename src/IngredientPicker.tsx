import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import * as api from './api'
import { ingredientLabel } from './avoid'
import { Close, Plus } from './icons'
import './ingredientPicker.css'
import { capitalise } from './text'

type Option = { value: string; label: string; season?: boolean }

export function ingredientName(value: string): string {
  return capitalise(ingredientLabel(value))
}

export function IngredientPicker({ label, selected, onChange, fixed = [], fixedNote, quick = [], taken = [], max = 12, suggest = 'usage', compact = false }: {
  label: string
  selected: string[]
  onChange: (next: string[]) => void
  fixed?: string[]
  fixedNote?: string
  quick?: Option[]
  taken?: string[]
  max?: number
  suggest?: 'usage' | 'season'
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ query: string; names: string[]; season: Set<string> } | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const plus = useRef<HTMLButtonElement>(null)
  const id = useId()
  const shown = new Set([...selected, ...fixed])
  const query = text.trim().toLowerCase()

  useEffect(() => {
    if (!open) return
    let stale = false
    setLoading(true)
    const t = setTimeout(() => {
      const request = !query && suggest === 'season'
        ? api.includeSuggestions(16).then((rows) => ({ names: rows.map((r) => r.name), season: new Set(rows.filter((r) => r.in_season).map((r) => r.name)) }))
        : api.ingredientNames(query, query ? 12 : compact ? 8 : 16).then((names) => ({ names, season: new Set<string>() }))
      request
        .then((r) => !stale && (setResult({ query, ...r }), setFailed(false)))
        .catch(() => !stale && (setResult({ query, names: [], season: new Set() }), setFailed(true)))
        .finally(() => !stale && setLoading(false))
    }, query ? 200 : 0)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [query, open, suggest, compact])

  const found = result?.query === query ? result.names : []
  const quickHits = quick.filter((q) => !query || q.label.toLowerCase().startsWith(query) || q.value.startsWith(query))
  const options: Option[] = [
    ...quickHits,
    ...found.filter((n) => !quickHits.some((q) => q.value === n)).map((n) => ({ value: n, label: ingredientName(n), season: result?.season.has(n) })),
  ].filter((o) => !shown.has(o.value) && !taken.includes(o.value))
  const full = selected.length >= max

  useEffect(() => setActive(0), [query, found.length])

  const close = (focusPlus = true) => {
    setOpen(false)
    setText('')
    if (focusPlus) requestAnimationFrame(() => plus.current?.focus())
  }

  const add = (value: string) => {
    if (!shown.has(value)) onChange([...selected, value])
    setText('')
    if (selected.length + 1 >= max) close(!compact)
    else input.current?.focus()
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
      if (options[active]) add(options[active].value)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      close(!compact)
    }
  }

  const chip = (v: string) => (
    <span key={v} className="ipick-chip" role="listitem">
      {ingredientName(v)}
      <button type="button" aria-label={`Fjern ${ingredientName(v)}`} onClick={() => onChange(selected.filter((x) => x !== v))}>
        <Close />
      </button>
    </span>
  )
  const comboProps = {
    ref: input,
    className: 'text-input ipick-input',
    role: 'combobox',
    'aria-expanded': open,
    'aria-controls': `${id}-list`,
    'aria-activedescendant': open && options[active] ? `${id}-${active}` : undefined,
    'aria-autocomplete': 'list' as const,
    'aria-label': `Søg ingrediens til ${label.toLowerCase()}`,
    value: text,
    maxLength: 40,
    autoComplete: 'off',
    enterKeyHint: 'done' as const,
    onKeyDown: onKey,
  }
  const list = (
    <ul className="ipick-list" id={`${id}-list`} role="listbox" aria-label="Ingredienser" onMouseDown={(e) => e.preventDefault()}>
      {options.map((o, i) => (
        <Fragment key={o.value}>
          {o.season && !options[i - 1]?.season && <li className="ipick-group" role="presentation">I sæson nu</li>}
          {!o.season && options[i - 1]?.season && <li className="ipick-group" role="presentation">Andre gode bud</li>}
          <li
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            aria-description={o.season ? 'i sæson' : undefined}
            className={quick.some((q) => q.value === o.value) ? 'quick' : undefined}
            onMouseMove={() => i !== active && setActive(i)}
            onClick={() => add(o.value)}
          >
            {o.label}
          </li>
        </Fragment>
      ))}
      {options.length === 0 && (
        <li className="ipick-empty" role="presentation">{loading ? 'Henter…' : failed ? 'Kunne ikke hente ingredienser.' : query ? 'Ingen ingrediens hedder sådan.' : 'Ikke flere forslag.'}</li>
      )}
    </ul>
  )

  if (compact) {
    return (
      <div className="ipick compact">
        <div className="ipick-field">
          <input
            {...comboProps}
            placeholder={full ? `Højst ${max} ingredienser` : 'Søg ingrediens'}
            disabled={full}
            onFocus={() => setOpen(true)}
            onBlur={() => close(false)}
            onChange={(e) => {
              setText(e.target.value)
              setOpen(true)
            }}
          />
          {open && list}
        </div>
        {selected.length > 0 && (
          <div className="ipick-chips" role="list" aria-label={label}>
            {selected.map(chip)}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="ipick">
      <div className="ipick-chips" role="list" aria-label={label}>
        {fixed.map((v) => (
          <span key={`f-${v}`} className="ipick-chip fixed" role="listitem" title={fixedNote}>
            {ingredientName(v)}
            {fixedNote && <small>{fixedNote}</small>}
          </span>
        ))}
        {selected.map(chip)}
        {!full && (
          <button
            ref={plus}
            type="button"
            className="ipick-add"
            aria-label={`Tilføj til ${label.toLowerCase()}`}
            aria-expanded={open}
            onClick={() => (open ? close() : setOpen(true))}
          >
            <Plus />
          </button>
        )}
      </div>
      {open && (
        <div className="ipick-panel">
          <input
            {...comboProps}
            autoFocus
            aria-expanded="true"
            placeholder="Søg ingrediens"
            onChange={(e) => setText(e.target.value)}
          />
          {list}
          <button type="button" className="link-btn ipick-done" onClick={() => close()}>Færdig</button>
        </div>
      )}
    </div>
  )
}
