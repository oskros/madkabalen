import { useCallback, useEffect, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import * as api from './api'
import { Close, Down, Loader } from './icons'
import { useLoaded } from './useLoaded'
import { FAILED_MESSAGE } from './errors'
import { Sheet } from './Sheet'
import { seasonKinds } from './seasonGroups'
import { showInExplore } from './exploreLink'
import { ingredientLabel, useIngredientNames } from './ingredientNames'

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

function Chips({ names, onPick }: { names: string[]; onPick: (name: string) => void }) {
  useIngredientNames()
  return (
    <ul className="season-chips">
      {names.map((n) => (
        <li key={n}><button type="button" className="chip small" onClick={() => onPick(n)}>{ingredientLabel(n)}</button></li>
      ))}
    </ul>
  )
}

type Loaded = InSeason | null | 'failed'

export function SeasonView({ data, onPick, onClose, headRef }: {
  data: Loaded
  onPick: (name: string) => void
  onClose: () => void
  headRef?: Ref<HTMLHeadingElement>
}) {
  const loaded = data !== null && data !== 'failed' ? data : null
  return (
    <>
      <div className="season-head">
        <div className="season-title">
          <h2 ref={headRef} tabIndex={-1}>{seasonHeading(loaded?.month || new Date().getMonth() + 1)}</h2>
          <button type="button" className="icon-btn" aria-label="Luk" onClick={onClose}><Close /></button>
        </div>
      </div>
      {data === null && <p className="season-wait"><Loader /></p>}
      {data === 'failed' && <p className="hint">{FAILED_MESSAGE}</p>}
      {loaded && <SeasonKinds items={loaded.items} onPick={onPick} />}
    </>
  )
}

export function SeasonKinds({ items, onPick }: { items: api.SeasonItem[]; onPick: (name: string) => void }) {
  return seasonKinds(items).map((k) => (
    <section key={k.kind} className="season-kind">
      <h3>{k.kind}</h3>
      {k.fresh.length > 0 && <Chips names={k.fresh} onPick={onPick} />}
      {k.stored.length > 0 && <>
        <p className="season-sub">Fra lager</p>
        <Chips names={k.stored} onPick={onPick} />
      </>}
    </section>
  ))
}

function SeasonSheet({ onClose, onPick }: { onClose: () => void; onPick: (name: string) => void }) {
  const data = useLoaded<Loaded>(() => loadInSeason(), [], null, () => 'failed')
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
  }, [])
  const month = data !== null && data !== 'failed' ? data.month : 0
  return (
    <Sheet onClose={onClose} label={seasonHeading(month || new Date().getMonth() + 1)} className="season-sheet" closeX={false}>
      <SeasonView data={data} onPick={onPick} onClose={onClose} headRef={head} />
    </Sheet>
  )
}

/** A tappable bit of text that opens the list of everything in season this month; picking one shows its recipes. */
export function SeasonPop({ text, className = '', onIngredient = showInExplore }: { text: string; className?: string; onIngredient?: (name: string) => void }) {
  const cut = text.lastIndexOf(' ') + 1
  const [lead, end] = [text.slice(0, cut), text.slice(cut)]
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }, [])
  const pick = (name: string) => {
    setOpen(false)
    onIngredient(name)
  }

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
      {open && createPortal(<SeasonSheet onClose={close} onPick={pick} />, document.body)}
    </>
  )
}
