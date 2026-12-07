import type { ReactNode } from 'react'
import { hold } from './addSearch'
import { Check, Plus } from './icons'

export function AddRow({ on, fresh, hl = false, label, disabled, onTap, onHover, after, children }: {
  on: boolean
  fresh: boolean
  hl?: boolean
  label: string
  disabled?: boolean
  onTap: () => void
  onHover?: () => void
  after?: ReactNode
  children: ReactNode
}) {
  return (
    <li className={`add-row${on ? ' on' : ''}${on && fresh ? ' fresh' : ''}${hl ? ' hl' : ''}`}>
      <button type="button" className="add-hit" {...hold} onClick={onTap} onMouseMove={onHover} aria-pressed={on} disabled={disabled} aria-label={label}>
        <span className="add-mark" aria-hidden>{on ? <Check /> : <Plus />}</span>
        <span className="add-name">{children}</span>
      </button>
      {after}
    </li>
  )
}
