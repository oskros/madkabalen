import { createContext, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import './toList.css'
import * as api from './api'
import { buildList } from './grocery'
import { frozenKeys } from './frozen'
import { useLeadWords } from './leadWords'
import { displayName } from './recipeText'
import { Cart, Warning } from './icons'
import { Sheet } from './Sheet'
import { RadioList } from './DietFields'
import { Toast, useTimedValue } from './Toast'
import { count } from './text'
import { foodLists, recipeLines, recipeOnList, recipeRows, type ListItem, type OnList, type ShoppingList } from './shoppingLists'
import type { ListsState } from './useLists'
import type { Recipe } from './types'
import type { StaplePart } from '../supabase/functions/_shared/staples'

/** The household's lists, for a recipe sheet to put the recipe on one. */
export type ListsAccess = { state: ListsState; frozenFish: boolean }
export const ListsContext = createContext<ListsAccess | null>(null)

const FROM_TEXT: Record<Exclude<OnList['from'], null>, string | null> = { plan: 'Fra madplanen.', menu: 'Fra festmenuen.', recipe: null }

type Note = { text: string; action: string; run: () => void }

/** Puts the recipe's groceries for `servings` on a list, through the same steps as a plan's dinner. */
export function ToList({ recipe, servings, people, parts = [] }: { recipe: Recipe; servings: number | null; people?: number; parts?: StaplePart[] }) {
  const access = useContext(ListsContext)
  const leads = useLeadWords()
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, showNote, hideNote] = useTimedValue<Note>(6000)
  if (!access) return null
  const { state, frozenFish } = access
  const lists = foodLists(state.lists)
  const onList = (l: ShoppingList) => recipeOnList(state.items, l.id, recipe.id)

  const add = async (list: ShoppingList) => {
    if (servings === null) return
    setBusy(true)
    try {
      const lines = (await api.recipeGroceryLines(recipe.id)).map((l) => ({ ...l, piece: parts.find((p) => p.ingredient === l.name)?.piece ?? l.piece }))
      const items = buildList(lines, servings, new Map([[recipe.id, 1]]), people, leads)
      const frozen = frozenFish ? frozenKeys(lines.map((l) => ({ ...l, sold_frozen: l.shop?.sold_frozen }))) : new Set<string>()
      const staples = new Set(items.filter((i) => i.facts?.staple).map((i) => i.key))
      const rows = recipeRows(recipeLines(recipe.id, displayName(recipe.name), items, frozen), list.id, state.me, staples, new Date().toISOString(), () => crypto.randomUUID())
      state.actions.insert(rows)
      const shown = rows.filter((r) => r.have_at === null).length
      setPicking(false)
      showNote({ text: shown ? `${count(shown, 'vare', 'varer')} på ${list.name}.` : 'Intet at købe.', action: 'Fortryd', run: () => state.actions.drop(rows.map((r) => r.id)) })
    } catch {
      showNote({ text: 'Kunne ikke hente varerne.', action: 'Prøv igen', run: () => void add(list) })
    } finally {
      setBusy(false)
    }
  }

  const remove = (list: ShoppingList, added: ListItem[]) => {
    state.actions.drop(added.map((i) => i.id))
    setPicking(false)
    showNote({ text: `Fjernet fra ${list.name}.`, action: 'Fortryd', run: () => state.actions.insert(added) })
  }

  const open = () => {
    hideNote()
    if (lists.length === 1 && onList(lists[0]).from === null) void add(lists[0])
    else setPicking(true)
  }

  return (
    <>
      <div className="to-list-row">
        <button type="button" className="btn small" disabled={servings === null || busy || lists.length === 0} onClick={open}><Cart />Tilføj varer</button>
      </div>
      {picking && createPortal(<Picker lists={lists} onList={onList} servings={servings} busy={busy} onAdd={add} onRemove={remove} onClose={() => setPicking(false)} />, document.body)}
      {note && createPortal(<Toast className="over-sheet" text={note.text} action={note.action} onAction={() => {
        note.run()
        hideNote()
      }} />, document.body)}
    </>
  )
}

function Picker({ lists, onList, servings, busy, onAdd, onRemove, onClose }: {
  lists: ShoppingList[]
  onList: (l: ShoppingList) => OnList
  servings: number | null
  busy: boolean
  onAdd: (l: ShoppingList) => void
  onRemove: (l: ShoppingList, added: ListItem[]) => void
  onClose: () => void
}) {
  const [picked, setPicked] = useState(lists[0].id)
  const list = lists.find((l) => l.id === picked) ?? lists[0]
  const here = onList(list)
  const from = here.from && FROM_TEXT[here.from]
  return (
    <Sheet onClose={onClose} title="Tilføj varer" label="Tilføj varer" size="s" closeX={false} className="confirm-sheet to-list" footer={<>
      <button type="button" className="btn" onClick={onClose}>Annuller</button>
      <button type="button" className="btn primary" disabled={busy} onClick={() => onAdd(list)}>{here.from ? 'Tilføj igen' : 'Tilføj'}</button>
    </>}>
      {servings !== null && <p className="hint">Til {count(servings, 'person', 'personer')}</p>}
      {lists.length > 1 && (
        <RadioList name="to-list" value={list.id} onChange={setPicked} options={lists.map((l) => ({
          value: l.id,
          label: l.name,
          note: [l.private ? 'Privat' : null, onList(l).from ? 'Ligger allerede på listen' : null].filter(Boolean).join(' · ') || null,
        }))} />
      )}
      {here.from && (
        <div className="to-list-dup" role="status">
          <Warning />
          <p><strong>Ligger allerede på listen.</strong>{from && ` ${from}`}</p>
          {here.added.length > 0 && <button type="button" className="link-btn danger" onClick={() => onRemove(list, here.added)}>Fjern fra listen</button>}
        </div>
      )}
    </Sheet>
  )
}
