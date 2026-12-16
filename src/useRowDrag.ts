import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { edgeScroll } from './dinnerDrag'
import { reducedMotion } from './media'

const HOLD_MS = 250
const HOLD_SLOP = 8
const MOUSE_SLOP = 5
const SLIDE_MS = 150

function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p
  }
  return document.scrollingElement as HTMLElement
}

/** The part of the scroller the list shows through: inside the viewport and clear of sticky bars, such as a sheet's footer. */
function edgesOf(scroller: HTMLElement): [number, number] {
  const box = scroller.getBoundingClientRect()
  let top = Math.max(box.top, 0)
  let bottom = Math.min(box.bottom, window.innerHeight)
  for (const el of Array.from(scroller.children) as HTMLElement[]) {
    if (getComputedStyle(el).position !== 'sticky') continue
    const r = el.getBoundingClientRect()
    if (r.top + r.height / 2 < (top + bottom) / 2) top = Math.max(top, r.bottom)
    else bottom = Math.min(bottom, r.top)
  }
  return [top, bottom]
}

/**
 * Drags a row of a list by its grip (`[data-grip]` inside `li[data-row]`) to another place in the same list. A mouse
 * drags at once; a finger holds the grip first, so a swipe that starts on it still scrolls. `onDrop` gets the row's
 * key and its slot among the list's other items (`li` children, headings included). A tap on the grip stays a tap.
 */
export function useRowDrag(onDrop: (key: string, slot: number) => void) {
  const [root, rootRef] = useState<HTMLElement | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const drop = useRef(onDrop)
  drop.current = onDrop

  useEffect(() => {
    if (!root) return
    type Press = { id: number; x: number; y: number; row: HTMLElement; mouse: boolean; timer?: number }
    type Live = Press & {
      py: number; scroller: HTMLElement; scroll0: number; edges: [number, number]; others: HTMLElement[]; mids: number[]; from: number; mid: number
      step: number; lo: number; hi: number; slot: number; frame: number; still: boolean
    }
    let press: Press | null = null
    let live: Live | null = null
    let swallow = false

    const slide = (el: HTMLElement, y: number, still: boolean) => {
      el.style.transition = still ? 'none' : `transform ${SLIDE_MS}ms ease`
      el.style.transform = y ? `translateY(${y}px)` : ''
    }

    const place = () => {
      if (!live) return
      const dy = live.py - live.y + live.scroller.scrollTop - live.scroll0
      live.row.style.transform = `translateY(${dy}px)`
      const centre = live.mid + dy
      const slot = Math.min(live.hi, Math.max(live.lo, live.mids.filter((m) => m < centre).length))
      if (slot === live.slot) return
      live.slot = slot
      live.others.forEach((el, k) => {
        const y = k >= slot && k < live!.from ? live!.step : k < slot && k >= live!.from ? -live!.step : 0
        if (y || el.style.transform) slide(el, y, live!.still)
      })
    }

    const tick = () => {
      if (!live) return
      const [top, bottom] = live.edges
      const step = edgeScroll(live.py - top, bottom - top)
      if (step && Math.sign(step) === Math.sign(live.py - live.y)) {
        live.scroller.scrollTop += step
        place()
      }
      live.frame = requestAnimationFrame(tick)
    }

    const pickUp = (p: Press) => {
      clearTimeout(p.timer)
      press = null
      const items = Array.from(root.children) as HTMLElement[]
      const from = items.indexOf(p.row)
      if (from < 0) return
      const others = items.filter((el) => el !== p.row)
      const box = p.row.getBoundingClientRect()
      const next = items[from + 1]?.getBoundingClientRect()
      const gap = next ? next.top - box.bottom : parseFloat(getComputedStyle(root).rowGap) || 0
      const pinned = others.at(-1)?.hasAttribute('data-pin') ? others.length - 1 : others.length
      live = {
        ...p, py: p.y, scroller: scrollerOf(root), scroll0: 0, edges: [0, 0], others, from, mid: (box.top + box.bottom) / 2,
        mids: others.map((el) => {
          const r = el.getBoundingClientRect()
          return (r.top + r.bottom) / 2
        }),
        step: box.height + gap, lo: others[0]?.hasAttribute('data-head') ? 1 : 0, hi: pinned, slot: from, frame: 0, still: reducedMotion(),
      }
      live.scroll0 = live.scroller.scrollTop
      live.edges = edgesOf(live.scroller)
      document.getSelection()?.removeAllRanges()
      p.row.classList.add('lifted')
      root.classList.add('row-dragging')
      if (!p.mouse) navigator.vibrate?.(10)
      setDragging(p.row.dataset.row!)
      live.frame = requestAnimationFrame(tick)
    }

    const stop = (commit: boolean) => {
      if (press) clearTimeout(press.timer)
      press = null
      if (!live) return
      const l = live
      live = null
      cancelAnimationFrame(l.frame)
      swallow = true
      window.setTimeout(() => (swallow = false), 400)
      const reset = () => {
        l.row.classList.remove('lifted')
        root.classList.remove('row-dragging')
        for (const el of [l.row, ...l.others]) slide(el, 0, true)
      }
      if (commit && l.slot !== l.from) {
        flushSync(() => {
          drop.current(l.row.dataset.row!, l.slot)
          setDragging(null)
        })
        reset()
      } else {
        reset()
        setDragging(null)
      }
    }

    const onDown = (e: PointerEvent) => {
      if (press || live || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
      const grip = (e.target as HTMLElement).closest('[data-grip]')
      const row = grip?.closest<HTMLElement>('li[data-row]')
      if (!row || row.parentElement !== root) return
      const p: Press = { id: e.pointerId, x: e.clientX, y: e.clientY, row, mouse: e.pointerType === 'mouse' }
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
        live.py = e.clientY
        place()
      }
    }
    const onUp = (e: PointerEvent) => {
      if ((live ?? press)?.id === e.pointerId) stop(Boolean(live))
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
      if (!swallow) return
      swallow = false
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

  return { rootRef, dragging }
}
