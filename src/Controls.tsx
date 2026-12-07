import type { ButtonHTMLAttributes } from 'react'

export function Chip({ on, className, ...rest }: { on: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...rest} className={`chip${className ? ` ${className}` : ''}${on ? ' on' : ''}`} aria-pressed={on} />
}

export function Stepper({ value, min, max, onChange, less, more, label, small = false }: {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  less: string
  more: string
  label?: string
  small?: boolean
}) {
  const btn = small ? 'icon-btn small' : 'icon-btn'
  return (
    <div className="stepper">
      <button className={btn} aria-label={less} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-label={label}>{value}</output>
      <button className={btn} aria-label={more} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}

export function SaveError() {
  return <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>
}
