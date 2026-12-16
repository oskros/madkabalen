import { useEffect, useState, type CSSProperties, type RefObject } from 'react'

export const WIDE_QUERY = '(min-width: 760px)'
export const RAIL_QUERY = '(min-width: 1024px)'
export const TOUCH_QUERY = '(pointer: coarse)'

function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setMatch(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return match
}

export const useWide = () => useMedia(WIDE_QUERY)
export const useRail = () => useMedia(RAIL_QUERY)
export const useTouch = () => useMedia(TOUCH_QUERY)

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function popAnchor(el: Element, gap: number, room?: number): CSSProperties {
  const r = el.getBoundingClientRect()
  const right = window.innerWidth - r.right
  if (room === undefined) return { '--pop-top': `${r.bottom + gap}px`, '--pop-right': `${right}px` } as CSSProperties
  const top = Math.max(16, Math.min(r.bottom + gap, window.innerHeight - room - 16))
  return { '--pop-top': `${top}px`, '--pop-right': `${Math.max(16, right)}px` } as CSSProperties
}

export function useVisualViewport(el: RefObject<HTMLElement | null>, on: boolean, apply: (el: HTMLElement, vv: VisualViewport) => void) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!on || !vv) return
    const update = () => {
      if (el.current) apply(el.current, vv)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [el, on])
}
