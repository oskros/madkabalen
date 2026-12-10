import type { ReactNode } from 'react'
import { hold, type Pop } from './addSearch'
import { Check, Plus } from './icons'

export function AddRow({ on, fresh, pop = null, hl = false, className = '', label, disabled, onTap, onHover, after, tag, children }: {
  on: boolean
  fresh: boolean
  pop?: Pop | null
  hl?: boolean
  className?: string
  label: string
  disabled?: boolean
  onTap: () => void
  onHover?: () => void
  after?: ReactNode
  tag?: string
  children: ReactNode
}) {
  const popIn = pop === 'in' && on
  const popOut = pop === 'out' && !on
  return (
    <li className={`add-row${className ? ` ${className}` : ''}${on ? ' on' : ''}${on && fresh ? ' fresh' : ''}${hl ? ' hl' : ''}${popIn ? ' pop-in' : ''}${popOut ? ' pop-out' : ''}`}>
      <button type="button" className="add-hit" {...hold} onClick={onTap} onMouseMove={onHover} aria-pressed={on} disabled={disabled} aria-label={label}>
        <span className="add-mark" aria-hidden>
          {popIn && <span className="add-turn"><Plus /></span>}
          {on ? <Check /> : <Plus />}
        </span>
        <span className="add-name">{children}</span>
        {tag && <span className="add-tag">{tag}</span>}
      </button>
      {popIn && <span className="add-flag" aria-hidden>Tilføjet</span>}
      {after}
    </li>
  )
}
