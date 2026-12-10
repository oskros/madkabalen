import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import * as api from './api'
import { Down, Loader } from './icons'
import { placeNear, useDismiss } from './popover'
import { useLoaded } from './useLoaded'
import { FAILED_MESSAGE } from './errors'

const WIDTH = 320
const MAX_SHARE = 0.55
const MONTH = new Intl.DateTimeFormat('da-DK', { month: 'long' })

export const seasonHeading = (month: number) => `I sæson i ${MONTH.format(new Date(2000, month - 1, 1))}`

let inSeason: { day: string; names: Promise<{ month: number; names: string[] }> } | null = null

export function loadInSeason(day = new Date().toDateString()) {
  if (inSeason?.day !== day) {
    const entry = {
      day,
      names: api.inSeasonNow().catch((e) => {
        if (inSeason === entry) inSeason = null
        throw e
      }),
    }
    inSeason = entry
  }
  return inSeason.names
}

function SeasonList({ headId }: { headId: string }) {
  const data = useLoaded<{ month: number; names: string[] } | null | 'failed'>(() => loadInSeason(), [], null, () => 'failed')
  if (data === null) return <p className="season-pop-wait"><Loader /></p>
  if (data === 'failed') return <p id={headId}>{FAILED_MESSAGE}</p>
  const rows = Math.ceil(data.names.length / 2)
  return (
    <>
      <h3 id={headId} className="season-pop-title">{seasonHeading(data.month || new Date().getMonth() + 1)}</h3>
      <ul className="season-pop-list" style={{ gridTemplateRows: `repeat(${rows}, auto)` }}>
        {data.names.map((n) => <li key={n}>{n}</li>)}
      </ul>
    </>
  )
}

function placeSeason(button: HTMLElement): CSSProperties {
  const p = placeNear(button, WIDTH)
  return { ...p, maxHeight: Math.min(Number(p.maxHeight), window.innerHeight * MAX_SHARE) }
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
