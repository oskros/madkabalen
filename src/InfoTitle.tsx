import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Info } from './icons'
import { placeNear, useDismiss } from './popover'

export const infoTitleId = (id: string) => `${id}-title`
export const infoTextId = (id: string) => `${id}-info`

export function InfoTitle({ id, title, info, heading = false, onToggle }: {
  id: string
  title: string
  info: ReactNode
  heading?: boolean
  onToggle?: (open: boolean) => void
}) {
  const [place, setPlace] = useState<CSSProperties | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const leave = useRef<number | undefined>(undefined)
  const byHover = useRef(false)
  const open = place !== null
  const Title = heading ? 'h3' : 'span'

  const toggle = (next: boolean) => {
    clearTimeout(leave.current)
    if (!next) byHover.current = false
    setPlace(next && button.current ? placeNear(button.current) : null)
    onToggle?.(next)
  }

  const hoverOut = () => {
    clearTimeout(leave.current)
    leave.current = window.setTimeout(() => toggle(false), 150)
  }

  useEffect(() => () => clearTimeout(leave.current), [])

  useDismiss(open, button, pop, () => toggle(false))

  return (
    <Title className="row-title">
      <span id={infoTitleId(id)}>{title}</span>
      <button
        ref={button}
        type="button"
        className="info-btn"
        aria-label={`Om ${title.toLowerCase()}`}
        aria-expanded={open}
        aria-controls={infoTextId(id)}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (byHover.current) byHover.current = false
          else toggle(!open)
        }}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return
          clearTimeout(leave.current)
          if (!open) {
            byHover.current = true
            toggle(true)
          }
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && byHover.current && hoverOut()}
      >
        <Info />
      </button>
      {open && createPortal(
        <div ref={pop} id={infoTextId(id)} role="note" className="info-pop" style={place} onClick={(e) => e.stopPropagation()}
          onPointerEnter={() => clearTimeout(leave.current)} onPointerLeave={(e) => e.pointerType === 'mouse' && byHover.current && hoverOut()}>{info}</div>,
        document.body,
      )}
    </Title>
  )
}
