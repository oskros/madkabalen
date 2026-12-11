import type { ReactNode } from 'react'
import { Left } from './icons'
import './pageHeader.css'

type Back = { label: string; name: string; onClick: () => void }

export function BackButton({ label, name, onClick, autoFocus }: Back & { autoFocus?: boolean }) {
  return (
    <button type="button" className="btn small page-back" aria-label={name} onClick={onClick} autoFocus={autoFocus}>
      <Left />
      <span>{label}</span>
    </button>
  )
}

/** `compact`: on a phone the back button turns round and sits beside a smaller title, and `lead` is hidden. `truncate`: the title stays on one line. */
export function PageHeader({ title, lead, back, trail, sub, className, compact, truncate }: {
  title: ReactNode
  lead?: ReactNode
  back?: Back
  trail?: ReactNode
  sub?: ReactNode
  className?: string
  compact?: boolean
  truncate?: boolean
}) {
  return (
    <header className={['page-head', back && 'with-back', compact && 'compact', truncate && 'truncate', className].filter(Boolean).join(' ')}>
      {back && <BackButton {...back} />}
      <div className="page-head-row">
        {lead && <span className="page-lead">{lead}</span>}
        <h1 className="page-title">{title}</h1>
        {trail}
      </div>
      {sub && <p className="page-sub">{sub}</p>}
    </header>
  )
}
