import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'
import './addSheet.css'
import * as api from './api'
import { amountLabel, fold, keyOf, matches, related, summarise, type Hit, type Known } from './addSearch'
import { Close, Left, Plus } from './icons'
import { onList, parseInput, type ListItem } from './lists'
import { BackCloses } from './Sheet'
import type { ListsState } from './useLists'

type Undo = { text: string; run: () => void }

function useAdd(state: ListsState, listId: string) {
  const [text, setText] = useState('')
  const [catalog, setCatalog] = useState<string[]>([])
  const [undo, setUndo] = useState<Undo | null>(null)
  const undoTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(undoTimer.current), [])

  const parsed = parseInput(text)
  const q = fold(parsed.name)
  useEffect(() => {
    if (q.length < 2) return setCatalog([])
    let live = true
    const t = setTimeout(() => api.ingredientNames(q, 8).then((n) => live && setCatalog(n)).catch(() => {}), 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])

  const { past, items } = state
  const known = useMemo(() => {
    const ids = new Set(past.map((p) => p.id))
    return summarise([...past, ...items.filter((i) => !ids.has(i.id))])
  }, [past, items])
  const open = useMemo(() => {
    const m = new Map<string, ListItem[]>()
    for (const i of items) if (i.list_id === listId && onList(i) && i.checked_at === null) m.set(keyOf(i), [...(m.get(keyOf(i)) ?? []), i])
    return m
  }, [items, listId])

  const results = useMemo(() => {
    if (!q) {
      const often = [...known].filter((k) => k.count > 1).sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, 8)
      return { hits: often.map(asHit), related: [] as Hit[], often: true }
    }
    const { hits, best } = matches(q, known, catalog, parsed.qty !== null)
    const rel = best ? related(best, known, catalog, past, new Set(hits.map((h) => h.key))) : []
    return { hits, related: rel, often: false }
  }, [q, known, catalog, past, parsed.qty])

  const partsOf = (h: Hit) => (open.get(h.key) ?? []).filter((i) => h.qty === null || (Number(i.qty) === h.qty && i.unit === h.unit))
  const isOn = (h: Hit) => partsOf(h).length > 0

  const flash = (u: Undo) => {
    clearTimeout(undoTimer.current)
    setUndo(u)
    undoTimer.current = window.setTimeout(() => setUndo(null), 4000)
  }
  const addTyped = () => {
    if (!parsed.name) return
    state.actions.add(listId, text)
    setText('')
  }
  const tapHit = (h: Hit) => {
    const parts = partsOf(h)
    if (parts.length > 0) {
      state.actions.clear(parts)
      flash({ text: `${h.name} fjernet.`, run: () => state.actions.restore(parts) })
      return
    }
    const qty = h.qty !== null ? { qty: h.qty, unit: h.unit } : parsed.qty !== null ? { qty: parsed.qty, unit: parsed.unit } : null
    const amount = qty ? `${amountLabel(qty)} ` : ''
    state.actions.add(listId, `${amount}${h.name}`, { name: h.name, key: h.key, category: h.category })
  }

  return { text, setText, parsed, results, isOn, addTyped, tapHit, undo, setUndo }
}

const asHit = (k: Known): Hit => ({ id: k.key, key: k.key, name: k.name, category: k.category, qty: null, unit: null })

type AddState = ReturnType<typeof useAdd>

function Results({ add, keepFocus }: { add: AddState; keepFocus?: boolean }) {
  const { text, parsed, results, isOn, addTyped, tapHit } = add
  const hold = keepFocus ? { onMouseDown: (e: MouseEvent) => e.preventDefault() } : {}
  const row = (h: Hit) => {
    const on = isOn(h)
    const amount = amountLabel(h)
    return (
      <li key={h.id} className={`add-row${on ? ' on' : ''}`}>
        <button type="button" className="add-hit" {...hold} onClick={() => tapHit(h)} aria-pressed={on}
          aria-label={`${on ? 'Fjern' : 'Tilføj'} ${h.name}${amount ? `, ${amount}` : ''}`}>
          <span className="add-mark" aria-hidden>{on ? <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : <Plus />}</span>
          <span className="add-name">{h.name}{amount && <span className="add-amount">, {amount}</span>}</span>
        </button>
        {on && <button type="button" className="icon-btn quiet small add-x" {...hold} aria-label={`Fjern ${h.name}`} onClick={() => tapHit(h)}><Close /></button>}
      </li>
    )
  }
  return (
    <div className="add-results">
      <ul className="add-list">
        {parsed.name && (
          <li className="add-row typed">
            <button type="button" className="add-hit" {...hold} onClick={addTyped}>
              <span className="add-mark" aria-hidden><Plus /></span>
              <span className="add-name">{text.trim()}</span>
            </button>
          </li>
        )}
      </ul>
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
  return (
    <div className="toast add-undo" role="status">
      <span>{u.text}</span>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => {
        u.run()
        add.setUndo(null)
      }}>Fortryd</button>
    </div>
  )
}

function useViewportHeight(el: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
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
  }, [el])
}

export function AddSheet({ state, listId, listName, onClose }: { state: ListsState; listId: string; listName: string; onClose: () => void }) {
  const add = useAdd(state, listId)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useViewportHeight(panel)
  useEffect(() => {
    input.current?.focus()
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
  return (
    <div ref={panel} className="add-sheet" role="dialog" aria-modal="true" aria-label={`Tilføj til ${listName}`}>
      <BackCloses onClose={onClose} />
      <form className="add-sheet-head" onSubmit={submit}>
        <button type="button" className="icon-btn quiet" aria-label="Tilbage" onClick={onClose}><Left /></button>
        <input
          ref={input}
          className="add-input"
          value={add.text}
          onChange={(e) => add.setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onClose()}
          placeholder={`Tilføj til ${listName}, fx 2 l mælk`}
          aria-label="Tilføj vare"
          enterKeyHint="done"
          autoComplete="off"
        />
        {add.text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" onClick={() => {
          add.setText('')
          input.current?.focus()
        }}><Close /></button>}
      </form>
      <div className="add-sheet-body"><Results add={add} /></div>
      <UndoBar add={add} />
    </div>
  )
}

export function AddInline({ state, listId }: { state: ListsState; listId: string }) {
  const add = useAdd(state, listId)
  const [focus, setFocus] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    add.addTyped()
  }
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') (e.target as HTMLInputElement).blur()
  }
  const showing = focus && (add.parsed.name !== '' || add.results.hits.length > 0)
  return (
    <form className="add-bar" onSubmit={submit}>
      <div className="add-field">
        <Plus />
        <input
          className="add-input"
          value={add.text}
          onChange={(e) => add.setText(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onKeyDown={key}
          placeholder="Tilføj, fx 2 l mælk"
          aria-label="Tilføj vare"
          enterKeyHint="done"
          autoComplete="off"
        />
        {add.text && <button type="button" className="icon-btn quiet small" aria-label="Ryd" onMouseDown={(e) => e.preventDefault()} onClick={() => add.setText('')}><Close /></button>}
      </div>
      {showing && (
        <div className="add-drop">
          <Results add={add} keepFocus />
        </div>
      )}
      <UndoBar add={add} />
    </form>
  )
}

export function useWide() {
  const query = '(min-width: 760px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}
