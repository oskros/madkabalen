import type { ReactNode } from 'react'
import { Back } from './icons'

export function PageHeader({ title, back, lead, trail, sub, className }: {
  title: ReactNode
  back?: { label: string; onClick: () => void }
  lead?: ReactNode
  trail?: ReactNode
  sub?: ReactNode
  className?: string
}) {
  return (
    <header className={`page-head${className ? ` ${className}` : ''}`}>
      {back && (
        <button type="button" className="page-back" onClick={back.onClick}>
          <Back />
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
