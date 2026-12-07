import { useEffect, useMemo, useRef, useState } from 'react'
import './lists.css'
import { AddField, AddSheet, type AddFieldHandle } from './AddSheet'
import { useWide } from './media'
import { checkCatalog } from './catalog'
import { Back, Down, Lock, More, Plus } from './icons'
import {
  awaitingCheck, blocks, buildRows, canChangePrivacy, checkedRows, kindRules, listGrouping, listKind, listProgress, listView, onList, openSections, partLabel,
  type Block, type ListItem, type Row, type Section, type ShoppingList,
} from './lists'
import { PageHeader } from './PageHeader'
import { listHash, planList } from './route'
import type { ListsState } from './useLists'
import { Toast, useTimedValue } from './Toast'
import { Family, ItemRow, useSettleQueue } from './ListRows'
import { KindIcon, ListMenu, ListSheet, MergeSheet, PantryStep, RowSheet } from './ListSheets'
import { pullReady, pullThreshold, syncLabel } from './syncStatus'
import { usePullToRefresh } from './usePull'

type Bought = { text: string; undo: () => void; names: string[]; parts: ListItem[] }
type SheetState = null | 'new' | { menu: ShoppingList } | { edit: ShoppingList } | { row: Row } | { family: Block & { kind: 'family' } }

export function Lists({ state, open }: { state: ListsState; open?: string }) {
  const { lists, items, actions, loaded, error, sync, waiting } = state
  const [browsing, setBrowsing] = useState(false)
  const view = listView(lists, open, loaded, planList, !browsing)
  const list = view.kind === 'list' ? view.list : undefined
  const fromOverview = useRef(false)
  const stale = open !== undefined && open !== planList && view.kind !== 'loading' && list?.id !== open
  useEffect(() => {
    if (stale) location.replace('#lister')
  }, [stale])
  const goBack = () => {
    setBrowsing(true)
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
  const addField = useRef<AddFieldHandle>(null)
  const [boughtOpen, setBoughtOpen] = useState(false)
  const wide = useWide()
  const [toast, showToast, hideToast] = useTimedValue<Bought>()
  useEffect(() => {
    if (view.kind !== 'overview') return
    fromOverview.current = false
    setPantry(false)
  }, [view.kind])

  useEffect(() => {
    checkCatalog()
  }, [])

  const canType = wide && !!list && !pantry && sheet === null
  useEffect(() => {
    if (!canType) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return
      if (e.key.length !== 1 || e.key === ' ') return
      const el = document.activeElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable)) return
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      addField.current?.start(e.key === '/' ? '' : e.key)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [canType])

  const planTarget = lists.find((l) => l.is_default)
  const waitingItems = useMemo(() => items.filter((i) => i.list_id === planTarget?.id && awaitingCheck(i)), [items, planTarget?.id])
  const newCount = buildRows(waitingItems, true).length
  const mine = useMemo(() => items.filter((i) => i.list_id === list?.id), [items, list?.id])
  const visible = useMemo(() => mine.filter(onList), [mine])
  const grouping = list ? listGrouping(list) : 'varegruppe'
  const kind = list ? listKind(list) : 'dagligvarer'
  const rules = kindRules(kind)
  const rows = useMemo(() => buildRows(visible, grouping !== 'ingen'), [visible, grouping])
  const bought = checkedRows(rows)
  const groups: Section[] = openSections(rows, grouping, rules.grocery, mine)
  const inPantry = pantry && !!list?.is_default

  const actionsRef = useRef(actions)
  actionsRef.current = actions
  const settle = useSettleQueue((row) => {
    actionsRef.current.toggle(row)
    showToast((prev) => {
      const fresh = prev && prev.names.length > 0 ? prev : null
      const names = [...(fresh?.names ?? []), row.name]
      const parts = [...(fresh?.parts ?? []), ...row.parts]
      return { names, parts, text: `${names.length === 1 ? names[0] : `${names.length} varer`} købt.`, undo: () => actionsRef.current.uncheck(parts) }
    })
  })

  const clearBought = () => {
    const parts = bought.flatMap((r) => r.parts)
    actions.clear(parts)
    showToast({ text: `${bought.length === 1 ? '1 vare' : `${bought.length} varer`} ryddet.`, undo: () => actions.restore(parts), names: [], parts: [] })
  }

  const label = (p: ListItem) => partLabel(p, state.who)
  const [pullNote, showPullNote] = useTimedValue<{ text: string; ok: boolean }>(2500)
  const pull = usePullToRefresh(!wide && view.kind !== 'loading' && sheet === null && adding === null, async () => {
    const ok = await state.refresh()
    showPullNote(ok ? { text: 'Opdateret', ok } : { text: 'Kunne ikke opdatere', ok })
  })
  const syncText = syncLabel(sync, waiting)
  const statusLine = syncText ? (
    <button type="button" className={`sync-line sync-${sync}`} aria-label={`${syncText} Tryk for at prøve igen.`} onClick={() => {
      state.refresh()
    }}>{syncText}</button>
  ) : pullNote && <span className={`sync-line${pullNote.ok ? ' sync-done' : ' sync-failed'}`}>{pullNote.text}</span>
  const statusSub = statusLine ? <span className="sync-status" role="status">{statusLine}</span> : undefined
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
          lead={<button type="button" className="icon-btn quiet back-btn" aria-label="Tilbage til lister" onClick={goBack}><Back /></button>}
          title={list.name}
          sub={statusSub}
        />
      ) : (
        <PageHeader
          className="lists-head"
          title="Lister"
          sub={statusSub}
        />
      )}
      {pull.phase !== 'idle' && (
        <div
          className={`pull-ind${pull.phase === 'refreshing' ? ' busy' : ` pulling${pullReady(pull.offset) ? ' ready' : ''}`}`}
          style={{ transform: `translate(-50%, ${pull.phase === 'refreshing' ? pullThreshold : pull.offset}px)` }}
          aria-hidden
        >
          <svg viewBox="0 0 24 24" style={pull.phase === 'pulling' ? { transform: `rotate(${pull.offset * 3}deg)` } : undefined}>
            <path d="M20 12a8 8 0 1 1-2.34-5.66" />
            <path d="M20 4v4.5h-4.5" />
          </svg>
        </div>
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
                      <span className="list-card-kind" aria-hidden><KindIcon kind={listKind(l)} /></span>
                      {l.name}
                      {l.private && <span className="list-card-lock" role="img" aria-label="Privat"><Lock /></span>}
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
            {wide && (
              <li className="list-card list-card-new">
                <button type="button" className="list-card-open" onClick={() => setSheet('new')}><Plus />Ny liste</button>
              </li>
            )}
          </ul>
          {!wide && <button type="button" className="add-fab" onClick={() => setSheet('new')}><Plus />Ny liste</button>}
        </>
      )}

      {list && (inPantry ? (
        <PantryStep items={waitingItems} state={state} onDone={() => setPantry(false)} />
      ) : (
        <>
          {wide && <AddField key={list.id} ref={addField} state={state} listId={list.id} listName={list.name} kind={kind} />}
          {list.is_default && planNews}

          {loaded && groups.length === 0 && bought.length === 0 && <p className="hint list-empty">Listen er tom.</p>}

          <div className="grocery-grid lists-grid">
            {groups.map((s) => (
              <section key={s.id} className={`gcard${s.tone ? ` tone-${s.tone}` : ''}`}>
                {s.label && <h2><span>{s.label}</span><span className="gcount">{s.rows.length}</span></h2>}
                <ul className="rows">
                  {(grouping === 'varegruppe' ? blocks(s.rows) : s.rows.map((row): Block => ({ kind: 'row', row }))).map((b) => b.kind === 'row'
                    ? <ItemRow key={b.row.key} row={b.row} amounts={rules.amounts} sub={s.subs?.get(b.row.key)} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(b.row)} onMenu={() => setSheet({ row: b.row })} />
                    : (
                      <Family key={b.family} block={b} onMerge={b.rows.length > 1 ? () => setSheet({ family: b }) : undefined} onSplit={b.rows.some((r) => r.merged) ? () => actions.split(b.rows) : undefined}>
                        {b.rows.map((r) => (
                          <ItemRow key={r.key} row={r} amounts={rules.amounts} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(r)} onMenu={() => setSheet({ row: r })} />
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
                      <ItemRow key={r.key} row={r} amounts={rules.amounts} label={label} who={state.who} onSettle={settle} onUncheck={() => actions.toggle(r)} onMenu={() => setSheet({ row: r })} />
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </>
      ))}

      {toast && <Toast text={toast.text} onUndo={() => {
        toast.undo()
        hideToast()
      }} />}

      {list && !wide && !inPantry && (
        <button type="button" className={`add-fab${toast ? ' raised' : ''}`} onClick={() => setAdding('')}><Plus />Tilføj</button>
      )}
      {adding !== null && list && !wide && <AddSheet state={state} listId={list.id} listName={list.name} kind={kind} initial={adding} onClose={() => setAdding(null)} />}


      {sheet && typeof sheet === 'object' && 'menu' in sheet && (
        <ListMenu
          list={sheet.menu}
          onClose={() => setSheet(null)}
          onEdit={() => setSheet({ edit: sheet.menu })}
          onDelete={() => {
            actions.deleteList(sheet.menu.id)
            setSheet(null)
          }}
        />
      )}
      {sheet === 'new' && (
        <ListSheet me={state.me} onClose={() => setSheet(null)} onSave={(f) => {
          const id = actions.createList(f.name, f.kind, f.groupBy, f.isPrivate)
          setSheet(null)
          show(id)
        }} />
      )}
      {sheet && typeof sheet === 'object' && 'edit' in sheet && (
        <ListSheet
          list={sheet.edit}
          me={state.me}
          onClose={() => setSheet(null)}
          onSave={(f) => {
            const changed = f.isPrivate !== sheet.edit.private && canChangePrivacy(sheet.edit, state.me)
            const fields = sheet.edit.is_default ? { name: f.name, group_by: f.groupBy } : { name: f.name, kind: f.kind, group_by: f.groupBy }
            actions.updateList(sheet.edit.id, changed ? { ...fields, private: f.isPrivate } : fields)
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
          aisles={grouping === 'varegruppe'}
          amounts={rules.amounts}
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
