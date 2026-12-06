import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import './lists.css'
import * as api from './api'
import { Close, Gear, Plus } from './icons'
import {
  awaitingCheck, blocks, buildRows, checkedRows, groupOf, guessByStore, onList, parseInput, partLabel, partsText, rowTotal, sections, storeGroups,
  type Block, type ListItem, type Row, type ShoppingList,
} from './lists'
import { Sheet } from './Sheet'
import type { ListsState } from './useLists'
import { Tabs } from './Week'

const selectedKey = 'madplan-list'
const settleMs = 1500
const toastMs = 4000
const tones: Record<string, string> = { produce: 'produce', meat: 'meat', dairy: 'dairy', pantry: 'pantry', bread: 'pantry', frozen: 'dairy', chilled: 'dairy', cheese: 'dairy' }

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Toast = { text: string; undo: () => void; names: string[]; parts: ListItem[] }

export function Lists({ state }: { state: ListsState }) {
  const { lists, items, actions, loaded, error, sync, waiting } = state
  const [selected, setSelected] = useState(() => localStorage.getItem(selectedKey))
  const list = lists.find((l) => l.id === selected) ?? lists[0]
  const select = (id: string) => {
    localStorage.setItem(selectedKey, id)
    setSelected(id)
  }
  const [sheet, setSheet] = useState<null | 'new' | 'edit' | { row: Row } | { family: Block & { kind: 'family' } }>(null)
  const [pantry, setPantry] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const showToast = (t: Toast) => {
    clearTimeout(toastTimer.current)
    setToast(t)
    toastTimer.current = window.setTimeout(() => setToast(null), toastMs)
  }
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const mine = useMemo(() => items.filter((i) => i.list_id === list?.id), [items, list?.id])
  const visible = useMemo(() => mine.filter(onList), [mine])
  const waitingItems = useMemo(() => mine.filter(awaitingCheck), [mine])
  const rows = useMemo(() => buildRows(visible, list?.by_store ?? true), [visible, list?.by_store])
  const bought = checkedRows(rows)
  const groups = list?.by_store
    ? sections(rows, {}, false)
    : [{ id: 'all', label: '', rows: rows.filter((r) => !r.checked) }].filter((s) => s.rows.length > 0)
  const newCount = buildRows(waitingItems, true).length

  const queue = useRef<{ row: Row; el: HTMLElement }[]>([])
  const collapsing = useRef(false)
  const actionsRef = useRef(actions)
  actionsRef.current = actions
  const settle = (row: Row, el: HTMLElement) => {
    queue.current.push({ row, el })
    collapseNext()
  }
  const collapseNext = async () => {
    if (collapsing.current) return
    const job = queue.current.shift()
    if (!job) return
    collapsing.current = true
    let anim: Animation | null = null
    if (job.el.isConnected && !reducedMotion()) {
      job.el.style.overflow = 'hidden'
      anim = job.el.animate([{ height: `${job.el.offsetHeight}px`, opacity: 0.5 }, { height: '0px', opacity: 0 }], { duration: 250, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
      await anim.finished.catch(() => {})
    }
    actionsRef.current.toggle(job.row)
    setTimeout(() => anim?.cancel(), 60)
    setToast((prev) => {
      const fresh = prev && prev.names.length > 0 ? prev : null
      const names = [...(fresh?.names ?? []), job.row.name]
      const parts = [...(fresh?.parts ?? []), ...job.row.parts]
      return { names, parts, text: `${names.length === 1 ? names[0] : `${names.length} varer`} købt.`, undo: () => actionsRef.current.uncheck(parts) }
    })
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), toastMs)
    collapsing.current = false
    collapseNext()
  }

  const clearBought = () => {
    const parts = bought.flatMap((r) => r.parts)
    actions.clear(parts)
    showToast({ text: `${parts.length === 1 ? '1 vare' : `${bought.length} varer`} ryddet.`, undo: () => actions.restore(parts), names: [], parts: [] })
  }

  const label = (p: ListItem) => partLabel(p, state.who)

  return (
    <>
      <div className="page-head lists-head">
        <h1 className="page-title">Lister</h1>
        <span className={`sync sync-${sync}`} role="status">
          {sync === 'offline' ? `Offline${waiting ? `, ${waiting} venter` : ''}` : sync === 'saving' ? 'Gemmer' : 'Opdateret'}
        </span>
      </div>

      {pantry && list ? (
        <PantryStep items={waitingItems} state={state} onDone={() => setPantry(false)} />
      ) : (
        <>
          <div className="list-switch">
            <div className="chips list-chips" role="tablist" aria-label="Lister">
              {lists.map((l) => (
                <button key={l.id} role="tab" aria-selected={l.id === list?.id} className={`chip${l.id === list?.id ? ' on' : ''}`} onClick={() => select(l.id)}>
                  {l.name}
                  {l.is_default && newCount > 0 && <span className="chip-badge">{newCount}</span>}
                </button>
              ))}
              <button className="chip add-chip" onClick={() => setSheet('new')}><Plus />Ny liste</button>
            </div>
            {list && <button className="icon-btn" aria-label={`Indstillinger for ${list.name}`} title="Ret listen" onClick={() => setSheet('edit')}><Gear /></button>}
          </div>

          {list?.is_default && newCount > 0 && (
            <div className="notice plan-news" role="status">
              <span>{newCount === 1 ? '1 ny vare' : `${newCount} nye varer`} fra madplanen</span>
              <button className="btn small primary" onClick={() => setPantry(true)}>Se dem</button>
            </div>
          )}

          {list && <AddBar key={list.id} history={state.history} onAdd={(text, picked) => actions.add(list.id, text, picked)} />}
          {error && <p className="error">{error}</p>}
          {!loaded && !list && <p className="hint">Henter lister…</p>}
          {list && loaded && groups.length === 0 && bought.length === 0 && <p className="hint list-empty">Listen er tom.</p>}

          <div className="grocery-grid lists-grid">
            {groups.map((s) => (
              <section key={s.id} className={`gcard${tones[s.id] ? ` tone-${tones[s.id]}` : ''}`}>
                {s.label && <h2><span>{s.label}</span><span className="gcount">{s.rows.length}</span></h2>}
                <ul className="rows">
                  {(list?.by_store ? blocks(s.rows) : s.rows.map((row): Block => ({ kind: 'row', row }))).map((b) => b.kind === 'row'
                    ? <ItemRow key={b.row.key} row={b.row} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(b.row)} onMenu={() => setSheet({ row: b.row })} />
                    : (
                      <Family key={b.family} block={b} onMerge={b.rows.length > 1 ? () => setSheet({ family: b }) : undefined} onSplit={b.rows.some((r) => r.merged) ? () => actions.split(b.rows) : undefined}>
                        {b.rows.map((r) => (
                          <ItemRow key={r.key} row={r} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(r)} onMenu={() => setSheet({ row: r })} />
                        ))}
                      </Family>
                    ))}
                </ul>
              </section>
            ))}
            {bought.length > 0 && (
              <section className="gcard bought">
                <h2>
                  <span>Købt</span>
                  <button className="link-btn" onClick={clearBought}>Ryd købte</button>
                </h2>
                <ul className="rows">
                  {bought.map((r) => (
                    <ItemRow key={r.key} row={r} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(r)} onMenu={() => setSheet({ row: r })} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          <button onClick={() => {
            toast.undo()
            setToast(null)
          }}>Fortryd</button>
        </div>
      )}

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="lister" />
        </div>
      </div>

      {sheet === 'new' && (
        <ListSheet onClose={() => setSheet(null)} onSave={(name, byStore) => {
          select(actions.createList(name, byStore))
          setSheet(null)
        }} />
      )}
      {sheet === 'edit' && list && (
        <ListSheet
          list={list}
          onClose={() => setSheet(null)}
          onSave={(name, byStore) => {
            actions.updateList(list.id, { name, by_store: byStore })
            setSheet(null)
          }}
          onDelete={() => {
            actions.deleteList(list.id)
            setSheet(null)
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'family' in sheet && (
        <MergeSheet
          block={sheet.family}
          onClose={() => setSheet(null)}
          onPick={(target) => {
            const patches = actions.merge(sheet.family.rows, target)
            setSheet(null)
            showToast({ text: `Køber ${target.name.toLocaleLowerCase('da-DK')}.`, undo: () => actions.unmerge(patches.map((p) => p.id)), names: [], parts: [] })
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'row' in sheet && (
        <RowSheet
          row={sheet.row}
          byStore={list?.by_store ?? true}
          label={label}
          onClose={() => setSheet(null)}
          onCategory={(c) => {
            actions.setCategory(sheet.row, c)
            setSheet(null)
          }}
          onRemove={() => {
            actions.remove(sheet.row)
            setSheet(null)
          }}
          onSplit={sheet.row.merged ? () => {
            actions.split([sheet.row])
            setSheet(null)
          } : undefined}
        />
      )}
    </>
  )
}

function subText(row: Row, label: (p: ListItem) => string, who: (id: string | null) => string): string {
  if (row.checked) return `Købt af ${who(row.parts[0].checked_by)}`
  const p = row.parts[0]
  if (row.parts.length > 1 || p.plan_id !== null) return partsText(row.parts, label)
  return who(p.added_by) === 'dig' ? '' : who(p.added_by)
}

function ItemRow({ row, label, who, onSettle, onUncheck, onMenu }: {
  row: Row
  label: (p: ListItem) => string
  who: (id: string | null) => string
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
    }, settleMs)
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
  const sub = subText(row, label, who)
  return (
    <li ref={ref} className={`row item-row${row.checked ? ' done' : ''}${settling ? ' settling' : ''}${row.merged ? ' merged' : ''}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        className="item-tap"
        onClick={tap}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
        onContextMenu={(e) => {
          e.preventDefault()
          onMenu()
        }}
      >
        <span className="tick" aria-hidden><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        <span className="item-text">
          <span className="row-name"><span className="strike">{row.name}</span></span>
          {sub && <small className="row-hint">{sub}</small>}
        </span>
        <span className="row-qty">{rowTotal(row)}</span>
      </button>
    </li>
  )
}

function Family({ block, onMerge, onSplit, children }: { block: Block & { kind: 'family' }; onMerge?: () => void; onSplit?: () => void; children: ReactNode }) {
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

function MergeSheet({ block, onClose, onPick }: { block: Block & { kind: 'family' }; onClose: () => void; onPick: (target: Row) => void }) {
  return (
    <Sheet onClose={onClose} label={`Køb én slags ${block.label.toLocaleLowerCase('da-DK')}`}>
      <h2>Køb én slags</h2>
      <p className="hint">Resten af {block.label.toLocaleLowerCase('da-DK')} lægges sammen med den, I vælger.</p>
      <ul className="merge-pick">
        {block.rows.map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => onPick(r)}>
              <span>{r.name}</span>
              <small>{rowTotal(r)}</small>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

type Suggestion = ListsState['history'][number]

function AddBar({ history, onAdd }: { history: Suggestion[]; onAdd: (text: string, picked?: Suggestion) => void }) {
  const [text, setText] = useState('')
  const [catalog, setCatalog] = useState<string[]>([])
  const [focus, setFocus] = useState(false)
  const name = parseInput(text).name.toLowerCase()
  useEffect(() => {
    if (name.length < 2) return setCatalog([])
    let live = true
    const t = setTimeout(() => api.ingredientNames(name, 6).then((n) => live && setCatalog(n)).catch(() => {}), 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [name])
  const suggestions = useMemo(() => {
    if (name.length < 1) return []
    const fromHistory = history.filter((h) => h.name.toLowerCase().startsWith(name) || h.key.startsWith(name))
    const seen = new Set(fromHistory.map((h) => h.key))
    const fromCatalog = catalog.filter((c) => !seen.has(c)).map((c) => ({ name: c, key: c, category: 'other' }))
    return [...fromHistory, ...fromCatalog].filter((s) => s.key !== name || s.name.toLowerCase() !== name).slice(0, 6)
  }, [history, catalog, name])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    onAdd(text)
    setText('')
  }
  const pick = (s: Suggestion) => {
    const p = parseInput(text)
    onAdd(p.qty !== null ? `${p.qty} ${p.unit ?? ''} ${s.name}` : s.name, s)
    setText('')
  }

  return (
    <form className="add-bar" onSubmit={submit}>
      <div className="add-field">
        <Plus />
        <input
          className="add-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          placeholder="Tilføj, fx 2 l mælk"
          aria-label="Tilføj vare"
          enterKeyHint="done"
          autoComplete="off"
        />
        {text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" onClick={() => setText('')}><Close /></button>}
      </div>
      {focus && suggestions.length > 0 && (
        <ul className="suggest" role="listbox">
          {suggestions.map((s) => (
            <li key={s.key}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>{s.name[0].toLocaleUpperCase('da-DK') + s.name.slice(1)}</button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

function PantryStep({ items, state, onDone }: { items: ListItem[]; state: ListsState; onDone: () => void }) {
  const rows = buildRows(items, true)
  const groups = sections(rows, {}, true)
  const have = (r: Row) => r.parts.every((p) => p.have_at !== null)
  const rest = rows.filter((r) => !have(r)).length
  const label = (p: ListItem) => partLabel(p, state.who)
  const finish = (all: boolean) => {
    state.actions.acceptPending(items, all)
    onDone()
  }
  useEffect(() => {
    if (items.length === 0) onDone()
  }, [items.length, onDone])
  const haveRow = (r: Row) => (
    <li key={r.key} className={`row have-row${have(r) ? ' have' : ''}`}>
      <button type="button" aria-pressed={have(r)} className="item-tap" onClick={() => state.actions.toggleHave(r)}>
        <span className="have-mark" aria-hidden>{have(r) ? 'Har' : ''}</span>
        <span className="item-text">
          <span className="row-name">{r.name}</span>
          <small className="row-hint">{partsText(r.parts, label)}</small>
        </span>
        <span className="row-qty">{rowTotal(r)}</span>
      </button>
    </li>
  )

  return (
    <div className="pantry-step">
      <button className="link-btn" onClick={onDone}>Tilbage</button>
      <h2 className="pantry-title">Hvad har I allerede?</h2>
      <p className="hint">Tryk på det, I har. Resten kommer på listen.</p>
      <div className="grocery-grid lists-grid">
        {groups.map((s) => (
          <section key={s.id} className={`gcard${tones[s.id] ? ` tone-${tones[s.id]}` : ' tone-staple'}`}>
            <h2><span>{s.label}</span></h2>
            <ul className="rows">
              {blocks(s.rows).map((b) => b.kind === 'row' ? haveRow(b.row) : (
                <Family key={b.family} block={b}>{b.rows.map(haveRow)}</Family>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="actions pantry-actions">
        <button className="btn" onClick={() => finish(true)}>Tilføj alt</button>
        <button className="btn primary" onClick={() => finish(false)}>Tilføj resten{rest ? ` (${rest})` : ''}</button>
      </div>
    </div>
  )
}

function ListSheet({ list, onClose, onSave, onDelete }: {
  list?: ShoppingList
  onClose: () => void
  onSave: (name: string, byStore: boolean) => void
  onDelete?: () => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [byStore, setByStore] = useState<boolean | null>(list ? list.by_store : null)
  const shownByStore = byStore ?? guessByStore(name)
  const [confirm, setConfirm] = useState(false)
  return (
    <Sheet onClose={onClose} label={list ? 'Ret listen' : 'Ny liste'}>
      <h2>{list ? 'Ret listen' : 'Ny liste'}</h2>
      <form onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave(name.trim(), shownByStore)
      }}>
        <label className="field">
          <span className="field-label">Navn</span>
          <input className="text-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Fx Byggemarked" autoFocus={!list} />
        </label>
        <label className="switch-row">
          <span>
            <strong>Sortér efter butik</strong>
            <small className="hint">Varer står efter afdeling, ellers i jeres egen rækkefølge.</small>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={shownByStore} onChange={(e) => setByStore(e.target.checked)} />
        </label>
        <div className="actions" style={{ marginTop: 20 }}>
          <button type="button" className="btn" onClick={onClose}>Annuller</button>
          <button className="btn primary" disabled={!name.trim()}>{list ? 'Gem' : 'Opret'}</button>
        </div>
      </form>
      {list && onDelete && !list.is_default && (
        <div className="delete-row">
          {confirm
            ? <button className="btn danger-fill" onClick={onDelete}>Slet {list.name}</button>
            : <button className="link-btn danger" onClick={() => setConfirm(true)}>Slet listen</button>}
        </div>
      )}
    </Sheet>
  )
}

function RowSheet({ row, byStore, label, onClose, onCategory, onRemove, onSplit }: {
  row: Row
  byStore: boolean
  label: (p: ListItem) => string
  onClose: () => void
  onCategory: (c: string) => void
  onRemove: () => void
  onSplit?: () => void
}) {
  const current = groupOf(row.category).id
  return (
    <Sheet onClose={onClose} label={row.name}>
      <h2>{row.name}</h2>
      <p className="hint">{[rowTotal(row), partsText(row.parts, label)].filter(Boolean).join(' · ')}</p>
      {byStore && (
        <div className="field">
          <span className="field-label">Afdeling</span>
          <div className="segmented">
            {storeGroups.map((g) => (
              <button key={g.id} className={`chip${g.id === current ? ' on' : ''}`} onClick={() => onCategory(g.categories[0])}>{g.label}</button>
            ))}
          </div>
        </div>
      )}
      <div className="actions" style={{ marginTop: 24 }}>
        {onSplit && <button className="btn" onClick={onSplit}>Del op</button>}
        <button className="btn danger" onClick={onRemove}>Fjern fra listen</button>
      </div>
    </Sheet>
  )
}
