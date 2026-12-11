import { useCallback, useEffect, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import * as api from './api'
import { Close, Down, Loader } from './icons'
import { useLoaded } from './useLoaded'
import { FAILED_MESSAGE } from './errors'
import { Segmented } from './Controls'
import { Sheet } from './Sheet'
import { seasonEntry, seasonGroups, type SeasonEntry, type SeasonKind } from './seasonGroups'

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

function Kinds({ kinds }: { kinds: SeasonKind[] }) {
  return kinds.map((k) => (
    <section key={k.kind} className="season-kind">
      <h3>{k.kind}</h3>
      <EntryGrid entries={k.entries} />
    </section>
  ))
}

function EntryGrid({ entries }: { entries: SeasonEntry[] }) {
  return (
    <ul className="season-grid">
      {entries.map((e) => (
        <li key={e.name} className={e.varieties.length > 0 ? 'season-sorts' : undefined}>
          {e.name}
          {e.varieties.length > 0 && <span className="season-varieties"> · {e.varieties.join(', ')}</span>}
        </li>
      ))}
    </ul>
  )
}

type Loaded = InSeason | null | 'failed'

export function SeasonView({ data, pick, onPick, onClose, headRef }: {
  data: Loaded
  pick: number
  onPick: (pick: number) => void
  onClose: () => void
  headRef?: Ref<HTMLHeadingElement>
}) {
  const loaded = data !== null && data !== 'failed' ? data : null
  const groups = loaded && seasonGroups(loaded.items)
  return (
    <>
      <div className="season-head">
        <div className="season-title">
          <h2 ref={headRef} tabIndex={-1}>{seasonHeading(loaded?.month || new Date().getMonth() + 1)}</h2>
          <button type="button" className="icon-btn quiet" aria-label="Luk" onClick={onClose}><Close /></button>
        </div>
        {groups && groups.length > 1 && (
          <Segmented label="Sæson" value={pick} onChange={onPick} options={groups.map((g, i) => ({ value: i, label: g.title }))} />
        )}
      </div>
      {data === null && <p className="season-wait"><Loader /></p>}
      {data === 'failed' && <p className="hint">{FAILED_MESSAGE}</p>}
      {groups ? <Kinds kinds={(groups[pick] ?? groups[0]).kinds} /> : loaded && <EntryGrid entries={loaded.items.map(seasonEntry)} />}
    </>
  )
}

function SeasonSheet({ onClose }: { onClose: () => void }) {
  const data = useLoaded<Loaded>(() => loadInSeason(), [], null, () => 'failed')
  const [pick, setPick] = useState(0)
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
  }, [])
  const month = data !== null && data !== 'failed' ? data.month : 0
  return (
    <Sheet onClose={onClose} label={seasonHeading(month || new Date().getMonth() + 1)} className="season-sheet">
      <SeasonView data={data} pick={pick} onPick={setPick} onClose={onClose} headRef={head} />
    </Sheet>
  )
}

/** A tappable bit of text that opens the list of everything in season this month. */
export function SeasonPop({ text, className = '' }: { text: string; className?: string }) {
  const cut = text.lastIndexOf(' ') + 1
  const [lead, end] = [text.slice(0, cut), text.slice(cut)]
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }, [])

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`season-btn ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="season-btn-text"><span className="season-btn-lead">{lead}</span>{end}</span>
        <Down />
      </button>
      {open && createPortal(<SeasonSheet onClose={close} />, document.body)}
    </>
  )
}
