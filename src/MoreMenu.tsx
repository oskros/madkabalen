import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { More } from './icons'
import { placeNear, useDismiss } from './popover'

export function MenuItem({ icon, danger, disabled, hint, onClick, children }: { icon: ReactNode; danger?: boolean; disabled?: boolean; hint?: string; onClick: () => void; children: string }) {
  const hintId = useId()
  return (
    <button type="button" role="menuitem" className={`more-item${danger ? ' danger' : ''}`} disabled={disabled} onClick={onClick}
      aria-label={hint ? children : undefined} aria-describedby={hint ? hintId : undefined}>
      {icon}
      {hint ? <span className="more-text"><span>{children}</span><small id={hintId}>{hint}</small></span> : children}
    </button>
  )
}

/** `label` names both the ⋮ and its menu, so a list of cards can say which card each belongs to. */
export function MoreMenu({ children, label = 'Mere', className, disabled, onOpen }: { children: ReactNode; label?: string; className?: string; disabled?: boolean; onOpen?: () => void }) {
  const [place, setPlace] = useState<CSSProperties | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()
  const open = place !== null
  const close = () => setPlace(null)
  useDismiss(open, button, pop, close, (b) => setPlace(placeNear(b, 260)))

  const items = () => [...(pop.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])]
  useLayoutEffect(() => {
    if (open) items()[0]?.focus()
  }, [open])

  const onKey = (e: KeyboardEvent) => {
    const all = items()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const go = (n: number) => {
      e.preventDefault()
      all[(n + all.length) % all.length]?.focus()
    }
    if (e.key === 'ArrowDown') go(at + 1)
    else if (e.key === 'ArrowUp') go(at - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(all.length - 1)
    else if (e.key === 'Tab') close()
  }

  return (
    <>
      <button ref={button} type="button" className={['icon-btn quiet small more-btn', className].filter(Boolean).join(' ')} aria-label={label} title="Mere" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        disabled={disabled} onClick={() => {
          if (!open) onOpen?.()
          setPlace(open || !button.current ? null : placeNear(button.current, 260))
        }}>
        <More />
      </button>
      {open && (
        <div ref={pop} id={id} role="menu" aria-label={label} className="more-menu" style={place} onKeyDown={onKey} onClick={(e) => (e.target as HTMLElement).closest('[role="menuitem"]') && close()}>
          {children}
        </div>
      )}
    </>
  )
}
