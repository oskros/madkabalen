import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './sheet.css'
import { Close, Left } from './icons'
import { WIDE_QUERY, useVisualViewport } from './media'

type SheetState = { sheet: string; sheetDepth: number }
const depthOf = (s: unknown) => (s as Partial<SheetState> | null)?.sheetDepth ?? 0
const sheetOf = (s: unknown) => (s as Partial<SheetState> | null)?.sheet
const live = new Set<string>()
const open: object[] = []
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
    const top = sheetOf(history.state)
    if (top && top !== me && !live.has(top)) {
      history.replaceState({ ...history.state, sheet: me }, '')
    } else if (top !== me) {
      history.pushState({ ...history.state, sheet: me, sheetDepth: depthOf(history.state) + 1 }, '')
    }
    const depth = depthOf(history.state)
    const onPop = (e: PopStateEvent) => {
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
        if (!mounted.current && sheetOf(history.state) === me) history.back()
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

/** Every sheet closes from an X in its top corner, except an edit sheet whose `footer` holds Annuller (`closeX={false}`). An edit sheet may instead put its one action, such as Gem, in the top bar (`action`), where it stays in reach above the keyboard. A `page` sheet (default for `xl` and `full`) fills a phone's screen and closes from a back arrow before its title. */
export function Sheet({ onClose, title, label, children, className, style, size, pop = false, popWidth, popBare = false, footer, closeX = true, action, page = size === 'xl' || size === 'full' }: {
  onClose: () => void; title?: ReactNode; label?: string; children: ReactNode; className?: string; style?: CSSProperties
  size?: keyof typeof SIZES; pop?: boolean; popWidth?: string; popBare?: boolean; footer?: ReactNode; closeX?: boolean; action?: ReactNode; page?: boolean
}) {
  useBackCloses(onClose)
  const close = useRef(onClose)
  close.current = onClose
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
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
      <div ref={box} tabIndex={-1} onKeyDown={trapTab} className={['sheet', size && SIZES[size], page && 'sheet-page', pop && 'pop', pop && popBare && 'pop-bare', className].filter(Boolean).join(' ')} style={popWidth ? { ...style, '--pop-w': popWidth } as CSSProperties : style} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={label ? undefined : titleId}>
        <div className={footer ? 'sheet-scroll with-footer' : 'sheet-scroll'}>
          <div className={title ? 'sheet-top' : 'sheet-top bare'}>
            <div className="sheet-grip" />
            {page && <button type="button" className="icon-btn quiet sheet-back" aria-label="Tilbage" onClick={onClose}><Left /></button>}
            {title && <h2 id={titleId} className="sheet-title">{title}</h2>}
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
