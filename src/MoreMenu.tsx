import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Grip, More } from './icons'
import { placeEnd, placeNear, useDismiss } from './popover'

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

/**
 * `label` names both the ⋮ and its menu, so a list of cards can say which card each belongs to. A `grip` menu shows a
 * grip instead, for a row that is also dragged by it (see useRowDrag).
 */
/** `raised`: a circled button the size of the bell, for a page header. The menu then ends at the button's right edge. */
export function MoreMenu({ children, label = 'Mere', className, disabled, onOpen, grip = false, raised = false }: { children: ReactNode; label?: string; className?: string; disabled?: boolean; onOpen?: () => void; grip?: boolean; raised?: boolean }) {
  const [place, setPlace] = useState<CSSProperties | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()
  const open = place !== null
  const close = () => setPlace(null)
  const placeAt = (b: HTMLElement) => (raised ? placeEnd(b, 260) : placeNear(b, 260))
  useDismiss(open, button, pop, close, (b) => setPlace(placeAt(b)))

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
      <button ref={button} type="button" className={[raised ? 'icon-btn large more-btn' : 'icon-btn quiet small more-btn', grip && 'grip', className].filter(Boolean).join(' ')} aria-label={label} title={grip ? 'Træk for at flytte' : 'Mere'} data-grip={grip || undefined} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        disabled={disabled} onClick={() => {
          if (!open) onOpen?.()
          setPlace(open || !button.current ? null : placeAt(button.current))
        }}>
        {grip ? <Grip /> : <More />}
      </button>
      {open && (
        <div ref={pop} id={id} role="menu" aria-label={label} className="more-menu" style={place} onKeyDown={onKey} onClick={(e) => (e.target as HTMLElement).closest('[role="menuitem"]') && close()}>
          {children}
        </div>
      )}
    </>
  )
}
