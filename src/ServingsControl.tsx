import { useState } from 'react'
import { Minus, Plus } from './icons'
import './servings.css'

const COUNT_MAX = 12

/** The count the ingredient amounts are shown for, with a quiet way to the recipe's own count and back to the household's. */
export function ServingsControl({ value, own, home, pieces, onChange }: {
  value: number
  own: number
  home: number
  pieces?: boolean
  onChange: (n: number) => void
}) {
  const max = Math.max(COUNT_MAX, own, home)
  const [draft, setDraft] = useState<string | null>(null)
  const unitOf = (n: number) => (pieces ? 'stk.' : n === 1 ? 'person' : 'personer')
  const commit = (text: string) => {
    const n = Number.parseInt(text, 10)
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(1, n)))
    setDraft(null)
  }
  return (
    <div className="servings">
      <div className="servings-row">
        <button type="button" className="icon-btn small" aria-label={pieces ? 'Færre' : 'Færre personer'} disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus /></button>
        <input
          className="servings-count" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2} enterKeyHint="done"
          aria-label={pieces ? 'Antal' : 'Personer'} value={draft ?? String(value)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const text = e.target.value.replace(/\D/g, '')
            setDraft(text)
            const n = Number.parseInt(text, 10)
            if (n >= 1 && n <= max) onChange(n)
          }}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
        <span className="servings-unit" aria-hidden="true">{unitOf(value)}</span>
        <button type="button" className="icon-btn small" aria-label={pieces ? 'Flere' : 'Flere personer'} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus /></button>
      </div>
      {value !== own
        ? <button type="button" className="link-btn small" onClick={() => onChange(own)}>Vis original ({own})</button>
        : <button type="button" className="link-btn small" onClick={() => onChange(home)}>Til {home} {unitOf(home)}</button>}
    </div>
  )
}
