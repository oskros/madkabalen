import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'
import './sheet.css'
import { Close } from './icons'
import { WIDE_QUERY, useVisualViewport } from './media'

type SheetState = { sheet: string; sheetDepth: number }
const depthOf = (s: unknown) => (s as Partial<SheetState> | null)?.sheetDepth ?? 0
const sheetOf = (s: unknown) => (s as Partial<SheetState> | null)?.sheet
const live = new Set<string>()
const open: object[] = []
let backPending = false
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    backPending = false
  })
}
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

export const sheetOnTop = () => live.size > 0 && depthOf(history.state) > 0

function useBackCloses(onClose: () => void) {
  const close = useRef(onClose)
  close.current = onClose
  const id = useRef(Math.random().toString(36).slice(2))
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const me = id.current
    live.add(me)
    let depth = 0
    const claim = () => {
      const top = sheetOf(history.state)
      if (top && top !== me && !live.has(top)) {
        history.replaceState({ ...history.state, sheet: me }, '')
      } else if (top !== me) {
        history.pushState({ ...history.state, sheet: me, sheetDepth: depthOf(history.state) + 1 }, '')
      }
      depth = depthOf(history.state)
    }
    let waiting = backPending
    if (!waiting) claim()
    const onPop = (e: PopStateEvent) => {
      if (waiting) {
        waiting = false
        claim()
        return
      }
      const to = depthOf(e.state)
      if (to >= depth) return
      if (to === depth - 1) history.pushState({ ...e.state, sheet: me, sheetDepth: depth }, '')
      close.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      mounted.current = false
      live.delete(me)
      window.removeEventListener('popstate', onPop)
      setTimeout(() => {
        if (mounted.current || sheetOf(history.state) !== me) return
        backPending = true
        history.back()
      })
    }
  }, [])
}

function clickThrough(x: number, y: number) {
  if (!window.matchMedia(WIDE_QUERY).matches) return
  const under = document.elementsFromPoint(x, y).find((el) => !el.classList.contains('scrim'))
  const target = under?.closest<HTMLElement>('.bar a, .bar button')
  target?.click()
}

export function BackCloses({ onClose }: { onClose: () => void }) {
  useBackCloses(onClose)
  return null
}

const SIZES = { s: 'sheet-s', l: 'sheet-l', xl: 'sheet-xl', full: 'sheet-full' }

function trapTab(e: KeyboardEvent<HTMLDivElement>) {
  const box = e.currentTarget
  if (e.key !== 'Tab' || e.defaultPrevented || !box.contains(e.target as Node)) return
  const all = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0)
  const [first, last] = [all[0], all.at(-1)]
  const at = document.activeElement
  if (!first || !last) {
    e.preventDefault()
  } else if (e.shiftKey && (at === first || at === box)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && at === last) {
    e.preventDefault()
    first.focus()
  }
}

const DRAG_SLOP = 6
const DRAG_CLOSE_MAX = 140
const DRAG_CLOSE_SHARE = 0.35
const FLICK_PX_PER_MS = 0.6
const FLICK_MIN_PX = 24
const SETTLE_MS = 200

function shift(el: HTMLElement | null, y: number, animate: boolean) {
  if (!el) return
  el.style.transition = animate ? `transform ${SETTLE_MS}ms cubic-bezier(.2, .8, .2, 1)` : 'none'
  el.style.transform = y ? `translateY(${y}px)` : ''
  const scrim = el.previousElementSibling as HTMLElement | null
  if (scrim?.classList.contains('scrim')) {
    scrim.style.transition = el.style.transition.replace('transform', 'opacity')
    scrim.style.opacity = y ? String(Math.max(0, 1 - y / el.offsetHeight)) : ''
  }
}

function useDragClose(box: RefObject<HTMLDivElement | null>, on: boolean, close: RefObject<() => void>) {
  const drag = useRef<{ id: number; y: number; dy: number; t: number; v: number; moving: boolean } | null>(null)
  if (!on) return {}
  const end = () => {
    const d = drag.current
    drag.current = null
    const el = box.current
    if (!d?.moving || !el) return
    const far = d.dy >= Math.min(DRAG_CLOSE_MAX, el.offsetHeight * DRAG_CLOSE_SHARE)
    const flick = d.v >= FLICK_PX_PER_MS && d.dy > FLICK_MIN_PX
    if (!far && !flick) return shift(el, 0, true)
    shift(el, el.offsetHeight, true)
    setTimeout(() => {
      flushSync(() => close.current())
      shift(box.current, 0, true)
    }, SETTLE_MS)
  }
  return {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || window.matchMedia(WIDE_QUERY).matches) return
      if ((e.target as Element).closest('button, a, input, select, textarea, [role="menu"]')) return
      drag.current = { id: e.pointerId, y: e.clientY, dy: 0, t: e.timeStamp, v: 0, moving: false }
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current
      if (!d || d.id !== e.pointerId) return
      const dy = e.clientY - d.y
      if (!d.moving) {
        if (dy < -DRAG_SLOP) drag.current = null
        if (dy < DRAG_SLOP) return
        d.moving = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      d.v = (dy - d.dy) / Math.max(1, e.timeStamp - d.t)
      d.dy = dy
      d.t = e.timeStamp
      shift(box.current, Math.max(0, dy), false)
    },
    onPointerUp: end,
    onPointerCancel: () => {
      if (drag.current?.moving) shift(box.current, 0, true)
      drag.current = null
    },
  }
}

/** Every sheet closes from an X in its top corner, except an edit sheet whose `footer` holds Annuller (`closeX={false}`). An edit sheet may instead put its one action, such as Gem, in the top bar (`action`), where it stays in reach above the keyboard. A `page` sheet (default for `xl` and `full`) fills a phone's screen and closes from a small X floating at its top right; other sheets close on a phone by dragging their top bar down. A `bar` holds a control that switches the whole sheet, such as Ret and Tilbehør, at the top bar's left. A sheet whose content unfolds (`grows`) keeps its top edge still on desktop. A `tall` sheet keeps its full height on a phone whatever it holds, so switching what it shows never resizes it. An `aboveBar` sheet opens from the bottom bar and sits above it on a phone, so the bar stays in reach. */
export function Sheet({ onClose, title, label, children, className, style, size, pop = false, popWidth, popBare = false, footer, closeX = true, action, bar, page = size === 'xl' || size === 'full', grows = false, tall = false, aboveBar = false }: {
  onClose: () => void; title?: ReactNode; label?: string; children: ReactNode; className?: string; style?: CSSProperties
  size?: keyof typeof SIZES; pop?: boolean; popWidth?: string; popBare?: boolean; footer?: ReactNode; closeX?: boolean; action?: ReactNode; bar?: ReactNode; page?: boolean; grows?: boolean; tall?: boolean; aboveBar?: boolean
}) {
  useBackCloses(onClose)
  const close = useRef(onClose)
  close.current = onClose
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
  const dragProps = useDragClose(box, !page, close)
  useVisualViewport(box, true, (el, vv) => {
    const zoomed = Math.abs(vv.scale - 1) > 0.01
    const inset = zoomed ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    el.style.setProperty('--sheet-kb', `${inset}px`)
    el.style.setProperty('--sheet-vvh', `${Math.round(zoomed ? window.innerHeight : vv.height)}px`)
    el.style.setProperty('--sheet-vvtop', `${zoomed ? 0 : Math.round(vv.offsetTop)}px`)
  })
  useEffect(() => {
    const me = {}
    open.push(me)
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true })
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && open.at(-1) === me) close.current()
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      open.splice(open.indexOf(me), 1)
      document.removeEventListener('keydown', onKey)
      if (open.length === 0) document.body.style.overflow = ''
      const lost = !document.activeElement || document.activeElement === document.body
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <>
      <div className="scrim" onClick={(e) => {
        onClose()
        if (pop) clickThrough(e.clientX, e.clientY)
      }} />
      <div ref={box} tabIndex={-1} onKeyDown={trapTab} className={['sheet', size && SIZES[size], page && 'sheet-page', grows && 'sheet-grows', tall && 'sheet-tall', aboveBar && 'sheet-above-bar', pop && 'pop', pop && popBare && 'pop-bare', className].filter(Boolean).join(' ')} style={popWidth ? { ...style, '--pop-w': popWidth } as CSSProperties : style} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={label ? undefined : titleId}>
        {page && <button type="button" className="sheet-float-x" aria-label="Luk" onClick={onClose}><span><Close /></span></button>}
        <div className={footer ? 'sheet-scroll with-footer' : 'sheet-scroll'}>
          <div className={title ? 'sheet-top' : 'sheet-top bare'} {...dragProps}>
            <div className="sheet-grip" />
            {title && <h2 id={titleId} className="sheet-title">{title}</h2>}
            {bar && <div className="sheet-bar">{bar}</div>}
            {action && <div className="sheet-action">{action}</div>}
            {closeX && <button type="button" className="icon-btn sheet-x" aria-label="Luk" onClick={onClose}><Close /></button>}
          </div>
          {children}
          {footer && <div className="sheet-footer">{footer}</div>}
        </div>
      </div>
    </>
  )
}

/** Asks before something is deleted or left for good: the question as title, what it costs, Annuller and the red action. */
/** `safe` is for a confirmed step that loses nothing, so its button is the plain primary. */
export function ConfirmSheet({ title, label, action, disabled, form, onConfirm, onClose, children, safe = false }: {
  title: string; label?: string; action: ReactNode; disabled?: boolean; form?: string; onConfirm?: () => void; onClose: () => void; children?: ReactNode; safe?: boolean
}) {
  return createPortal(
    <Sheet onClose={onClose} title={title} label={label} size="s" closeX={false} className="confirm-sheet"
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Annuller</button>
        <button type={form ? 'submit' : 'button'} form={form} className={`btn ${safe ? 'primary' : 'danger-fill'}`} disabled={disabled} onClick={onConfirm}>{action}</button>
      </>}>
      {children}
    </Sheet>,
    document.body,
  )
}
