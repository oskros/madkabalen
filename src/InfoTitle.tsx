import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Info } from './icons'

export const infoTitleId = (id: string) => `${id}-title`
export const infoTextId = (id: string) => `${id}-info`

const EDGE = 12
const WIDTH = 300

function placeNear(button: HTMLElement): CSSProperties {
  const r = button.getBoundingClientRect()
  const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE)
  const left = Math.max(EDGE, Math.min(r.left - EDGE, window.innerWidth - width - EDGE))
  const below = r.top < window.innerHeight / 2
  return below ? { left, width, top: r.bottom + 6 } : { left, width, bottom: window.innerHeight - r.top + 6 }
}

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

  useEffect(() => {
    if (!open) return
    const close = () => toggle(false)
    const outside = (e: PointerEvent) => {
      const t = e.target as Node
      if (!pop.current?.contains(t) && !button.current?.contains(t)) close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      button.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  })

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
