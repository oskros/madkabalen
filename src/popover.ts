import { useEffect, type CSSProperties, type RefObject } from 'react'

const EDGE = 12
const WIDTH = 300

export function placeNear(button: HTMLElement, maxWidth = WIDTH): CSSProperties {
  const r = button.getBoundingClientRect()
  const width = Math.min(maxWidth, window.innerWidth - 2 * EDGE)
  const left = Math.max(EDGE, Math.min(r.left - EDGE, window.innerWidth - width - EDGE))
  const below = r.top < window.innerHeight / 2
  const room = (below ? window.innerHeight - r.bottom : r.top) - 6 - EDGE
  return below ? { left, width, top: r.bottom + 6, maxHeight: room } : { left, width, bottom: window.innerHeight - r.top + 6, maxHeight: room }
}

/** Like placeNear, but the popover ends at the button's right edge. */
export function placeEnd(button: HTMLElement, maxWidth = WIDTH): CSSProperties {
  const at = placeNear(button, maxWidth)
  const width = at.width as number
  return { ...at, left: Math.max(EDGE, button.getBoundingClientRect().right - width) }
}

/** Closes an open popover on a tap outside it or its button, Escape (focus back on the button), page scroll or resize. With `follow`, a page scroll moves it along with its button instead, and closes it only once the button leaves the window. */
export function useDismiss(open: boolean, button: RefObject<HTMLElement | null>, pop: RefObject<HTMLElement | null>, close: () => void, follow?: (button: HTMLElement) => void) {
  useEffect(() => {
    if (!open) return
    const inside = (t: EventTarget | null) => t instanceof Node && (pop.current?.contains(t) || button.current?.contains(t))
    const outside = (e: PointerEvent) => {
      if (!inside(e.target)) close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      button.current?.focus()
    }
    const scroll = (e: Event) => {
      if (e.target instanceof Node && pop.current?.contains(e.target)) return
      const b = button.current
      const r = b?.getBoundingClientRect()
      if (follow && b && r && r.bottom > 0 && r.top < window.innerHeight) follow(b)
      else close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', close)
    }
  })
}
