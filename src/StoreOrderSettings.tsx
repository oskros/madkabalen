import { useRef, useState, type PointerEvent } from 'react'
import * as api from './api'
import type { Household } from './api'
import { SaveError } from './Controls'
import { Down, Grip, Lock } from './icons'
import { InfoTitle } from './InfoTitle'
import { latestWriter } from './latestWriter'
import { isDefaultOrder, movableZones, orderOf, type StoreGroup } from './shoppingLists'
import { StoreChainPicker } from './StoreChainPicker'
import { baseOrder, isOwnOrder, useStoreChains } from './storeChains'

const zonesKey = (zones: StoreGroup[]) => zones.map((z) => z.id).join()

const moved = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}

export function StoreOrderSettings({ household, onChange }: { household: Household; onChange: () => void }) {
  const chains = useStoreChains()
  const chain = chains.find((c) => c.id === household.store_chain)
  const saved = movableZones(household.store_order)
  const [local, setLocal] = useState<StoreGroup[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [said, setSaid] = useState('')
  const [drag, setDrag] = useState<{ id: string; pointer: number; dy: number } | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const start = useRef<{ y: number; tops: number[]; height: number; from: number } | null>(null)
  const savedKey = zonesKey(saved)
  const [seen, setSeen] = useState(savedKey)
  if (seen !== savedKey) {
    setSeen(savedKey)
    if (local && zonesKey(local) === savedKey) setLocal(null)
  }
  const zones = local ?? saved

  const [write] = useState(() => latestWriter(({ id, next }: { id: string; next: StoreGroup[] }) =>
    api.updateHousehold(id, { store_order: isDefaultOrder(orderOf(next)) ? {} : orderOf(next) })))
  const save = async (next: StoreGroup[]) => {
    setLocal(next)
    try {
      if (!(await write({ id: household.id, next }))) return
      setFailed(false)
      onChange()
    } catch {
      setLocal(null)
      setFailed(true)
    }
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= zones.length || to === from) return
    const next = moved(zones, from, to)
    setSaid(`${zones[from].label} flyttet til plads ${to + 1}.`)
    save(next)
  }

  const overAt = (dy: number) => {
    const s = start.current!
    const centre = s.tops[s.from] + dy + s.height / 2
    const at = s.tops.findIndex((top, i) => centre < top + (i === s.tops.length - 1 ? Infinity : (s.tops[i + 1] - top)))
    return Math.max(0, at < 0 ? s.tops.length - 1 : at)
  }
  const down = (e: PointerEvent<HTMLElement>, id: string, from: number) => {
    if (e.button !== 0 || !listRef.current) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const rows = Array.from(listRef.current.querySelectorAll<HTMLElement>('li[data-zone]'))
    const tops = rows.map((r) => r.getBoundingClientRect().top)
    start.current = { y: e.clientY, tops, height: rows[from].getBoundingClientRect().height, from }
    setDrag({ id, pointer: e.pointerId, dy: 0 })
  }
  const moveDrag = (e: PointerEvent<HTMLElement>) => {
    if (drag?.pointer !== e.pointerId || !start.current) return
    const s = start.current
    const dy = Math.min(Math.max(e.clientY - s.y, s.tops[0] - s.tops[s.from]), s.tops[s.tops.length - 1] - s.tops[s.from])
    setDrag({ ...drag, dy })
  }
  const end = (e: PointerEvent<HTMLElement>, keep: boolean) => {
    if (drag?.pointer !== e.pointerId || !start.current) return
    const { from } = start.current
    const to = overAt(drag.dy)
    start.current = null
    setDrag(null)
    if (keep) move(from, to)
  }

  const shown = drag && start.current ? moved(zones, start.current.from, overAt(drag.dy)) : zones
  const shift = (id: string, i: number) => {
    if (!drag || !start.current) return undefined
    const s = start.current
    if (id === drag.id) return { transform: `translateY(${drag.dy}px)` }
    const home = zones.findIndex((z) => z.id === id)
    return { transform: `translateY(${s.tops[i] - s.tops[home]}px)` }
  }

  return (
    <>
      {chains.length > 0 && (
        <>
          <div className="group-head">
            <InfoTitle id="store-chain" heading title="Butikskæde" info="Sætter butikkens rækkefølge. Den kan rettes bagefter." />
          </div>
          <div className="group group-pad">
            <StoreChainPicker household={household} chains={chains} label="Butikskæde" none="Ingen" noneIsChoice shown={orderOf(zones)} onChange={onChange} onSaved={(order) => setLocal(movableZones(order))} />
          </div>
        </>
      )}
      <div className="group-head zone-head">
        <InfoTitle id="store-order" heading title="Butikkens rækkefølge" info="Afsnittene på indkøbslisten står i den rækkefølge, I går rundt i butikken. Andet står altid sidst." />
        <button type="button" className="link-btn" hidden={!isOwnOrder(orderOf(zones), chain)} onClick={() => {
          setSaid(chain ? `${chain.name}-rækkefølgen er tilbage.` : 'Standardrækkefølgen er tilbage.')
          save(movableZones(baseOrder(chain)))
        }}>Nulstil</button>
      </div>
      <ul ref={listRef} className={`group zone-order${drag ? ' dragging' : ''}`} aria-label="Butikkens rækkefølge">
        {zones.map((z) => {
          const i = shown.findIndex((s) => s.id === z.id)
          const at = zones.indexOf(z)
          return (
            <li key={z.id} data-zone={z.id} className={`row zone-row${z.tone ? ` tone-${z.tone}` : ''}${drag?.id === z.id ? ' lifted' : ''}`} style={shift(z.id, i)}>
              <span className="zone-grip" role="presentation" title="Træk for at flytte"
                onPointerDown={(e) => down(e, z.id, at)} onPointerMove={moveDrag} onPointerUp={(e) => end(e, true)} onPointerCancel={(e) => end(e, false)}>
                <Grip />
              </span>
              <span className="group-dot" aria-hidden />
              <span className="zone-name">{z.label}</span>
              <span className="row-end zone-moves">
                <button type="button" className="icon-btn small zone-up" aria-label={`Flyt ${z.label} op`} disabled={at === 0} onClick={() => move(at, at - 1)}><Down /></button>
                <button type="button" className="icon-btn small" aria-label={`Flyt ${z.label} ned`} disabled={at === zones.length - 1} onClick={() => move(at, at + 1)}><Down /></button>
              </span>
            </li>
          )
        })}
        <li className="row zone-row zone-fixed tone-staple">
          <span className="zone-grip" aria-hidden><Lock /></span>
          <span className="group-dot" aria-hidden />
          <span className="zone-name">Andet<small className="row-sub">Altid sidst</small></span>
        </li>
      </ul>
      <p className="sr-only" role="status">{said}</p>
      {failed && <SaveError />}
    </>
  )
}
