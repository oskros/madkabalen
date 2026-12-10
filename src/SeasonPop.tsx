import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import * as api from './api'
import { Down, Loader } from './icons'
import { placeNear, useDismiss } from './popover'
import { useLoaded } from './useLoaded'
import { FAILED_MESSAGE } from './errors'
import { seasonEntry, seasonGroups, type SeasonEntry } from './seasonGroups'

const WIDTH = 320
const MAX_SHARE = 0.55
const EDGE = 12
const GAP = 6
const MIN_HEIGHT = 120
const MONTH = new Intl.DateTimeFormat('da-DK', { month: 'long' })

export const seasonHeading = (month: number) => `I sæson i ${MONTH.format(new Date(2000, month - 1, 1))}`

type InSeason = { month: number; items: api.SeasonItem[] }

let inSeason: { day: string; data: Promise<InSeason> } | null = null

export function loadInSeason(day = new Date().toDateString()) {
  if (inSeason?.day !== day) {
    const entry = {
      day,
      data: api.inSeasonNow().catch((e) => {
        if (inSeason === entry) inSeason = null
        throw e
      }),
    }
    inSeason = entry
  }
  return inSeason.data
}

function SeasonList({ headId }: { headId: string }) {
  const data = useLoaded<InSeason | null | 'failed'>(() => loadInSeason(), [], null, () => 'failed')
  if (data === null) return <p className="season-pop-wait"><Loader /></p>
  if (data === 'failed') return <p id={headId}>{FAILED_MESSAGE}</p>
  const groups = seasonGroups(data.items)
  return (
    <>
      <h3 id={headId} className="season-pop-title">{seasonHeading(data.month || new Date().getMonth() + 1)}</h3>
      {groups
        ? groups.map((g) => (
            <section key={g.title} className="season-pop-group">
              <h4 className="season-pop-group-head">{g.title} <span className="season-pop-count">· {g.count}</span></h4>
              {g.kinds.map((k) => (
                <div key={k.kind} className="season-pop-kind">
                  <h5 className="season-pop-kind-head">{k.kind}</h5>
                  <EntryList entries={k.entries} />
                </div>
              ))}
            </section>
          ))
        : <EntryList entries={data.items.map(seasonEntry)} />}
    </>
  )
}

function EntryList({ entries }: { entries: SeasonEntry[] }) {
  return (
    <ul className="season-pop-list">
      {entries.map((e) => (
        <li key={e.name}>
          <span className="season-pop-name">{e.name}</span>
          {e.varieties.length > 0 && <span className="season-pop-varieties">{e.varieties.join(', ')}</span>}
        </li>
      ))}
    </ul>
  )
}

function safeTop(): number {
  const probe = document.createElement('div')
  probe.style.paddingTop = 'env(safe-area-inset-top)'
  document.body.append(probe)
  const top = parseFloat(getComputedStyle(probe).paddingTop) || 0
  probe.remove()
  return top
}

function placeSeason(button: HTMLElement): CSSProperties {
  const p = placeNear(button, WIDTH)
  const r = button.getBoundingClientRect()
  const bar = document.querySelector('.bar')?.getBoundingClientRect()
  const floor = bar && bar.top > window.innerHeight / 2 ? bar.top : window.innerHeight
  const room = p.top !== undefined ? floor - r.bottom - GAP - EDGE : r.top - GAP - EDGE - safeTop()
  return { ...p, maxHeight: Math.max(MIN_HEIGHT, Math.min(room, window.innerHeight * MAX_SHARE)) }
}

/** A tappable bit of text that opens the list of everything in season this month. */
export function SeasonPop({ text, className = '' }: { text: string; className?: string }) {
  const cut = text.lastIndexOf(' ') + 1
  const [lead, end] = [text.slice(0, cut), text.slice(cut)]
  const [place, setPlace] = useState<CSSProperties | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()
  const open = place !== null
  const close = () => setPlace(null)

  useDismiss(open, button, pop, close)
  useEffect(() => {
    if (open) pop.current?.focus({ preventScroll: true })
  }, [open])

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`season-btn ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-pop` : undefined}
        onClick={() => (open ? close() : setPlace(button.current && placeSeason(button.current)))}
      >
        <span className="season-btn-text"><span className="season-btn-lead">{lead}</span>{end}</span>
        <Down />
      </button>
      {open && createPortal(
        <div
          ref={pop}
          id={`${id}-pop`}
          role="dialog"
          aria-labelledby={`${id}-head`}
          tabIndex={-1}
          className="info-pop season-pop"
          style={place}
          onBlur={(e) => {
            const next = e.relatedTarget
            if (next instanceof Node && !pop.current?.contains(next) && !button.current?.contains(next)) close()
          }}
        >
          <SeasonList headId={`${id}-head`} />
        </div>,
        document.body,
      )}
    </>
  )
}
