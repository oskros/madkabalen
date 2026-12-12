import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type Ref } from 'react'
import './addSheet.css'
import * as api from './api'
import { addedCount, asHit, exactHit, fold, historyFor, hold, keyOf, knownName, matches, readTyped, related, savedSpelling, shownOf, summarise, tapped, tier, typedHit, typeText, TYPED_ID, type Entry, type Hit, type Pop, type ShopItem, type Shown, type Typed } from './addSearch'
import { AddRow } from './AddRow'
import { useCatalog, useShopCatalog } from './catalog'
import { Check, Close, Left, Plus } from './icons'
import { groupOf, kindRules, onList, sameKindLists, type ListItem, type ListKind } from './shoppingLists'
import { formatAmount } from './text'
import { Toast, useTimedValue } from './Toast'
import { BackCloses } from './Sheet'
import type { ListsState } from './useLists'
import { useKeyboardFit } from './useKeyboardFit'
import { useVisualViewport } from './media'

type Undo = { text: string; run: () => void }
type Found = Omit<Shown, 'typed'>

const NO_CATALOG: Entry[] = []
const NO_SHOP: ShopItem[] = []
const UNSHOWN = new Set(['other', 'unfiled'])

const tick = () => navigator.vibrate?.(10)

function useAdd(state: ListsState, listId: string, initial: string, kind: ListKind) {
  const rules = kindRules(kind)
  const [field, setField] = useState(() => typeText(initial))
  const text = field.text
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set())
  const [typedIds, setTypedIds] = useState<string[]>([])
  const [pops, setPops] = useState<ReadonlyMap<string, Pop>>(new Map())
  const fullCatalog = useCatalog()
  const catalog = rules.grocery ? fullCatalog : NO_CATALOG
  const fullShop = useShopCatalog()
  const shop = rules.grocery ? fullShop : NO_SHOP
  const [extra, setExtra] = useState<{ q: string; names: string[] }>({ q: '', names: [] })
  const [undo, flash, clearUndo] = useTimedValue<Undo>()

  const setText = (t: string) => {
    setField(typeText(t))
    setTypedIds([])
    setPops(new Map())
  }
  const pop = (id: string, dir: Pop) => setPops((prev) => new Map(prev).set(id, dir))
  const own = (id: string | null) => {
    if (id) setMine((prev) => new Set(prev).add(id))
    return id
  }

  const parsed = readTyped(text, shop, rules.amounts)
  const q = fold(parsed.name)
  useEffect(() => {
    if (q.length < 2 || !rules.grocery) return
    let live = true
    const t = setTimeout(() => api.ingredientNames(q, 8).then((names) => live && setExtra({ q, names })).catch(() => {}), 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, rules.grocery])

  const { items } = state
  const kinIds = useMemo(() => sameKindLists(state.lists, kind), [state.lists, kind])
  const pool = useMemo(() => historyFor(state.past, items, kinIds), [state.past, items, kinIds])
  const known = useMemo(() => summarise(pool), [pool])
  const open = useMemo(() => {
    const m = new Map<string, ListItem[]>()
    for (const i of items) if (i.list_id === listId && onList(i) && i.checked_at === null) m.set(keyOf(i), [...(m.get(keyOf(i)) ?? []), i])
    return m
  }, [items, listId])
  const openIds = useMemo(() => new Set([...open.values()].flat().map((i) => i.id)), [open])

  const local = useMemo((): Found => {
    if (!q) {
      const often = [...known].filter((k) => k.count > 1).sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, 8)
      return { hits: often.map(asHit), related: [], often: true }
    }
    const { hits, best } = matches(q, known, catalog, parsed.qty !== null || !rules.amounts, 8, shop)
    const rel = best ? related(best, known, catalog, pool, new Set(hits.map((h) => h.key))) : []
    return { hits, related: rel, often: false }
  }, [q, known, catalog, pool, parsed.qty, rules.amounts, shop])
  const found = useMemo((): Found => {
    if (!rules.grocery || extra.q !== q || local.often) return local
    const taken = new Set([...local.hits, ...local.related].map((h) => h.key))
    const more = extra.names.map((n) => asHit(knownName(n)))
      .filter((h) => tier(h.name, q) >= 0 && !taken.has(h.key) && taken.add(h.key))
      .slice(0, Math.max(0, 8 - local.hits.length))
    return more.length ? { ...local, hits: [...local.hits, ...more] } : local
  }, [local, extra, q, rules.grocery])
  const typed: Typed | null = parsed.name ? { text: text.trim(), name: parsed.name, qty: parsed.qty, unit: parsed.unit } : null
  const live: Shown = { typed, ...found }
  const results = shownOf(field, live)
  const typedQty = results.typed ?? { qty: null, unit: null }

  const settle = (keepTyped: boolean) => setField((f) => tapped(f, live, keepTyped))

  const partsOf = (h: Hit) => h.id === TYPED_ID
    ? [...open.values()].flat().filter((i) => typedIds.includes(i.id))
    : (open.get(h.key) ?? []).filter((i) => h.qty === null || (Number(i.qty) === h.qty && i.unit === h.unit))
  const isOn = (h: Hit) => partsOf(h).length > 0
  const isFresh = (h: Hit) => partsOf(h).some((i) => mine.has(i.id))
  const addedAmount = (h: Hit) => {
    const part = partsOf(h).filter((i) => mine.has(i.id)).at(-1)
    return part && part.qty !== null ? formatAmount(Number(part.qty), part.unit) : ''
  }

  const addLine = (t: Typed) => {
    const id = own(state.actions.add(listId, t.text, undefined, rules.amounts))
    if (id) setTypedIds((prev) => [...prev, id])
    pop(TYPED_ID, 'in')
    settle(true)
  }
  const addHit = (h: Hit) => {
    const qty = !rules.amounts ? null : h.qty !== null ? { qty: h.qty, unit: h.unit } : typedQty.qty !== null ? { qty: typedQty.qty, unit: typedQty.unit } : null
    const amount = qty ? `${formatAmount(qty.qty, qty.unit)} ` : ''
    own(state.actions.add(listId, `${amount}${h.name}`, { name: h.name, key: h.key, category: h.category }, rules.amounts))
    pop(h.id, 'in')
    settle(typedIds.length > 0)
  }
  const addTyped = () => {
    if (!typed) return
    const hit = exactHit(typed, live.hits)
    if (hit) addHit(hit)
    else addLine(typed)
  }
  const tapHit = (h: Hit) => {
    tick()
    const parts = partsOf(h)
    if (parts.length > 0) {
      state.actions.clear(parts)
      pop(h.id, 'out')
      flash({ text: `${h.name} fjernet.`, run: () => state.actions.restore(parts) })
      return
    }
    if (h.id === TYPED_ID) {
      if (results.typed) addLine(results.typed)
      return
    }
    addHit(h)
  }

  return { text, setText, results, isOn, isFresh, addedAmount, pops, addTyped, tapHit, undo, clearUndo, count: addedCount(mine, openIds), grocery: rules.grocery }
}

type AddState = ReturnType<typeof useAdd>

function Results({ add }: { add: AddState }) {
  const { results, isOn, isFresh, addedAmount, pops, tapHit, grocery } = add
  const row = (h: Hit, typed = false) => {
    const on = isOn(h)
    const amount = typed ? '' : (on && addedAmount(h)) || formatAmount(h.qty, h.unit)
    const tag = typed || UNSHOWN.has(h.category) ? undefined : groupOf(h.category, grocery).label
    const name = typed && results.typed ? savedSpelling(results.typed) : h.name
    return (
      <AddRow key={h.id} on={on} fresh={isFresh(h)} pop={pops.get(h.id)} className={typed ? 'typed' : ''} tag={tag} onTap={() => tapHit(h)} label={`${on ? 'Fjern' : 'Tilføj'} ${name}${amount ? `, ${amount}` : ''}`}
        after={on && <button type="button" className="icon-btn quiet small add-x" {...hold} aria-label={`Fjern ${name}`} onClick={() => tapHit(h)}><Close /></button>}>
        {typed && !on ? `Tilføj “${name}”` : name}{amount && <span className="add-amount">, {amount}</span>}
      </AddRow>
    )
  }
  return (
    <div className="add-results">
      {results.often && results.hits.length > 0 && <h3 className="add-head">Ofte købt</h3>}
      <ul className="add-list">{results.hits.map((h) => row(h))}</ul>
      {results.typed && !exactHit(results.typed, results.hits) && <ul className="add-list">{row(typedHit(results.typed), true)}</ul>}
      {results.related.length > 0 && (
        <>
          <h3 className="add-head">Relaterede</h3>
          <ul className="add-list">{results.related.map((h) => row(h))}</ul>
        </>
      )}
    </div>
  )
}

function UndoBar({ add }: { add: AddState }) {
  if (!add.undo) return null
  const u = add.undo
  return <Toast className="add-undo" keepFocus text={u.text} onAction={() => {
    u.run()
    add.clearUndo()
  }} />
}

export function AddSheet({ state, listId, listName, kind, initial = '', onClose }: {
  state: ListsState
  listId: string
  listName: string
  kind: ListKind
  initial?: string
  onClose: () => void
}) {
  const add = useAdd(state, listId, initial, kind)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useVisualViewport(panel, true, (el, vv) => {
    el.style.height = `${Math.round(vv.height)}px`
    el.style.top = `${Math.round(vv.offsetTop)}px`
  })
  useLayoutEffect(() => {
    const el = input.current
    if (el) {
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.addTyped()
    input.current?.focus()
  }
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    onClose()
  }
  return (
    <div ref={panel} className="add-sheet" role="dialog" aria-modal="true" aria-label={`Tilføj til ${listName}`} onKeyDown={keys}>
      <BackCloses onClose={onClose} />
      <form className="add-sheet-head" onSubmit={submit}>
        <button type="button" className="icon-btn quiet" aria-label="Tilbage" onClick={onClose}><Left /></button>
        <span className="add-sheet-field">
          <input
            ref={input}
            type="search"
            className="add-input"
            value={add.text}
            onChange={(e) => add.setText(e.target.value)}
            placeholder={kindRules(kind).grocery ? `Tilføj til ${listName}, fx 2 l mælk` : `Tilføj til ${listName}`}
            aria-label="Tilføj"
            enterKeyHint="done"
            autoComplete="off"
            autoCapitalize="none"
          />
          {add.text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" {...hold} onClick={() => {
            add.setText('')
            input.current?.focus()
          }}><Close /></button>}
        </span>
      </form>
      <div className="add-sheet-body"><Results add={add} /></div>
      <div className="add-foot">
        <button type="button" className="btn small primary add-done" {...hold} onClick={onClose}><Check />Færdig{add.count > 0 && <span key={add.count} className="add-count"> · {add.count}</span>}</button>
      </div>
      <UndoBar add={add} />
    </div>
  )
}

export type AddFieldHandle = { start: (text: string) => void }

export function AddField({ state, listId, listName, kind, ref }: {
  state: ListsState
  listId: string
  listName: string
  kind: ListKind
  ref?: Ref<AddFieldHandle>
}) {
  const add = useAdd(state, listId, '', kind)
  const input = useRef<HTMLInputElement>(null)
  const field = useRef<HTMLDivElement>(null)
  useKeyboardFit(field)
  const [open, setOpen] = useState(false)
  const dropId = useId()
  useImperativeHandle(ref, () => ({
    start(text: string) {
      add.setText(text)
      setOpen(true)
      input.current?.focus()
    },
  }))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.addTyped()
  }
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    add.setText('')
    input.current?.blur()
  }
  return (
    <div ref={field} className={`add-field list-add${open ? ' open' : ''}`} onKeyDown={keys}>
      <form className="add-field-bar" onSubmit={submit}>
        <span className="add-lead" aria-hidden><Plus /></span>
        <input
          ref={input}
          type="search"
          role="combobox"
          className="add-input"
          value={add.text}
          onChange={(e) => add.setText(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          placeholder="Tilføj"
          aria-label={`Tilføj til ${listName}`}
          aria-keyshortcuts="/"
          aria-expanded={open}
          aria-controls={dropId}
          autoComplete="off"
          autoCapitalize="none"
        />
        {add.text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" {...hold} onClick={() => add.setText('')}><Close /></button>}
      </form>
      {open && (
        <div className="add-drop" id={dropId} {...hold}>
          <Results add={add} />
          <p className="add-hint">Enter tilføjer, Esc lukker</p>
        </div>
      )}
      <UndoBar add={add} />
    </div>
  )
}
