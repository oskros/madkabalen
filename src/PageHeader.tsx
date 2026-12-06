import type { ReactNode } from 'react'

export function PageHeader({ title, lead, trail, sub, className }: {
  title: ReactNode
  lead?: ReactNode
  trail?: ReactNode
  sub?: ReactNode
  className?: string
}) {
  return (
    <header className={`page-head${className ? ` ${className}` : ''}`}>
      <div className="page-head-row">
        {lead}
        <h1 className="page-title">{title}</h1>
        {trail}
      </div>
      {sub && <p className="page-sub">{sub}</p>}
    </header>
  )
}
