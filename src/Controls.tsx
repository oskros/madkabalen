import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Check, Close, Lock } from './icons'

export function Chip({ on, className, icon, children, ...rest }: { on: boolean; icon?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={`chip${className ? ` ${className}` : ''}${icon ? ' with-icon' : ''}${on ? ' on' : ''}`} aria-pressed={on}>
      {icon ?? (on && <span className="chip-check" aria-hidden="true">{className?.split(' ').includes('exclude') ? <Close /> : <Check />}</span>)}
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
          <span className="seg-label">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function LockedValue({ value }: { value: string }) {
  return <p className="locked-value"><strong>{value}</strong><span className="locked-icon" role="img" aria-label="Låst"><Lock /></span></p>
}

/** `value` null shows a stepper nobody has set yet: + starts it at `start`. */
export function Stepper({ value, min, max, onChange, less, more, label, zero, small = false, step = 1, start = min, invalid = false }: {
  value: number | null
  min: number
  max: number
  onChange: (value: number) => void
  less: string
  more: string
  label?: string
  zero?: string
  small?: boolean
  step?: number
  start?: number
  invalid?: boolean
}) {
  const unset = value === 0 && zero !== undefined
  const btn = small ? 'icon-btn small' : 'icon-btn'
  if (value === null) {
    return (
      <div className={`stepper${invalid ? ' invalid' : ''}`}>
        <button className={btn} aria-label={less} disabled>−</button>
        <output aria-label={label ? `${label}: ikke valgt` : undefined}>–</output>
        <button className={btn} aria-label={more} onClick={() => onChange(start)}>+</button>
      </div>
    )
  }
  return (
    <div className="stepper">
      <button className={btn} aria-label={less} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <output aria-label={unset && label ? `${label}: ${zero}` : label}>{value}</output>
      <button className={btn} aria-label={more} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  )
}

export function SaveError() {
  return <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>
}
