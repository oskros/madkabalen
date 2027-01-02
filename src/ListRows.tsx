import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { isOptionalRow, partsText, rowTotal, type Avatar, type Block, type ListItem, type Row } from './shoppingLists'
import { reducedMotion } from './media'
import { Close, More } from './icons'
import { capitalise } from './text'

const SETTLE_MS = 1500
const PRESS_SLOP_PX = 10


export function useSettleQueue(onSettled: (row: Row) => void) {
  const queue = useRef<{ row: Row; el: HTMLElement }[]>([])
  const busy = useRef(false)
  const done = useRef(onSettled)
  done.current = onSettled
  const next = async () => {
    if (busy.current) return
    const job = queue.current.shift()
    if (!job) return
    busy.current = true
    let anim: Animation | null = null
    if (job.el.isConnected && !reducedMotion()) {
      job.el.style.overflow = 'hidden'
      anim = job.el.animate([{ height: `${job.el.offsetHeight}px`, opacity: 0.5 }, { height: '0px', opacity: 0 }], { duration: 250, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
      await anim.finished.catch(() => {})
    }
    done.current(job.row)
    setTimeout(() => anim?.cancel(), 60)
    busy.current = false
    next()
  }
  return (row: Row, el: HTMLElement) => {
    queue.current.push({ row, el })
    next()
  }
}

function subText(row: Row, label: (p: ListItem) => string): string {
  if (row.checked) return ''
  if (row.parts.some((x) => x.plan_id !== null)) return partsText(row.parts, label)
  const notes = [...new Set(row.parts.map((x) => x.note).filter((n): n is string => Boolean(n)))]
  return [row.parts.length > 1 ? partsText(row.parts, label) : '', ...notes].filter(Boolean).join(' · ')
}

export function ItemRow({ row, label, onSettle, onUncheck, onMenu, amounts = true, sub: subOverride, slot = false, avatar = null, arrived = false, more = false, swap = false, total, left = null, onAmount }: {
  row: Row
  /** What is left to buy of a plan row the household has some of. */
  left?: { buy: string; have: string } | null
  /** Opens how much of a plan row the household has at home. */
  onAmount?: () => void
  /** The line can be bought as something else; Ret vare offers it. */
  swap?: boolean
  /** The amount as bought, when it differs from the parts' own (a swapped substitute). */
  total?: string
  /** A line another member just added: the badge shows their name before folding to the initial. */
  arrived?: boolean
  amounts?: boolean
  more?: boolean
  sub?: string
  slot?: boolean
  avatar?: Avatar | null
  label: (p: ListItem) => string
  onSettle: (row: Row, el: HTMLElement) => void
  onUncheck: () => void
  onMenu: () => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  const [settling, setSettling] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const handed = useRef(false)
  const press = useRef<{ timer: number; fired: boolean; x: number; y: number } | null>(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const tap = () => {
    if (press.current?.fired) return
    if (row.checked) return onUncheck()
    if (handed.current) return
    if (settling) {
      clearTimeout(timer.current)
      setSettling(false)
      return
    }
    navigator.vibrate?.(10)
    setSettling(true)
    timer.current = window.setTimeout(() => {
      handed.current = true
      if (ref.current) onSettle(row, ref.current)
    }, SETTLE_MS)
  }
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    press.current = { fired: false, x: e.clientX, y: e.clientY, timer: window.setTimeout(() => {
      if (press.current) press.current.fired = true
      navigator.vibrate?.(15)
      onMenu()
    }, 550) }
  }
  const move = (e: ReactPointerEvent) => {
    const p = press.current
    if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_SLOP_PX) up()
  }
  const up = () => {
    if (press.current) clearTimeout(press.current.timer)
    setTimeout(() => {
      press.current = null
    })
  }

  const on = row.checked || settling
  const sub = subOverride !== undefined && !row.checked ? subOverride : subText(row, label)
  return (
    <li ref={ref} className={`row item-row${row.checked ? ' done' : ''}${settling ? ' settling' : ''}${row.merged ? ' merged' : ''}${more ? ' with-end' : ''}`}>
      <div
        className={`item-tap${slot ? ' with-slot' : ''}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
        onClick={() => {
          if (!press.current?.fired) onMenu()
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          if (press.current?.fired) return
          if (press.current) {
            clearTimeout(press.current.timer)
            press.current.fired = true
          }
          onMenu()
        }}
      >
        <button type="button" role="checkbox" aria-checked={on} aria-label={row.name} className="tick-btn" onClick={(e) => {
          e.stopPropagation()
          tap()
        }}>
          <span className="tick" aria-hidden><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        </button>
        <button type="button" className="item-text" aria-haspopup="dialog">
          <span className="row-name"><span className="strike">{row.name}</span>{isOptionalRow(row) && <span className="row-optional">evt.</span>}{swap && <span className="row-swap" role="img" aria-label="Kan erstattes">⇄</span>}</span>
          {sub && <small className="row-hint">{sub}</small>}
        </button>
        {amounts && (onAmount
          ? <button type="button" className="row-qty row-qty-btn" aria-label={`Har allerede af ${row.name}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => {
              e.stopPropagation()
              onAmount()
            }}>{left ? <>{left.buy} <span className="row-have">(har {left.have})</span></> : total ?? rowTotal(row)}</button>
          : <span className="row-qty">{total ?? rowTotal(row)}</span>)}
        {slot && avatar && (
          <span className={`row-avatar${arrived ? ' arrived' : ''}`} role="img" aria-label={`Tilføjet af ${avatar.name}`}>
            {avatar.initial}{arrived && avatar.initial !== '?' && <span className="avatar-rest" aria-hidden>{avatar.name.trim().slice(1)}</span>}
          </span>
        )}
      </div>
      {more && <button type="button" className="icon-btn quiet small row-more" aria-label={`Mere om ${row.name}`} onClick={onMenu}><More /></button>}
    </li>
  )
}

export function Family({ block, onMerge, onKeepApart, onSplit, children }: { block: Block & { kind: 'family' }; onMerge?: () => void; onKeepApart?: () => void; onSplit?: () => void; children: ReactNode }) {
  const headId = useId()
  return (
    <li className={`family${onMerge ? ' suggest' : ''}`}>
      <div className="family-head">
        <span id={headId}>{capitalise(block.label)}</span>
        {onSplit && <button type="button" className="link-btn" onClick={onSplit}>Del op</button>}
        {onMerge && <button type="button" className="btn small edge" aria-describedby={headId} onClick={onMerge}>Saml</button>}
        {onKeepApart && <button type="button" className="icon-btn quiet" aria-label="Behold hver for sig" aria-describedby={headId} onClick={onKeepApart}><Close /></button>}
      </div>
      <ul className="rows family-rows">{children}</ul>
    </li>
  )
}
