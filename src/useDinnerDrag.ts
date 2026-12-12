import { useEffect, useRef, useState } from 'react'
import { dateAt, edgeScroll, offsets, scrolled, within, type Box } from './dinnerDrag'
import { reducedMotion } from './media'

type DinnerDrag = { from: string; to: string | null; ok: Set<string> }
type Moves = (from: string, to: string) => [string, string][]

const HOLD_MS = 350
const HOLD_SLOP = 8
const MOUSE_SLOP = 5
const CLICK_GUARD_MS = 400
const SLIDE_MS = 180
const NOT_FROM_HERE = '.day-actions, .add-side, .retired-note button, .stuck-note button, .empty-tools, .rate-btn'

export function useDinnerDrag(enabled: boolean, targets: (from: string) => Set<string>, preview: Moves, onDrop: (from: string, to: string) => boolean) {
  const [root, rootRef] = useState<HTMLElement | null>(null)
  const [drag, setDrag] = useState<DinnerDrag | null>(null)
  const latest = useRef({ enabled, targets, preview, onDrop })
  latest.current = { enabled, targets, preview, onDrop }
  const cancel = useRef(() => {})

  useEffect(() => {
    if (!root) return
    type Press = { id: number; x: number; y: number; el: HTMLElement; from: string; mouse: boolean; timer?: number }
    type Live = Press & { ok: Set<string>; to: string | null; px: number; py: number; scrollY: number; frame: number; home: Box[]; cards: HTMLElement[]; still: boolean }
    let press: Press | null = null
    let live: Live | null = null
    let guardUntil = 0
    let settle = 0

    const cardsIn = () => Array.from(root.querySelectorAll<HTMLElement>('li[data-date]'))
    const slide = (el: HTMLElement, x: number, y: number, still: boolean) => {
      el.style.transition = still ? 'none' : `transform ${SLIDE_MS}ms ease, opacity 120ms`
      el.style.transform = x || y ? `translate(${x}px, ${y}px)` : ''
    }
    const settleLater = () => {
      clearTimeout(settle)
      settle = window.setTimeout(() => {
        if (!live) cardsIn().forEach((el) => (el.style.transition = ''))
      }, SLIDE_MS + 40)
    }

    const shift = (l: Live) => {
      const moved = offsets(l.home, l.to ? latest.current.preview(l.from, l.to) : [], l.from)
      for (const el of l.cards) {
        if (el === l.el) continue
        const o = moved.get(el.dataset.date!)
        if (o || el.style.transform) slide(el, o?.x ?? 0, o?.y ?? 0, l.still)
      }
    }

    const place = () => {
      if (!live) return
      const scrollBy = window.scrollY - live.scrollY
      live.el.style.transform = `translate(${live.px - live.x}px, ${live.py - live.y + scrollBy}px)`
      const boxes = scrolled(live.home, scrollBy)
      const hit = dateAt(boxes, live.px, live.py)
      const to = hit ? (live.ok.has(hit) ? hit : null) : within(boxes, live.px, live.py) ? live.to : null
      if (to === live.to) return
      live.to = to
      shift(live)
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
      clearTimeout(settle)
      press = null
      const ok = latest.current.targets(p.from)
      const cards = cardsIn()
      cards.forEach((el) => {
        el.style.transition = ''
        el.style.transform = ''
      })
      const home = cards.map((el) => {
        const r = el.getBoundingClientRect()
        return { date: el.dataset.date!, left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      })
      const still = reducedMotion()
      live = { ...p, ok, to: null, px: p.x, py: p.y, scrollY: window.scrollY, frame: 0, home, cards, still }
      document.getSelection()?.removeAllRanges()
      document.body.classList.add('dinner-dragging')
      if (!p.mouse) navigator.vibrate?.(10)
      setDrag({ from: p.from, to: null, ok })
      live.frame = requestAnimationFrame(tick)
    }

    const land = (to: string, from: DOMRect) => {
      requestAnimationFrame(() => {
        const el = root.querySelector<HTMLElement>(`li[data-date="${to}"]`)
        if (!el) return
        const r = el.getBoundingClientRect()
        slide(el, from.left - r.left, from.top - r.top, true)
        el.getBoundingClientRect()
        slide(el, 0, 0, false)
        settleLater()
      })
    }

    const stop = (commit: boolean) => {
      if (press) clearTimeout(press.timer)
      press = null
      if (!live) return
      const l = live
      live = null
      cancelAnimationFrame(l.frame)
      document.body.classList.remove('dinner-dragging')
      guardUntil = Date.now() + CLICK_GUARD_MS
      setDrag(null)
      const dropped = l.el.getBoundingClientRect()
      if (commit && l.to && latest.current.onDrop(l.from, l.to)) {
        l.cards.forEach((el) => slide(el, 0, 0, true))
        if (!l.still) land(l.to, dropped)
      } else {
        l.cards.forEach((el) => el.style.transform && slide(el, 0, 0, l.still))
      }
      settleLater()
    }
    cancel.current = () => stop(false)

    const onDown = (e: PointerEvent) => {
      if (!latest.current.enabled || press || live || !e.isPrimary) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const target = e.target as HTMLElement
      const el = target.closest<HTMLElement>('li[data-drag]')
      if (!el || !root.contains(el) || target.closest(NOT_FROM_HERE)) return
      const p: Press = { id: e.pointerId, x: e.clientX, y: e.clientY, el, from: el.dataset.drag!, mouse: e.pointerType === 'mouse' }
      if (!p.mouse) p.timer = window.setTimeout(() => press === p && pickUp(p), HOLD_MS)
      press = p
    }

    const onMove = (e: PointerEvent) => {
      if (press && e.pointerId === press.id) {
        const far = Math.hypot(e.clientX - press.x, e.clientY - press.y)
        if (press.mouse && far > MOUSE_SLOP) pickUp(press)
        else if (!press.mouse && far > HOLD_SLOP) stop(false)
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
      clearTimeout(settle)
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
