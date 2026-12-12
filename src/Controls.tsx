import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Check, Lock, Minus } from './icons'

export function Chip({ on, className, children, ...rest }: { on: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={`chip${className ? ` ${className}` : ''}${on ? ' on' : ''}`} aria-pressed={on}>
      {on && <span className="chip-check" aria-hidden="true">{className?.split(' ').includes('exclude') ? <Minus /> : <Check />}</span>}
      {children}
    </button>
  )
}

export type SegmentOption<T> = { value: T; label: ReactNode; name?: string }

export function Segmented<T>({ options, value, onChange, label, labelledBy, disabled, className }: {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  label?: string
  labelledBy?: string
  disabled?: boolean
  className?: string
}) {
  return (
    <div className={`seg${className ? ` ${className}` : ''}`} role="group" aria-label={label} aria-labelledby={labelledBy}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} aria-label={o.name} disabled={disabled} onClick={() => onChange(o.value)}>
          {o.value === value && <span className="seg-check" aria-hidden="true"><Check /></span>}
          <span className="seg-label">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function LockedValue({ value, why }: { value: string; why: string }) {
  return <p className="locked-value"><Lock /><span><strong>{value}</strong> · {why}</span></p>
}

export function Stepper({ value, min, max, onChange, less, more, label, zero, small = false }: {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  less: string
  more: string
  label?: string
  zero?: string
  small?: boolean
}) {
  const unset = value === 0 && zero !== undefined
  const btn = small ? 'icon-btn small' : 'icon-btn'
  return (
    <div className="stepper">
      <button className={btn} aria-label={less} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-label={unset && label ? `${label}: ${zero}` : label}>{value}</output>
      <button className={btn} aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}

export function SaveError() {
  return <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>
}
