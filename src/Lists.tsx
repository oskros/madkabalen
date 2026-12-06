import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import './lists.css'
import { flushSync } from 'react-dom'
import { AddSheet, useWide } from './AddSheet'
import { checkCatalog } from './catalog'
import { Back, Down, More, Plus, Trash } from './icons'
import {
  awaitingCheck, blocks, buildRows, checkedRows, groupOf, guessByStore, listProgress, listView, onList, partLabel, partsText, rowTotal, sections, storeGroups,
  type Block, type ListItem, type Row, type ShoppingList,
} from './lists'
import { PageHeader } from './PageHeader'
import { listHash, planList } from './route'
import { Sheet } from './Sheet'
import type { ListsState } from './useLists'
import { Tabs } from './Week'

const settleMs = 1500
const toastMs = 4000
const tones: Record<string, string> = { produce: 'produce', meat: 'meat', dairy: 'dairy', pantry: 'pantry', bread: 'pantry', frozen: 'dairy', chilled: 'dairy', cheese: 'dairy' }

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Toast = { text: string; undo: () => void; names: string[]; parts: ListItem[] }
type SheetState = null | 'new' | { menu: ShoppingList } | { edit: ShoppingList } | { row: Row } | { family: Block & { kind: 'family' } }

export function Lists({ state, open }: { state: ListsState; open?: string }) {
  const { lists, items, actions, loaded, error, sync, waiting } = state
  const view = listView(lists, open, loaded, planList)
  const list = view.kind === 'list' ? view.list : undefined
  const solo = view.kind === 'list' && view.solo
  const fromOverview = useRef(false)
  const stale = open !== undefined && open !== planList && view.kind !== 'loading' && list?.id !== open
  useEffect(() => {
    if (stale) location.replace('#lister')
  }, [stale])
  const goBack = () => {
    if (fromOverview.current) history.back()
    else location.replace('#lister')
  }
  const show = (id: string) => {
    fromOverview.current = true
    location.hash = listHash(id)
  }

  const [sheet, setSheet] = useState<SheetState>(null)
  const [pantry, setPantry] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const addBtn = useRef<HTMLButtonElement>(null)
  const [boughtOpen, setBoughtOpen] = useState(false)
  const wide = useWide()
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (view.kind !== 'overview') return
    fromOverview.current = false
    setPantry(false)
  }, [view.kind])

  const showToast = (t: Toast) => {
    clearTimeout(toastTimer.current)
    setToast(t)
    toastTimer.current = window.setTimeout(() => setToast(null), toastMs)
  }
  useEffect(() => () => clearTimeout(toastTimer.current), [])
  useEffect(() => {
    checkCatalog()
  }, [])

  const canType = wide && !!list && !pantry && adding === null && sheet === null
  useEffect(() => {
    if (!canType) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return
      if (e.key.length !== 1 || e.key === ' ') return
      const el = document.activeElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable)) return
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      flushSync(() => setAdding(e.key === '/' ? '' : e.key))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [canType])
  const closeAdd = () => {
    setAdding(null)
    if (wide) addBtn.current?.focus()
  }

  const planTarget = lists.find((l) => l.is_default)
  const waitingItems = useMemo(() => items.filter((i) => i.list_id === planTarget?.id && awaitingCheck(i)), [items, planTarget?.id])
  const newCount = buildRows(waitingItems, true).length
  const mine = useMemo(() => items.filter((i) => i.list_id === list?.id), [items, list?.id])
  const visible = useMemo(() => mine.filter(onList), [mine])
  const rows = useMemo(() => buildRows(visible, list?.by_store ?? true), [visible, list?.by_store])
  const bought = checkedRows(rows)
  const groups = list?.by_store
    ? sections(rows, {}, false)
    : [{ id: 'all', label: '', rows: rows.filter((r) => !r.checked) }].filter((s) => s.rows.length > 0)
  const inPantry = pantry && !!list?.is_default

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
  const syncLine = (
    <span className={`sync sync-${sync}`} role="status">
      {sync === 'offline' ? `Offline${waiting ? `, ${waiting} venter` : ''}` : sync === 'saving' ? 'Gemmer' : 'Opdateret'}
    </span>
  )
  const planNews = newCount > 0 && planTarget && (
    <div className="notice plan-news" role="status">
      <span>{newCount === 1 ? '1 ny vare' : `${newCount} nye varer`} fra madplanen</span>
      <button className="btn small primary" onClick={() => {
        setPantry(true)
        if (list?.id !== planTarget.id) show(planTarget.id)
      }}>Se dem</button>
    </div>
  )

  return (
    <>
      {list ? (
        <PageHeader
          className="lists-head list-head"
          lead={!solo && <button type="button" className="icon-btn quiet back-btn" aria-label="Tilbage til lister" onClick={goBack}><Back /></button>}
          title={list.name}
          trail={
            <>
              {syncLine}
              {wide && !inPantry && (
                <button ref={addBtn} type="button" className="btn small primary add-btn" title="Tryk / for at tilføje" aria-keyshortcuts="/" onClick={() => setAdding('')}>
                  <Plus />Tilføj
                </button>
              )}
              <button type="button" className="icon-btn quiet" aria-label={`Mere for ${list.name}`} onClick={() => setSheet({ menu: list })}><More /></button>
            </>
          }
        />
      ) : (
        <PageHeader
          className="lists-head"
          title="Lister"
          trail={
            <>
              {syncLine}
              {wide && view.kind === 'overview' && (
                <button type="button" className="btn small primary add-btn" onClick={() => setSheet('new')}><Plus />Ny liste</button>
              )}
            </>
          }
        />
      )}

      {error && <p className="error">{error}</p>}
      {view.kind === 'loading' && <p className="hint">Henter lister…</p>}

      {view.kind === 'overview' && (
        <>
          {planNews}
          <ul className="list-cards">
            {lists.map((l) => {
              const p = listProgress(items, l)
              return (
                <li key={l.id} className="list-card">
                  <a className="list-card-open" href={listHash(l.id)} onClick={() => {
                    fromOverview.current = true
                  }}>
                    <span className="list-card-name">
                      {l.name}
                      {l.is_default && newCount > 0 && <span className="chip-badge" aria-label={`${newCount} nye fra madplanen`}>{newCount}</span>}
                    </span>
                    <span className="list-card-progress">
                      <span className="progress" aria-hidden><div style={{ width: `${p.total ? (p.checked / p.total) * 100 : 0}%` }} /></span>
                      <span className="list-card-count" aria-label={p.total ? `${p.checked} af ${p.total} købt` : undefined}>{p.total ? `${p.checked}/${p.total}` : 'Tom'}</span>
                    </span>
                  </a>
                  <button type="button" className="icon-btn quiet list-card-more" aria-label={`Mere for ${l.name}`} onClick={() => setSheet({ menu: l })}><More /></button>
                </li>
              )
            })}
          </ul>
          {!wide && <button type="button" className="add-fab" onClick={() => setSheet('new')}><Plus />Ny liste</button>}
        </>
      )}

      {list && (inPantry ? (
        <PantryStep items={waitingItems} state={state} onDone={() => setPantry(false)} />
      ) : (
        <>
          {list.is_default && planNews}

          {loaded && groups.length === 0 && bought.length === 0 && <p className="hint list-empty">Listen er tom.</p>}

          <div className="grocery-grid lists-grid">
            {groups.map((s) => (
              <section key={s.id} className={`gcard${tones[s.id] ? ` tone-${tones[s.id]}` : ''}`}>
                {s.label && <h2><span>{s.label}</span><span className="gcount">{s.rows.length}</span></h2>}
                <ul className="rows">
                  {(list.by_store ? blocks(s.rows) : s.rows.map((row): Block => ({ kind: 'row', row }))).map((b) => b.kind === 'row'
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
              <section className={`gcard bought${boughtOpen ? '' : ' closed'}`}>
                <h2>
                  <button type="button" className="bought-toggle" aria-expanded={boughtOpen} onClick={() => setBoughtOpen((o) => !o)}>
                    <Down />Købt ({bought.length})
                  </button>
                  <button className="link-btn" onClick={clearBought}>Ryd købte</button>
                </h2>
                {boughtOpen && (
                  <ul className="rows">
                    {bought.map((r) => (
                      <ItemRow key={r.key} row={r} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(r)} onMenu={() => setSheet({ row: r })} />
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </>
      ))}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          <button onClick={() => {
            toast.undo()
            setToast(null)
          }}>Fortryd</button>
        </div>
      )}

      {list && !wide && !inPantry && (
        <button type="button" className={`add-fab${toast ? ' raised' : ''}`} onClick={() => setAdding('')}><Plus />Tilføj</button>
      )}
      {adding !== null && list && <AddSheet state={state} listId={list.id} listName={list.name} initial={adding} wide={wide} onClose={closeAdd} />}

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="lister" />
        </div>
      </div>

      {sheet && typeof sheet === 'object' && 'menu' in sheet && (
        <ListMenu
          list={sheet.menu}
          onClose={() => setSheet(null)}
          onEdit={() => setSheet({ edit: sheet.menu })}
          onNew={solo ?() => setSheet('new') : undefined}
          onDelete={() => {
            actions.deleteList(sheet.menu.id)
            setSheet(null)
          }}
        />
      )}
      {sheet === 'new' && (
        <ListSheet onClose={() => setSheet(null)} onSave={(name, byStore) => {
          const id = actions.createList(name, byStore)
          setSheet(null)
          show(id)
        }} />
      )}
      {sheet && typeof sheet === 'object' && 'edit' in sheet && (
        <ListSheet
          list={sheet.edit}
          onClose={() => setSheet(null)}
          onSave={(name, byStore) => {
            actions.updateList(sheet.edit.id, { name, by_store: byStore })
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

function ListMenu({ list, onClose, onEdit, onNew, onDelete }: {
  list: ShoppingList
  onClose: () => void
  onEdit: () => void
  onNew?: () => void
  onDelete: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <Sheet onClose={onClose} label={list.name}>
      <h2>{list.name}</h2>
      <ul className="merge-pick list-menu">
        <li><button type="button" onClick={onEdit}><span>Ret listen</span><small>Navn og sortering</small></button></li>
        {onNew && <li><button type="button" onClick={onNew}><span>Ny liste</span><Plus /></button></li>}
        {!list.is_default && (
          <li>
            {confirm
              ? <button type="button" className="danger-fill" onClick={onDelete}><span>Slet {list.name}</span><Trash /></button>
              : <button type="button" className="danger" onClick={() => setConfirm(true)}><span>Slet listen</span><Trash /></button>}
          </li>
        )}
      </ul>
    </Sheet>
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

function ListSheet({ list, onClose, onSave }: {
  list?: ShoppingList
  onClose: () => void
  onSave: (name: string, byStore: boolean) => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [byStore, setByStore] = useState<boolean | null>(list ? list.by_store : null)
  const shownByStore = byStore ?? guessByStore(name)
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
