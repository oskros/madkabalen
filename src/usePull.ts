import { useEffect, useRef, useState } from 'react'
import { pullDirection, pullOffset, pullReady } from './syncStatus'

export type Pull = { offset: number; phase: 'idle' | 'pulling' | 'refreshing' }

const ignored = 'input, textarea, select, [contenteditable="true"], [role="dialog"], .toast'

export function usePullToRefresh(enabled: boolean, onRefresh: () => Promise<unknown>): Pull {
  const [pull, setPull] = useState<Pull>({ offset: 0, phase: 'idle' })
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh
  const busy = useRef(false)

  useEffect(() => {
    if (!enabled) return
    const root = document.documentElement
    root.classList.add('pull-scope')
    let start: { x: number; y: number } | null = null
    let mode: 'pull' | 'other' | null = null
    let offset = 0

    const reset = () => {
      start = null
      mode = null
      offset = 0
    }
    const onStart = (e: TouchEvent) => {
      reset()
      if (busy.current || e.touches.length !== 1 || window.scrollY > 0) return
      if (document.querySelector('[aria-modal="true"]')) return
      if (e.target instanceof Element && e.target.closest(ignored)) return
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    const onMove = (e: TouchEvent) => {
      if (!start || mode === 'other') return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (mode === null) {
        mode = pullDirection(dx, dy)
        if (mode !== 'pull') return
      }
      if (window.scrollY > 0 || e.touches.length !== 1) {
        mode = 'other'
        offset = 0
        setPull({ offset: 0, phase: 'idle' })
        return
      }
      offset = pullOffset(dy)
      setPull({ offset, phase: 'pulling' })
    }
    const onEnd = () => {
      const fire = mode === 'pull' && pullReady(offset)
      const wasPulling = mode === 'pull'
      reset()
      if (!fire) {
        if (wasPulling) setPull({ offset: 0, phase: 'idle' })
        return
      }
      busy.current = true
      setPull({ offset: 0, phase: 'refreshing' })
      refresh.current().finally(() => {
        busy.current = false
        setPull({ offset: 0, phase: 'idle' })
      })
    }
    const onCancel = () => {
      const wasPulling = mode === 'pull'
      reset()
      if (wasPulling) setPull({ offset: 0, phase: 'idle' })
    }

    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      root.classList.remove('pull-scope')
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onCancel)
      setPull((p) => (p.phase === 'pulling' ? { offset: 0, phase: 'idle' } : p))
    }
  }, [enabled])

  return pull
}
