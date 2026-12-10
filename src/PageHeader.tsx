import type { ReactNode } from 'react'
import { Left } from './icons'

export function PageHeader({ title, lead, back, trail, sub, className }: {
  title: ReactNode
  lead?: ReactNode
  back?: { label: string; name: string; onClick: () => void }
  trail?: ReactNode
  sub?: ReactNode
  className?: string
}) {
  return (
    <header className={`page-head${className ? ` ${className}` : ''}`}>
      {back && (
        <button type="button" className="btn small page-back back-ink" aria-label={back.name} onClick={back.onClick}>
          <Left />
          <span>{back.label}</span>
        </button>
      )}
      <div className="page-head-row">
        {lead}
        <h1 className="page-title">{title}</h1>
        {trail}
      </div>
      {sub && <p className="page-sub">{sub}</p>}
    </header>
  )
}
