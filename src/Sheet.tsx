import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './sheet.css'
import { Close } from './icons'
import { WIDE_QUERY, useVisualViewport } from './media'

type SheetState = { sheet: string; sheetDepth: number }
const depthOf = (s: unknown) => (s as Partial<SheetState> | null)?.sheetDepth ?? 0
const sheetOf = (s: unknown) => (s as Partial<SheetState> | null)?.sheet
const live = new Set<string>()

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
    const onPop = (e: PopStateEvent) => depthOf(e.state) < depth && close.current()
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

/** Every sheet closes from an X in its top corner, except an edit sheet whose `footer` holds Annuller (`closeX={false}`). An edit sheet may instead put its one action, such as Gem, in the top bar (`action`), where it stays in reach above the keyboard. */
export function Sheet({ onClose, title, label, children, className, style, size, pop = false, popWidth, popBare = false, footer, closeX = true, action }: {
  onClose: () => void; title?: ReactNode; label?: string; children: ReactNode; className?: string; style?: CSSProperties
  size?: keyof typeof SIZES; pop?: boolean; popWidth?: string; popBare?: boolean; footer?: ReactNode; closeX?: boolean; action?: ReactNode
}) {
  useBackCloses(onClose)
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
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])
  return (
    <>
      <div className="scrim" onClick={(e) => {
        onClose()
        if (pop) clickThrough(e.clientX, e.clientY)
      }} />
      <div ref={box} className={['sheet', size && SIZES[size], pop && 'pop', pop && popBare && 'pop-bare', className].filter(Boolean).join(' ')} style={popWidth ? { ...style, '--pop-w': popWidth } as CSSProperties : style} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={label ? undefined : titleId}>
        <div className={footer ? 'sheet-scroll with-footer' : 'sheet-scroll'}>
          <div className={title ? 'sheet-top' : 'sheet-top bare'}>
            <div className="sheet-grip" />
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
