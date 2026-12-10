import { useEffect, useState } from 'react'

export const FAB_SLOP = 12
export const FAB_TOP = 24

export type FabScroll = { collapsed: boolean; anchor: number }

export function nextFab(prev: FabScroll, y: number): FabScroll {
  if (y <= FAB_TOP) return { collapsed: false, anchor: y }
  if (prev.collapsed) {
    if (prev.anchor - y > FAB_SLOP) return { collapsed: false, anchor: y }
    return y > prev.anchor ? { collapsed: true, anchor: y } : prev
  }
  if (y - prev.anchor > FAB_SLOP) return { collapsed: true, anchor: y }
  return y < prev.anchor ? { collapsed: false, anchor: y } : prev
}

export function useFabCollapsed(on: boolean) {
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    if (!on) {
      setCollapsed(false)
      return
    }
    let state: FabScroll = { collapsed: false, anchor: window.scrollY }
    let frame = 0
    const update = () => {
      frame = 0
      state = nextFab(state, window.scrollY)
      setCollapsed(state.collapsed)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [on])
  return collapsed
}
