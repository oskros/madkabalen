import { useEffect, useRef, useState } from 'react'
import { dateAt, edgeScroll, type Box } from './dinnerDrag'

type DinnerDrag = { from: string; to: string | null; ok: Set<string> }

const holdMs = 350
const holdSlop = 8
const mouseSlop = 5
const clickGuardMs = 400
const notFromHere = '.day-actions, .side-remove, .add-side, .hidden-note button, .rate-btn, .empty-remove'

export function useDinnerDrag(enabled: boolean, targets: (from: string) => Set<string>, onDrop: (from: string, to: string) => void) {
  const [root, rootRef] = useState<HTMLElement | null>(null)
  const [drag, setDrag] = useState<DinnerDrag | null>(null)
  const latest = useRef({ enabled, targets, onDrop })
  latest.current = { enabled, targets, onDrop }
  const cancel = useRef(() => {})

  useEffect(() => {
    if (!root) return
    type Press = { id: number; x: number; y: number; el: HTMLElement; from: string; mouse: boolean; timer?: number }
    type Live = Press & { ok: Set<string>; to: string | null; px: number; py: number; scrollY: number; frame: number }
    let press: Press | null = null
    let live: Live | null = null
    let guardUntil = 0

    const boxes = (skip: HTMLElement): Box[] =>
      Array.from(root.querySelectorAll<HTMLElement>('li[data-date]')).filter((el) => el !== skip).map((el) => {
        const r = el.getBoundingClientRect()
        return { date: el.dataset.date!, left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      })

    const place = () => {
      if (!live) return
      const dx = live.px - live.x
      const dy = live.py - live.y + (window.scrollY - live.scrollY)
      live.el.style.transform = `translate(${dx}px, ${dy}px)`
      const hit = dateAt(boxes(live.el), live.px, live.py)
      const to = hit && live.ok.has(hit) ? hit : null
      if (to === live.to) return
      live.to = to
      setDrag({ from: live.from, to, ok: live.ok })
    }

    const tick = () => {
      if (!live) return
      const step = edgeScroll(live.py, window.innerHeight)
      if (step) {
        window.scrollBy(0, step)
        place()
      }
      live.frame = requestAnimationFrame(tick)
    }

    const pickUp = (p: Press) => {
      clearTimeout(p.timer)
      press = null
      const ok = latest.current.targets(p.from)
      live = { ...p, ok, to: null, px: p.x, py: p.y, scrollY: window.scrollY, frame: 0 }
      document.getSelection()?.removeAllRanges()
      document.body.classList.add('dinner-dragging')
      if (!p.mouse) navigator.vibrate?.(10)
      setDrag({ from: p.from, to: null, ok })
      live.frame = requestAnimationFrame(tick)
    }

    const stop = (commit: boolean) => {
      if (press) clearTimeout(press.timer)
      press = null
      if (!live) return
      const { el, from, to, frame } = live
      live = null
      cancelAnimationFrame(frame)
      el.style.transform = ''
      document.body.classList.remove('dinner-dragging')
      guardUntil = Date.now() + clickGuardMs
      setDrag(null)
      if (commit && to && to !== from) latest.current.onDrop(from, to)
    }
    cancel.current = () => stop(false)

    const onDown = (e: PointerEvent) => {
      if (!latest.current.enabled || press || live || !e.isPrimary) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const target = e.target as HTMLElement
      const el = target.closest<HTMLElement>('li[data-drag]')
      if (!el || !root.contains(el) || target.closest(notFromHere)) return
      const p: Press = { id: e.pointerId, x: e.clientX, y: e.clientY, el, from: el.dataset.drag!, mouse: e.pointerType === 'mouse' }
      if (!p.mouse) p.timer = window.setTimeout(() => press === p && pickUp(p), holdMs)
      press = p
    }

    const onMove = (e: PointerEvent) => {
      if (press && e.pointerId === press.id) {
        const far = Math.hypot(e.clientX - press.x, e.clientY - press.y)
        if (press.mouse && far > mouseSlop) pickUp(press)
        else if (!press.mouse && far > holdSlop) stop(false)
      }
      if (live && e.pointerId === live.id) {
        live.px = e.clientX
        live.py = e.clientY
        place()
      }
    }

    const onUp = (e: PointerEvent) => {
      if (live && e.pointerId === live.id) stop(true)
      else if (press && e.pointerId === press.id) stop(false)
    }
    const onCancel = (e: PointerEvent) => {
      if ((live ?? press)?.id === e.pointerId) stop(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !live) return
      e.preventDefault()
      e.stopPropagation()
      stop(false)
    }
    const onTouchMove = (e: TouchEvent) => {
      if (live && e.cancelable) e.preventDefault()
    }
    const onContext = (e: Event) => {
      if (press || live) e.preventDefault()
    }
    const onClick = (e: MouseEvent) => {
      if (Date.now() > guardUntil) return
      guardUntil = 0
      e.preventDefault()
      e.stopPropagation()
    }

    root.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey, true)
    root.addEventListener('touchmove', onTouchMove, { passive: false })
    root.addEventListener('contextmenu', onContext)
    root.addEventListener('click', onClick, true)
    return () => {
      stop(false)
      cancel.current = () => {}
      root.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey, true)
      root.removeEventListener('touchmove', onTouchMove)
      root.removeEventListener('contextmenu', onContext)
      root.removeEventListener('click', onClick, true)
    }
  }, [root])

  useEffect(() => {
    if (!enabled) cancel.current()
  }, [enabled])

  return { rootRef, drag }
}
