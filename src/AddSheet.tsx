import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type Ref, type RefObject } from 'react'
import './addSheet.css'
import * as api from './api'
import { fold, historyFor, keyOf, matches, related, summarise, tier, type Entry, type Hit, type Known } from './addSearch'
import { useCatalog } from './catalog'
import { Check, Close, Left, Plus } from './icons'
import { kindRules, onList, sameKindLists, parseInput, type ListItem, type ListKind } from './lists'
import { capitalise, formatAmount } from './text'
import { Toast, useTimedValue } from './Toast'
import { BackCloses } from './Sheet'
import type { ListsState } from './useLists'
import { useKeyboardFit } from './useKeyboardFit'

type Undo = { text: string; run: () => void }
type Shown = { hits: Hit[]; related: Hit[]; often: boolean }

const noCatalog: Entry[] = []

function useAdd(state: ListsState, listId: string, initial: string, kind: ListKind) {
  const rules = kindRules(kind)
  const [text, setTyped] = useState(initial)
  const [held, setHeld] = useState<{ results: Shown; qty: number | null; unit: string | null } | null>(null)
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const fullCatalog = useCatalog()
  const catalog = rules.grocery ? fullCatalog : noCatalog
  const [extra, setExtra] = useState<{ q: string; names: string[] }>({ q: '', names: [] })
  const [undo, flash, clearUndo] = useTimedValue<Undo>()

  const setText = (t: string) => {
    setHeld(null)
    setTyped(t)
  }
  const mark = (keys: string[], on: boolean) => setFresh((prev) => {
    const next = new Set(prev)
    for (const k of keys) {
      if (on) next.add(k)
      else next.delete(k)
    }
    return next
  })

  const parsed = rules.amounts ? parseInput(text) : { name: text.trim(), qty: null, unit: null }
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

  const local = useMemo((): Shown => {
    if (!q) {
      const often = [...known].filter((k) => k.count > 1).sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, 8)
      return { hits: often.map(asHit), related: [], often: true }
    }
    const { hits, best } = matches(q, known, catalog, parsed.qty !== null || !rules.amounts)
    const rel = best ? related(best, known, catalog, pool, new Set(hits.map((h) => h.key))) : []
    return { hits, related: rel, often: false }
  }, [q, known, catalog, pool, parsed.qty, rules.amounts])
  const live = useMemo((): Shown => {
    if (!rules.grocery || extra.q !== q || local.often) return local
    const taken = new Set([...local.hits, ...local.related].map((h) => h.key))
    const more = extra.names.map((n) => asHit({ key: fold(n), name: capitalise(n), category: 'other', family: null, count: 0, last: '', amounts: [] }))
      .filter((h) => tier(h.name, q) >= 0 && !taken.has(h.key) && taken.add(h.key))
      .slice(0, Math.max(0, 8 - local.hits.length))
    return more.length ? { ...local, hits: [...local.hits, ...more] } : local
  }, [local, extra, q, rules.grocery])
  const results = held?.results ?? live
  const typedQty = held ?? { qty: parsed.qty, unit: parsed.unit }

  const settle = () => {
    setHeld({ results, ...typedQty })
    setTyped('')
  }

  const partsOf = (h: Hit) => (open.get(h.key) ?? []).filter((i) => h.qty === null || (Number(i.qty) === h.qty && i.unit === h.unit))
  const isOn = (h: Hit) => partsOf(h).length > 0
  const isFresh = (h: Hit) => fresh.has(h.id) || fresh.has(h.key)

  const addTyped = () => {
    if (!parsed.name) return
    state.actions.add(listId, text, undefined, rules.amounts)
    mark([fold(parsed.name)], true)
    settle()
  }
  const tapHit = (h: Hit) => {
    const parts = partsOf(h)
    if (parts.length > 0) {
      state.actions.clear(parts)
      mark([h.id, h.key], false)
      flash({ text: `${h.name} fjernet.`, run: () => state.actions.restore(parts) })
      return
    }
    const qty = !rules.amounts ? null : h.qty !== null ? { qty: h.qty, unit: h.unit } : typedQty.qty !== null ? { qty: typedQty.qty, unit: typedQty.unit } : null
    const amount = qty ? `${formatAmount(qty.qty, qty.unit)} ` : ''
    state.actions.add(listId, `${amount}${h.name}`, { name: h.name, key: h.key, category: h.category }, rules.amounts)
    mark([h.id], true)
    settle()
  }

  return { text, setText, parsed, results, isOn, isFresh, addTyped, tapHit, undo, clearUndo }
}

const asHit = (k: Known): Hit => ({ id: k.key, key: k.key, name: k.name, category: k.category, qty: null, unit: null })

type AddState = ReturnType<typeof useAdd>

const hold = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() }

function Results({ add }: { add: AddState }) {
  const { text, parsed, results, isOn, isFresh, addTyped, tapHit } = add
  const row = (h: Hit) => {
    const on = isOn(h)
    const amount = formatAmount(h.qty, h.unit)
    return (
      <li key={h.id} className={`add-row${on ? ' on' : ''}${on && isFresh(h) ? ' fresh' : ''}`}>
        <button type="button" className="add-hit" {...hold} onClick={() => tapHit(h)} aria-pressed={on}
          aria-label={`${on ? 'Fjern' : 'Tilføj'} ${h.name}${amount ? `, ${amount}` : ''}`}>
          <span className="add-mark" aria-hidden>{on ? <Check /> : <Plus />}</span>
          <span className="add-name">{h.name}{amount && <span className="add-amount">, {amount}</span>}</span>
        </button>
        {on && <button type="button" className="icon-btn quiet small add-x" {...hold} aria-label={`Fjern ${h.name}`} onClick={() => tapHit(h)}><Close /></button>}
      </li>
    )
  }
  return (
    <div className="add-results">
      {parsed.name && (
        <ul className="add-list">
          <li className="add-row typed">
            <button type="button" className="add-hit" {...hold} onClick={addTyped}>
              <span className="add-mark" aria-hidden><Plus /></span>
              <span className="add-name">{text.trim()}</span>
            </button>
          </li>
        </ul>
      )}
      {results.often && results.hits.length > 0 && <h3 className="add-head">Ofte købt</h3>}
      <ul className="add-list">{results.hits.map(row)}</ul>
      {results.related.length > 0 && (
        <>
          <h3 className="add-head">Relaterede</h3>
          <ul className="add-list">{results.related.map(row)}</ul>
        </>
      )}
    </div>
  )
}

function UndoBar({ add }: { add: AddState }) {
  if (!add.undo) return null
  const u = add.undo
  return <Toast className="add-undo" keepFocus text={u.text} onUndo={() => {
    u.run()
    add.clearUndo()
  }} />
}

function useViewportHeight(el: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv || !enabled) return
    const update = () => {
      if (!el.current) return
      el.current.style.height = `${Math.round(vv.height)}px`
      el.current.style.top = `${Math.round(vv.offsetTop)}px`
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [el, enabled])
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
  useViewportHeight(panel, true)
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
        <input
          ref={input}
          className="add-input"
          value={add.text}
          onChange={(e) => add.setText(e.target.value)}
          placeholder={kindRules(kind).grocery ? `Tilføj til ${listName}, fx 2 l mælk` : `Tilføj til ${listName}`}
          aria-label="Tilføj"
          enterKeyHint="done"
          autoComplete="off"
        />
        {add.text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" {...hold} onClick={() => {
          add.setText('')
          input.current?.focus()
        }}><Close /></button>}
      </form>
      <div className="add-sheet-body"><Results add={add} /></div>
      <div className="add-foot">
        <button type="button" className="btn small primary add-done" {...hold} onClick={onClose}><Check />Færdig</button>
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
