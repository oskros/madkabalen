import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import './season.css'
import * as api from './api'
import { Close, Left, Loader, Right, Sprout } from './icons'
import { useLoaded } from './useLoaded'
import { FAILED_MESSAGE } from './errors'
import { Sheet } from './Sheet'
import { seasonKinds, type SeasonKind } from './seasonGroups'
import { showInExplore } from './exploreLink'
import { ingredientLabel, useIngredientNames } from './ingredientNames'
import { capitalise } from './text'

const MONTH = new Intl.DateTimeFormat('da-DK', { month: 'long' })
const monthName = (month: number) => MONTH.format(new Date(2000, month - 1, 1))
const shift = (month: number, by: number) => ((month - 1 + by + 12) % 12) + 1

export const seasonHeading = (month: number) => `I sæson i ${monthName(month)}`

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

const otherMonths = new Map<number, Promise<api.SeasonItem[]>>()

function loadMonth(month: number) {
  let data = otherMonths.get(month)
  if (!data) {
    data = api.inSeason(month).catch((e) => {
      otherMonths.delete(month)
      throw e
    })
    otherMonths.set(month, data)
  }
  return data
}

const KIND_CAT: Record<string, string> = {
  'Grønt': 'cat-vegetarian',
  'Frugt': 'cat-vegetarian',
  'Fisk og skaldyr': 'cat-fish',
  'Kød og vildt': 'cat-meat',
}
const WIDE_KIND = 12
const span = (names: number) => (names > WIDE_KIND ? 2 : 1)

const MARK = { lager: 'fra lager', importeret: 'importeret' } as const

/** The month's produce, every kind in one list: a column each where there is room. Imported produce follows the Danish harvest, marked; stored crops come last, muted. */
function SeasonKinds({ items, onPick }: { items: api.SeasonItem[]; onPick: (name: string) => void }) {
  useIngredientNames()
  const kinds = seasonKinds(items)
  const item = (mark?: keyof typeof MARK) => (n: string) => (
    <li key={n}>
      <button type="button" className={mark === 'lager' ? 'season-item stored' : 'season-item'} aria-label={mark ? `${ingredientLabel(n)}, ${MARK[mark]}` : undefined} onClick={() => onPick(n)}>
        <span>{ingredientLabel(n)}{mark === 'lager' && <span className="season-mark" aria-hidden="true"> · lager</span>}{mark === 'importeret' && <span className="season-mark below" aria-hidden="true">importeret</span>}</span><Right />
      </button>
    </li>
  )
  const size = (k: SeasonKind) => k.fresh.length + k.imported.length + k.stored.length
  const cols = kinds.reduce((s, k) => s + span(size(k)), 0)
  return (
    <div className="season-board">
      <div className="season-cols" style={{ '--cols': cols } as CSSProperties}>
        {kinds.map((k) => (
          <section key={k.kind} className={`season-kind ${KIND_CAT[k.kind] ?? 'cat-other'}${span(size(k)) > 1 ? ' wide' : ''}`}>
            <h3><span className="season-dot" />{k.kind}</h3>
            {k.fresh.length + k.imported.length === 0 && <p className="season-sub">Kun fra lager.</p>}
            <ul className="season-items">{k.fresh.map(item())}{k.imported.map(item('importeret'))}{k.stored.map(item('lager'))}</ul>
          </section>
        ))}
      </div>
    </div>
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
  const now = loaded?.month || new Date().getMonth() + 1
  const [month, setMonth] = useState<number | null>(null)
  const shown = month ?? now
  const other = useLoaded<api.SeasonItem[] | null | 'failed'>(() => (month === null ? null : loadMonth(month)), [month], null, () => 'failed')
  const step = (by: number) => {
    const next = shift(shown, by)
    setMonth(next === now ? null : next)
  }
  const items = month === null ? (loaded?.items ?? null) : Array.isArray(other) ? other : null
  const failed = month === null ? data === 'failed' : other === 'failed'
  return (
    <>
      <div className="season-head">
        <div className="season-title">
          <h2 ref={headRef} tabIndex={-1}>{capitalise(monthName(shown))}</h2>
          {month !== null && <button type="button" className="link-btn small season-now" onClick={() => setMonth(null)}>Til {monthName(now)}</button>}
          <span className="season-steps">
            <button type="button" className="icon-btn small quiet" aria-label={`Vis ${monthName(shift(shown, -1))}`} onClick={() => step(-1)}><Left /></button>
            <button type="button" className="icon-btn small quiet" aria-label={`Vis ${monthName(shift(shown, 1))}`} onClick={() => step(1)}><Right /></button>
          </span>
          <button type="button" className="icon-btn" aria-label="Luk" onClick={onClose}><Close /></button>
        </div>
      </div>
      {failed && <p className="hint">{FAILED_MESSAGE}</p>}
      {!failed && !items && <p className="season-wait"><Loader /></p>}
      {items && (items.length ? <SeasonKinds items={items} onPick={onPick} /> : <p className="hint">Intet i sæson.</p>)}
    </>
  )
}

export function SeasonSheet({ onClose, onPick }: { onClose: () => void; onPick: (name: string) => void }) {
  const data = useLoaded<Loaded>(() => loadInSeason(), [], null, () => 'failed')
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
  }, [])
  const month = data !== null && data !== 'failed' ? data.month : 0
  return (
    <Sheet onClose={onClose} label={seasonHeading(month || new Date().getMonth() + 1)} className="season-sheet" size="xl" page={false} tall closeX={false}>
      <SeasonView data={data} onPick={onPick} onClose={onClose} headRef={head} />
    </Sheet>
  )
}

/** Opens everything in season this month; picking one shows its recipes. */
export function SeasonPop({ className = 'btn tiny', children = <><Sprout />Sæsonvarer</>, onIngredient = showInExplore }: {
  className?: string
  children?: ReactNode
  onIngredient?: (name: string) => void
}) {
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
      <button ref={button} type="button" className={className} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && createPortal(<SeasonSheet onClose={close} onPick={pick} />, document.body)}
    </>
  )
}
