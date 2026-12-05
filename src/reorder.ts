import { useEffect, useRef, useState } from 'react'

export type Drag = { from: number; to: number; dx: number; dy: number }

const HOLD_MS = 380
const SLOP = 8

export function useReorder(enabled: boolean, onMove: (from: number, to: number) => void) {
  const [list, listRef] = useState<HTMLOListElement | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const move = useRef(onMove)
  move.current = onMove
  const on = useRef(enabled)
  on.current = enabled

  useEffect(() => {
    if (!list) return
    type Pending = { pointer: number; x: number; y: number; index: number; mouse: boolean; timer?: number }
    type Active = { pointer: number; x: number; y: number; from: number; to: number; centers: { x: number; y: number }[] }
    let pending: Pending | null = null
    let active: Active | null = null
    let swallowClick = false

    const cards = () => Array.from(list.children) as HTMLElement[]

    const start = (p: Pending) => {
      const centers = cards().map((el) => {
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      })
      active = { pointer: p.pointer, x: p.x, y: p.y, from: p.index, to: p.index, centers }
      pending = null
      document.body.classList.add('reordering')
      navigator.vibrate?.(15)
      setDrag({ from: p.index, to: p.index, dx: 0, dy: 0 })
    }

    const stop = () => {
      if (pending?.timer) clearTimeout(pending.timer)
      pending = null
      active = null
      document.body.classList.remove('reordering')
      setDrag(null)
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || active || !on.current) return
      const card = (e.target as HTMLElement).closest('li')
      if (!card || card.parentElement !== list) return
      const index = cards().indexOf(card)
      const p: Pending = { pointer: e.pointerId, x: e.clientX, y: e.clientY, index, mouse: e.pointerType === 'mouse' }
      if (!p.mouse) p.timer = window.setTimeout(() => pending === p && start(p), HOLD_MS)
      pending = p
    }

    const onMovePointer = (e: PointerEvent) => {
      if (pending && e.pointerId === pending.pointer) {
        const far = Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > SLOP
        if (far && pending.mouse) start(pending)
        else if (far) stop()
      }
      if (!active || e.pointerId !== active.pointer) return
      const dx = e.clientX - active.x
      const dy = e.clientY - active.y
      const here = { x: active.centers[active.from].x + dx, y: active.centers[active.from].y + dy }
      let to = active.from
      let best = Infinity
      active.centers.forEach((c, i) => {
        const d = Math.hypot(c.x - here.x, c.y - here.y)
        if (d < best) {
          best = d
          to = i
        }
      })
      active.to = to
      setDrag({ from: active.from, to, dx, dy })
    }

    const onUp = (e: PointerEvent) => {
      if (active && e.pointerId === active.pointer) {
        const { from, to } = active
        swallowClick = true
        setTimeout(() => (swallowClick = false), 0)
        stop()
        if (from !== to) move.current(from, to)
      } else if (pending && e.pointerId === pending.pointer) {
        stop()
      }
    }

    const onTouchMove = (e: TouchEvent) => active && e.cancelable && e.preventDefault()
    const onContext = (e: Event) => (pending || active) && e.preventDefault()
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
      e.stopPropagation()
    }

    list.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMovePointer)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', stop)
    list.addEventListener('touchmove', onTouchMove, { passive: false })
    list.addEventListener('contextmenu', onContext)
    list.addEventListener('click', onClick, true)
    return () => {
      stop()
      list.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMovePointer)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', stop)
      list.removeEventListener('touchmove', onTouchMove)
      list.removeEventListener('contextmenu', onContext)
      list.removeEventListener('click', onClick, true)
    }
  }, [list])

  return { listRef, drag }
}

export function moved<T>(items: T[], from: number, to: number): T[] {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}
