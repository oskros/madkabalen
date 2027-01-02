import { useEffect, useMemo, useRef, useState } from 'react'
import './lists.css'
import { AddField, AddSheet, type AddFieldHandle } from './AddSheet'
import { useWide } from './media'
import { checkCatalog } from './catalog'
import { useShopFacts } from './shopFacts'
import { Calendar, Check, Down, Lock, More, Plus } from './icons'
import {
  haveAmountOf, haveLeft, isPending, toListCount, blocks, buildRows, groupOf, canChangePrivacy, checkedRows, hasAvatarSlot, kindRules, listGrouping, listKind, listSummary, listView, onList, openSections, partLabel, recipeOnList, revertPatches, rowAvatar,
  type Block, type HaveAmount, type ListItem, type ListKind, type Row, type Section, type ShoppingList, type StoreOrder,
} from './shoppingLists'
import { boughtOpenKey, isBoughtOpen, setBoughtOpen } from './listSync'
import { dateLabel, rangeLabel } from './dates'
import { PageHeader } from './PageHeader'
import { ALL_LISTS, festHash, isRecalled, leaveRecalled, listHash, PLAN_LIST } from './route'
import { cachedMenuName } from './festApi'
import type { ListsState } from './useLists'
import { Toast, useTimedValue } from './Toast'
import { Family, ItemRow, useSettleQueue } from './ListRows'
import { HaveSheet, haveText } from './HaveAmount'
import { KindIcon, ListSheet, MergeSheet, RowSheet } from './ListSheets'
import { syncLabel } from './syncStatus'
import { usePullToRefresh } from './usePull'
import { PullIndicator } from './PullIndicator'
import { capitalise, count } from './text'
import { useOverviewBack } from './useOverviewBack'
import { HaveReview, type FreezerChoice } from './HaveReview'
import { useFabCollapsed } from './fabScroll'
import { canEdit } from './rename'
import { Collapse } from './Collapse'
import { boughtTotal, swapPatches, swapsFor, swapTotal, useSubstitutes } from './substitutes'

const KIND_TONES: Record<ListKind, string> = {
  dagligvarer: 'produce',
  gaver: 'meat',
  apotek: 'frost',
  byggemarked: 'pantry',
  toj: 'meat',
  fest: 'drinks',
  rejse: 'frost',
  husprojekter: 'pantry',
  haveprojekter: 'produce',
  andet: 'kale',
}

type Bought = { text: string; undo: () => void; names: string[]; parts: ListItem[] }
type SheetState = null | 'new' | { edit: ShoppingList } | { row: Row } | { have: Row; amount: HaveAmount } | { family: Block & { kind: 'family' } }

/** `reviewAsked`: Gennemgå after saving a plan, so the review of the plan's new items starts as soon as they are on the list. */
export function Lists({ state, open, freezer, storeOrder, reviewAsked = false, onReviewTaken, festmenus = false }: { state: ListsState; open?: string; freezer: FreezerChoice; storeOrder: StoreOrder; reviewAsked?: boolean; onReviewTaken?: () => void; festmenus?: boolean }) {
  const { lists, items, actions, loaded, error, sync, unsent } = state
  const [browsing, setBrowsing] = useState(false)
  const view = listView(lists, open, loaded, PLAN_LIST, !browsing)
  const list = view.kind === 'list' ? view.list : undefined
  const recalledGone = view.kind === 'missing' && isRecalled(location.hash)
  useEffect(() => {
    if (recalledGone) leaveRecalled('lister')
  }, [recalledGone])
  const overview = useOverviewBack('#lister', view.kind === 'overview')
  const goBack = () => {
    setBrowsing(true)
    overview.goBack()
  }
  const show = (id: string) => {
    overview.markFromOverview()
    location.hash = listHash(id)
  }

  const [sheet, setSheet] = useState<SheetState>(null)
  const [reviewingPending, setReviewingPending] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const addField = useRef<AddFieldHandle>(null)
  const [, rememberBought] = useState(0)
  const boughtKey = boughtOpenKey(state.householdId)
  const boughtOpen = !!list && isBoughtOpen(localStorage, boughtKey, list.id)
  const toggleBought = () => {
    if (!list) return
    setBoughtOpen(localStorage, boughtKey, list.id, !boughtOpen)
    rememberBought((n) => n + 1)
  }
  const wide = useWide()
  const [toast, showToast, hideToast] = useTimedValue<Bought>()
  useEffect(() => {
    if (view.kind === 'overview') setReviewingPending(false)
  }, [view.kind])

  useEffect(() => {
    checkCatalog()
  }, [])
  const factsReady = useShopFacts()

  const canType = wide && !!list && !reviewingPending && sheet === null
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
  const pendingItems = useMemo(() => items.filter((i) => i.list_id === planTarget?.id && isPending(i)), [items, planTarget?.id])
  const pendingRows = buildRows(pendingItems, true)
  const pendingCount = pendingRows.length
  const newCount = toListCount(pendingRows)
  useEffect(() => {
    if (!reviewAsked || pendingCount === 0 || !list?.is_default) return
    setReviewingPending(true)
    onReviewTaken?.()
  }, [reviewAsked, pendingCount, list?.id])
  const mine = useMemo(() => items.filter((i) => i.list_id === list?.id), [items, list?.id])
  const visible = useMemo(() => mine.filter(onList), [mine])
  const grouping = list ? listGrouping(list) : 'varegruppe'
  const kind = list ? listKind(list) : 'dagligvarer'
  const rules = kindRules(kind)
  const rows = useMemo(() => buildRows(visible, grouping !== 'ingen'), [visible, grouping])
  const bought = checkedRows(rows)
  const groups: Section[] = openSections(rows, grouping, rules.grocery, mine, storeOrder)
  const inPendingStep = reviewingPending && !!list?.is_default
  const tone = `tone-${KIND_TONES[kind]}`
  const plain = grouping === 'ingen'
  const fab = !!list && !wide && !inPendingStep
  const fabCollapsed = useFabCollapsed(fab)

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
    showToast({ text: `${count(bought.length, 'vare', 'varer')} ryddet.`, undo: () => actions.restore(parts), names: [], parts: [] })
  }

  const label = (p: ListItem) => partLabel(p, state.who)
  const subs = useSubstitutes(state.householdId)
  const slot = !!list && hasAvatarSlot(rows, list, state.me, state.names)
  const rowProps = (r: Row) => ({
    row: r, amounts: rules.amounts, label, slot, avatar: list ? rowAvatar(r, list, state.me, state.names) : null, arrived: r.parts.some((p) => p.id in state.arrived),
    onSettle: settle, onUncheck: () => actions.toggle(r), onMenu: () => setSheet({ row: r }), more: wide, swap: swapsFor(r, subs) !== null, total: boughtTotal(r, subs),
    ...haveProps(r),
  })
  const haveProps = (r: Row) => {
    const amount = rules.amounts ? haveAmountOf(r) : null
    return amount ? { left: haveLeft(r), onAmount: () => setSheet({ have: r, amount }) } : {}
  }
  const boughtPart = (where: string) => bought.length > 0 && (
    <section key={list?.id} className={`bought ${where}${boughtOpen ? '' : ' closed'}`} aria-label="Købt">
      <div className="bought-head">
        <button type="button" className="bought-toggle" aria-label={`Købt (${bought.length})`} data-count={bought.length} aria-expanded={boughtOpen} onClick={toggleBought}>
          <Down /><span className="bought-label">Købt ({bought.length})</span>
        </button>
        <button type="button" className="link-btn" onClick={clearBought}>Ryd</button>
      </div>
      <Collapse open={boughtOpen}>
        <ul className="rows">
          {bought.map((r) => <ItemRow key={r.key} {...rowProps(r)} />)}
        </ul>
      </Collapse>
    </section>
  )
  const [pullNote, showPullNote] = useTimedValue<{ text: string; ok: boolean }>(2500)
  const pull = usePullToRefresh(!wide && view.kind !== 'loading' && sheet === null && adding === null, async () => {
    const ok = await state.refresh()
    showPullNote(ok ? { text: 'Opdateret', ok } : { text: 'Kunne ikke opdatere', ok })
  })
  const syncText = syncLabel(sync, unsent)
  const statusLine = syncText ? (
    <button type="button" className={`sync-line sync-${sync}`} aria-label={`${/[.…]$/.test(syncText) ? syncText : `${syncText}.`} Prøv igen.`} onClick={() => {
      state.refresh()
    }}>{syncText}</button>
  ) : pullNote && <span className={`sync-line${pullNote.ok ? ' sync-done' : ' sync-failed'}`}>{pullNote.text}</span>
  const statusSub = statusLine ? <span className="sync-status" role="status">{statusLine}</span> : undefined
  const menuId = mine.find((i) => i.menu_id)?.menu_id
  const menuLink = festmenus && menuId && list && (
    <a className="link-btn small list-menu-link" href={festHash(menuId)}>Festmenu: {cachedMenuName(state.householdId, menuId) ?? list.name}</a>
  )
  const pendingNotice = pendingCount > 0 && planTarget && (
    <div className="plan-news" role="status">
      <span className="plan-news-icon" aria-hidden><Calendar /></span>
      <span className="plan-news-text">
        <strong>{newCount ? `${count(newCount, 'vare', 'varer')} fra madplanen` : 'Varer fra madplanen'}</strong>
      </span>
      <button className="btn small" onClick={() => {
        setReviewingPending(true)
        if (list?.id !== planTarget.id) show(planTarget.id)
      }}>Tjek hvad I har</button>
    </div>
  )

  return (
    <>
      {list ? (
        <PageHeader
          className={`lists-head ${tone}`}
          compact
          truncate
          back={inPendingStep
            ? { label: 'Listen', name: 'Tilbage til listen', onClick: () => setReviewingPending(false) }
            : { label: 'Alle lister', name: 'Tilbage til alle lister', onClick: goBack }}
          lead={<span className="list-tile" aria-hidden><KindIcon kind={kind} /></span>}
          title={list.name}
          trail={!inPendingStep && <button type="button" className="icon-btn quiet" aria-label="Ret listen" title="Ret listen" onClick={() => setSheet({ edit: list })}><More /></button>}
          sub={menuLink && !inPendingStep ? <>{menuLink}{statusSub}</> : statusSub}
        />
      ) : view.kind === 'missing' || (view.kind === 'loading' && open && open !== ALL_LISTS && open !== PLAN_LIST) ? (
        <PageHeader className="lists-head" compact truncate back={{ label: 'Alle lister', name: 'Tilbage til alle lister', onClick: goBack }} title={view.kind === 'loading' ? '\u00a0' : 'Lister'} />
      ) : (
        <PageHeader
          className="lists-head"
          title="Lister"
          sub={statusSub}
        />
      )}
      <PullIndicator pull={pull} />

      {error && <p className="error">{error}</p>}
      {view.kind === 'loading' && <p className="hint">Henter lister…</p>}
      {view.kind === 'missing' && !recalledGone && (
        <div className="gone-page">
          <p>Listen findes ikke længere.</p>
          <a className="btn compact" href="#lister">Til lister</a>
        </div>
      )}

      {view.kind === 'overview' && (
        <>
          {pendingNotice}
          <ul className="ov-cards list-cards">
            {[...lists].sort((a, b) => Number(b.is_default) - Number(a.is_default)).map((l) => {
              const s = listSummary(items, l, undefined, storeOrder, !(l.is_default && pendingNotice))
              const notes = [...(l.is_default ? [s.span ? `Madplanens liste til ${rangeLabel(s.span[0], s.span[1])}` : 'Madplanens liste'] : []), ...s.notes]
              return (
                <li key={l.id} className={`ov-card list-card tone-${KIND_TONES[listKind(l)]}${l.is_default ? ' lead' : ''}`}>
                  <a className="list-card-open" href={listHash(l.id)} onClick={overview.markFromOverview}>
                    <span className="list-card-head">
                      <span className="list-tile" aria-hidden><KindIcon kind={listKind(l)} /></span>
                      <span className="list-card-title">
                        <span className="ov-title list-card-name">
                          <strong>{l.name}</strong>
                          {l.private && <span className="list-card-lock" role="img" aria-label="Privat"><Lock /></span>}
                          {s.left > 0 && <span className="section-count list-card-count">{s.left}<span className="sr-only"> mangler</span></span>}
                        </span>
                        {notes.length > 0 && (
                          <span className="ov-notes">
                            {notes.map((n) => <span key={n}>{n}</span>)}
                          </span>
                        )}
                      </span>
                    </span>
                    {s.preview.length > 0 && (
                      <span className="list-card-preview">
                        {s.preview.map((name, i) => <span key={i} className="list-card-item">{name}</span>)}
                        {s.more > 0 && <span className="list-card-item list-card-rest">+{s.more}</span>}
                      </span>
                    )}
                  </a>
                  <button type="button" className="icon-btn quiet list-card-more" aria-label={`Ret ${l.name}`} onClick={() => setSheet({ edit: l })}><More /></button>
                </li>
              )
            })}
          </ul>
          <div className="actions new-list">
            <button type="button" className="btn primary" onClick={() => setSheet('new')}><Plus />Ny liste</button>
          </div>
        </>
      )}

      {list && (inPendingStep ? (
        factsReady && <HaveReview items={pendingItems} state={state} freezer={freezer} onDone={() => setReviewingPending(false)} onUndoable={(text, undo) => showToast({ text, undo, names: [], parts: [] })} />
      ) : (
        <>
          {wide && <AddField key={list.id} ref={addField} state={state} listId={list.id} listName={list.name} kind={kind} />}
          {list.is_default && pendingNotice}

          {loaded && groups.length === 0 && (
            <div className={`list-empty ${bought.length > 0 ? 'tone-kale' : tone}`}>
              <span className="list-tile" aria-hidden>{bought.length > 0 ? <Check /> : <KindIcon kind={kind} />}</span>
              <p className="list-empty-title">{bought.length > 0 ? 'Alt er købt.' : 'Listen er tom.'}</p>
              {bought.length === 0 && <p className="hint">{wide ? 'Skriv en vare i feltet.' : 'Tryk på Tilføj.'}</p>}
            </div>
          )}

          <div className={`grocery-grid lists-grid${plain ? ' plain' : ''}`}>
            {groups.map((s) => (
              <section key={s.id} className={`section-card${s.tone ? ` tone-${s.tone}` : ''}${plain ? ` plain ${tone}` : ''}`}>
                {s.label && <h2><span>{s.day ? <>Køb <time className="buy-day" dateTime={s.day}>{dateLabel(s.day)}</time></> : s.label}</span><span className="section-count">{s.rows.length}</span>{s.recipe && list && (
                  <button type="button" className="link-btn small" aria-label={`Fjern ${s.label} fra listen`} onClick={() => {
                    const added = recipeOnList(items, list.id, s.recipe!).added
                    actions.drop(added.map((i) => i.id))
                    showToast({ text: `${s.label} fjernet.`, undo: () => actions.insert(added), names: [], parts: [] })
                  }}>Fjern</button>
                )}</h2>}
                {plain && <div className="card-head"><span>Mangler</span><span className="section-count">{s.rows.length}</span></div>}
                <ul className="rows">
                  {(grouping === 'varegruppe' ? blocks(s.rows) : s.rows.map((row): Block => ({ kind: 'row', row }))).map((b) => b.kind === 'row'
                    ? <ItemRow key={b.row.key} {...rowProps(b.row)} sub={s.subs?.get(b.row.key)} />
                    : (
                      <Family key={b.family} block={b} onMerge={b.rows.length > 1 ? () => setSheet({ family: b }) : undefined} onKeepApart={b.rows.length > 1 ? () => {
                        const parts = b.rows.flatMap((r) => r.parts)
                        const patches = actions.keepApart(b.rows)
                        showToast({ text: `${capitalise(b.label)} hver for sig.`, undo: () => actions.patch(revertPatches(parts, patches)), names: [], parts: [] })
                      } : undefined} onSplit={b.rows.some((r) => r.merged) ? () => actions.split(b.rows) : undefined}>
                        {b.rows.map((r) => <ItemRow key={r.key} {...rowProps(r)} />)}
                      </Family>
                    ))}
                </ul>
                {plain && wide && boughtPart('bought-fold')}
              </section>
            ))}
          </div>
          {!(plain && wide && groups.length > 0) && boughtPart('bought-strip')}
        </>
      ))}

      {toast && <Toast text={toast.text} onAction={() => {
        toast.undo()
        hideToast()
      }} />}

      {fab && (
        <button type="button" className={`add-fab${toast ? ' raised' : ''}${fabCollapsed ? ' collapsed' : ''}`} aria-label="Tilføj" onClick={() => setAdding('')}>
          <Plus /><span className="add-fab-label" aria-hidden>Tilføj</span>
        </button>
      )}
      {adding !== null && list && !wide && <AddSheet state={state} listId={list.id} listName={list.name} kind={kind} initial={adding} onClose={() => setAdding(null)} />}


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
          onDelete={() => {
            if (sheet.edit.id === open) location.replace('#lister')
            actions.deleteList(sheet.edit.id)
            setSheet(null)
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'family' in sheet && (
        <MergeSheet
          block={sheet.family}
          onClose={() => setSheet(null)}
          onPick={(target) => {
            const parts = sheet.family.rows.flatMap((r) => r.parts)
            const patches = actions.merge(sheet.family.rows, target)
            setSheet(null)
            showToast({ text: `Køber ${target.name}.`, undo: () => actions.patch(revertPatches(parts, patches)), names: [], parts: [] })
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && 'have' in sheet && (
        <HaveSheet name={sheet.have.name} amount={sheet.amount} onClose={() => setSheet(null)} onSave={(have) => {
          const row = sheet.have
          const patches = actions.setHaveAmount(row, have)
          setSheet(null)
          if (have >= sheet.amount.need) showToast({ text: haveText(row.name), undo: () => actions.patch(revertPatches(row.parts, patches)), names: [], parts: [] })
        }} />
      )}
      {sheet && typeof sheet === 'object' && 'row' in sheet && (
        <RowSheet
          row={sheet.row}
          aisles={grouping === 'varegruppe'}
          grocery={rules.grocery}
          order={storeOrder}
          amounts={rules.amounts}
          label={label}
          onClose={() => setSheet(null)}
          onCategory={(c) => {
            const row = sheet.row
            const before = row.category
            actions.setCategory(row, c)
            setSheet(null)
            showToast({ text: `Husket under ${groupOf(c, rules.grocery).label}.`, undo: () => actions.setCategory(row, before), names: [], parts: [] })
          }}
          onEdit={canEdit(sheet.row) ? (draft, before) => {
            const row = sheet.row
            const patches = actions.edit(row, draft, before)
            setSheet(null)
            if (!patches.length) return
            const renamed = patches[0].patch.name
            showToast({ text: renamed ? `Omdøbt til ${renamed}.` : `${row.name} rettet.`, undo: () => actions.unedit(row.parts), names: [], parts: [] })
          } : undefined}
          swaps={swapsFor(sheet.row, subs)}
          total={boughtTotal(sheet.row, subs)}
          onSwap={(choice) => {
            const row = sheet.row
            const parts = row.parts
            const patches = swapPatches(row, choice)
            actions.patch(patches)
            setSheet(null)
            const amount = swapTotal(row, choice)
            showToast({ text: `Køber ${[amount, choice.name].filter(Boolean).join(' ')}.`, undo: () => actions.patch(revertPatches(parts, patches)), names: [], parts: [] })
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

