import { useRef, useState, type ComponentType } from 'react'
import { Bag, Garden, Gift, House, ListLines, Party, Pill, Shirt, Suitcase, Trash, Wrench } from './icons'
import {
  canChangePrivacy, defaultGroupBy, GROUP_BY_LABELS, groupChoices, groupOptions, listGrouping, listKind, LIST_KINDS, movedCategory, partsText, rowTotal, zoneOf,
  type Block, type GroupBy, type ListItem, type ListKind, type Row, type ShoppingList, type StoreOrder,
} from './shoppingLists'
import { Sheet } from './Sheet'
import { Chip, LockedValue, Segmented } from './Controls'
import { ITEM_NAME_MAX, NAME_MAX } from './limits'
import { itemName } from './text'

export function MergeSheet({ block, onClose, onPick }: { block: Block & { kind: 'family' }; onClose: () => void; onPick: (target: Row) => void }) {
  return (
    <Sheet onClose={onClose} label={`Køb én slags ${block.label}`} title="Køb én slags">
      <p className="hint">Resten lægges sammen med den valgte.</p>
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

const KIND_ICONS: Record<ListKind, ComponentType> = {
  dagligvarer: Bag, gaver: Gift, apotek: Pill, byggemarked: Wrench, toj: Shirt, fest: Party, rejse: Suitcase, husprojekter: House, haveprojekter: Garden, andet: ListLines,
}

export function KindIcon({ kind }: { kind: ListKind }) {
  const Icon = KIND_ICONS[kind] ?? ListLines
  return <Icon />
}

export type ListFields = { name: string; kind: ListKind; groupBy: GroupBy; isPrivate: boolean }

export function ListSheet({ list, me, onClose, onSave, onDelete }: {
  list?: ShoppingList
  me: string | null
  onClose: () => void
  onSave: (fields: ListFields) => void
  onDelete?: () => void
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [name, setName] = useState(list?.name ?? '')
  const [kind, setKind] = useState<ListKind>(list ? listKind(list) : 'andet')
  const [groupBy, setGroupBy] = useState<GroupBy | null>(list ? listGrouping(list) : null)
  const [groupTouched, setGroupTouched] = useState(false)
  const [isPrivate, setPrivate] = useState(list ? list.private : true)
  const shownGroupBy = groupBy ?? defaultGroupBy(kind)
  const canShare = !list || canChangePrivacy(list, me)
  const shareHint = list?.is_default ? 'altid for madplanens liste' : canShare ? null : 'kun ejeren kan ændre det'
  const pickKind = (k: ListKind) => {
    setKind(k)
    if (!groupTouched) setGroupBy(defaultGroupBy(k))
  }
  return (
    <Sheet onClose={onClose} title={list ? 'Ret listen' : 'Ny liste'}>
      <form onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave({ name: name.trim(), kind, groupBy: shownGroupBy, isPrivate })
      }}>
        <label className="field">
          <span className="field-label">Navn</span>
          <input className="text-input" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="Fx Byggemarked" autoFocus={!list} />
        </label>
        <div className="field privacy-field">
          {shareHint ? <LockedValue value={isPrivate ? 'Privat' : 'Delt'} why={shareHint} /> : (
            <>
              <Segmented label="Hvem kan se listen" value={isPrivate} onChange={setPrivate} options={[{ value: true, label: 'Privat' }, { value: false, label: 'Delt' }]} />
              <small className="hint">{isPrivate ? 'Kun for dig.' : 'For hele familien.'}</small>
            </>
          )}
        </div>
        {!list?.is_default && (
          <div className="field" role="group" aria-labelledby="list-kind-label">
            <span className="field-label" id="list-kind-label">Type</span>
            <div className="kind-pick">
              {LIST_KINDS.map((k) => (
                <Chip key={k.key} type="button" className="kind-chip" on={kind === k.key} onClick={() => pickKind(k.key)}>
                  <KindIcon kind={k.key} />{k.label}
                </Chip>
              ))}
            </div>
          </div>
        )}
        {list && (
          <div className="field">
            <span className="field-label" id="list-group-label">Gruppér efter</span>
            <Segmented labelledBy="list-group-label" value={shownGroupBy} onChange={(g) => {
              setGroupBy(g)
              setGroupTouched(true)
            }} options={groupOptions(list).map((g) => ({ value: g, label: GROUP_BY_LABELS[g] }))} />
          </div>
        )}
        <div className="actions sheet-actions">
          <button type="button" className="btn" onClick={onClose}>Annuller</button>
          <button className="btn primary" disabled={!name.trim()}>{list ? 'Gem' : 'Opret'}</button>
        </div>
        {list && !list.is_default && onDelete && (
          <div className="list-delete">
            {confirmDelete
              ? <button type="button" className="btn danger-fill" onClick={onDelete}><Trash />Slet {list.name}</button>
              : <button type="button" className="link-btn with-icon danger" onClick={() => setConfirmDelete(true)}><Trash />Slet listen</button>}
          </div>
        )}
      </form>
    </Sheet>
  )
}

export function RowSheet({ row, aisles, grocery, order, amounts, label, onClose, onCategory, onRemove, onSplit, onRename }: {
  row: Row
  aisles: boolean
  grocery: boolean
  order: StoreOrder
  amounts: boolean
  label: (p: ListItem) => string
  onClose: () => void
  onCategory: (c: string) => void
  onRemove: () => void
  onSplit?: () => void
  onRename?: (name: string) => void
}) {
  const [name, setName] = useState(row.name)
  const saved = useRef(row.name)
  const commit = () => {
    if (!onRename) return
    const text = itemName(name.trim().replace(/\s+/g, ' '))
    if (!text) return setName(saved.current)
    if (text === saved.current) return
    saved.current = text
    setName(text)
    onRename(text)
  }
  const close = () => {
    commit()
    onClose()
  }
  const current = zoneOf(row.category, grocery)
  const title = onRename ? (
    <input className="row-name-input" aria-label="Navn" value={name} maxLength={ITEM_NAME_MAX} autoCapitalize="none" autoComplete="off" enterKeyHint="done"
      onChange={(e) => setName(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        close()
      }} />
  ) : row.name
  return (
    <Sheet onClose={close} title={title} label={row.name}>
      <p className="hint">{[amounts ? rowTotal(row) : '', partsText(row.parts, label)].filter(Boolean).join(' · ')}</p>
      {aisles && (
        <div className="field">
          <span className="field-label" id="row-group-label">Varegruppe</span>
          <div className="group-pick" role="group" aria-labelledby="row-group-label">
            {groupChoices(grocery, order).map((g) => (
              <button key={g.id} type="button" className={g.tone ? `tone-${g.tone}` : undefined} aria-pressed={g.id === current.id}
                onClick={() => (g.id === current.id ? close() : onCategory(movedCategory(row.category, g, grocery)))}>
                <span className="group-dot" aria-hidden />{g.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="actions sheet-actions">
        {onSplit && <button className="btn" onClick={onSplit}>Del op</button>}
        <button className="btn danger" onClick={onRemove}>Fjern fra listen</button>
      </div>
    </Sheet>
  )
}
