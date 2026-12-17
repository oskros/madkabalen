import type { ReactNode } from 'react'
import './actionStrip.css'

export function ActionStrip({ status, stacked = false, docked = false, className, children }: {
  status?: ReactNode
  stacked?: boolean
  docked?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={`action-strip${stacked ? ' stacked' : ''}${docked ? ' docked' : ''}${className ? ` ${className}` : ''}`}>
      {status && <div className="action-strip-status" role="status">{status}</div>}
      {children && <div className="action-strip-actions">{children}</div>}
    </div>
  )
}

export function StripStatus({ icon, title, sub }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode }) {
  return (
    <>
      {icon && <span className="action-strip-tile" aria-hidden="true">{icon}</span>}
      <span className="action-strip-text"><strong>{title}</strong>{sub && <small>{sub}</small>}</span>
    </>
  )
}
