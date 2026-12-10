import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { isOptionalRow, partsText, rowTotal, type Avatar, type Block, type ListItem, type Row } from './shoppingLists'
import { reducedMotion } from './media'
import { More } from './icons'

const SETTLE_MS = 1500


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
  const p = row.parts[0]
  if (row.parts.length > 1 || p.plan_id !== null) return partsText(row.parts, label)
  return ''
}

export function ItemRow({ row, label, onSettle, onUncheck, onMenu, amounts = true, sub: subOverride, slot = false, avatar = null, arrived = false, more = false }: {
  row: Row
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
  const press = useRef<{ timer: number; fired: boolean } | null>(null)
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
    press.current = { fired: false, timer: window.setTimeout(() => {
      if (press.current) press.current.fired = true
      navigator.vibrate?.(15)
      onMenu()
    }, 550) }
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
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        className={`item-tap${slot ? ' with-slot' : ''}`}
        onClick={tap}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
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
        <span className="tick" aria-hidden><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        <span className="item-text">
          <span className="row-name"><span className="strike">{row.name}</span>{isOptionalRow(row) && <span className="row-optional">evt.</span>}</span>
          {sub && <small className="row-hint">{sub}</small>}
        </span>
        {amounts && <span className="row-qty">{rowTotal(row)}</span>}
        {slot && avatar && (
          <span className={`row-avatar${arrived ? ' arrived' : ''}`} role="img" aria-label={`Tilføjet af ${avatar.name}`}>
            {avatar.initial}{arrived && avatar.initial !== '?' && <span className="avatar-rest" aria-hidden>{avatar.name.trim().slice(1)}</span>}
          </span>
        )}
      </button>
      {more && <button type="button" className="icon-btn quiet small row-more" aria-label={`Mere om ${row.name}`} onClick={onMenu}><More /></button>}
    </li>
  )
}

export function Family({ block, onMerge, onSplit, children }: { block: Block & { kind: 'family' }; onMerge?: () => void; onSplit?: () => void; children: ReactNode }) {
  return (
    <li className="family">
      <div className="family-head">
        <span>{block.label}</span>
        {onSplit && <button type="button" className="link-btn" onClick={onSplit}>Del op</button>}
        {onMerge && <button type="button" className="link-btn" onClick={onMerge}>Køb én slags</button>}
      </div>
      <ul className="rows family-rows">{children}</ul>
    </li>
  )
}
