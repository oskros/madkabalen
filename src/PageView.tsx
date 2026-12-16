import { useRef, useState, type PointerEvent } from 'react'
import './pageView.css'
import { Minus, Plus } from './icons'

type View = { s: number; x: number; y: number }
type Pinch = { dist: number; mid: { x: number; y: number }; from: View }

const ZOOM_MAX = 5
const ZOOM_STEP = 1.6
const DOUBLE_TAP = 2.5

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

/** The photo of a recipe page to check against: pinch or double-tap to zoom, drag to move once zoomed. */
export function PageView({ src, label }: { src: string; label: string }) {
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 })
  const box = useRef<HTMLDivElement>(null)
  const points = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<Pinch | null>(null)
  const last = useRef<{ x: number; y: number } | null>(null)

  const fit = (v: View): View => {
    const el = box.current
    if (!el || v.s <= 1) return { s: 1, x: 0, y: 0 }
    const w = el.clientWidth
    const h = el.clientHeight
    return { s: v.s, x: Math.min(0, Math.max(w - w * v.s, v.x)), y: Math.min(0, Math.max(h - h * v.s, v.y)) }
  }
  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const zoomAt = (to: number, at: { x: number; y: number }, from = view) => {
    const s = Math.min(ZOOM_MAX, Math.max(1, to))
    return fit({ s, x: at.x - ((at.x - from.x) / from.s) * s, y: at.y - ((at.y - from.y) / from.s) * s })
  }
  const centre = () => ({ x: (box.current?.clientWidth ?? 0) / 2, y: (box.current?.clientHeight ?? 0) / 2 })

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    points.current.set(e.pointerId, local(e))
    last.current = local(e)
    if (points.current.size === 2) {
      const [a, b] = [...points.current.values()]
      pinch.current = { dist: distance(a, b), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, from: view }
    }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!points.current.has(e.pointerId)) return
    const p = local(e)
    points.current.set(e.pointerId, p)
    if (pinch.current && points.current.size === 2) {
      const [a, b] = [...points.current.values()]
      const { dist, mid, from } = pinch.current
      setView(zoomAt(from.s * (distance(a, b) / dist), mid, from))
    } else if (points.current.size === 1 && view.s > 1 && last.current) {
      const dx = p.x - last.current.x
      const dy = p.y - last.current.y
      setView((v) => fit({ ...v, x: v.x + dx, y: v.y + dy }))
    }
    last.current = p
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    points.current.delete(e.pointerId)
    if (points.current.size < 2) pinch.current = null
    last.current = points.current.size ? [...points.current.values()][0] : null
  }

  return (
    <figure className="page-view" aria-label={label}>
      <div ref={box} className={`page-view-box${view.s > 1 ? ' zoomed' : ''}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onDoubleClick={(e) => setView(view.s > 1 ? { s: 1, x: 0, y: 0 } : zoomAt(DOUBLE_TAP, local(e)))}>
        <img src={src} alt={label} draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }} />
      </div>
      <div className="page-view-zoom">
        <button type="button" className="icon-btn small" aria-label="Zoom ud" disabled={view.s <= 1} onClick={() => setView(zoomAt(view.s / ZOOM_STEP, centre()))}><Minus /></button>
        <button type="button" className="icon-btn small" aria-label="Zoom ind" disabled={view.s >= ZOOM_MAX} onClick={() => setView(zoomAt(view.s * ZOOM_STEP, centre()))}><Plus /></button>
      </div>
    </figure>
  )
}
