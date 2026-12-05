import { useEffect, type ReactNode } from 'react'
import './sheet.css'

export function Sheet({ onClose, label, children, className }: { onClose: () => void; label: string; children: ReactNode; className?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className={`sheet${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={label}>
        <div className="sheet-scroll">
          <div className="sheet-grip" />
          {children}
        </div>
      </div>
    </>
  )
}
