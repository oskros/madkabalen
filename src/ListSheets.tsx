import { useId, useState, type ComponentType } from 'react'
import { Bag, Check, Down, Garden, Gift, House, ListLines, Minus, Party, Pill, Plus, Right, Shirt, Suitcase, Trash, Wrench } from './icons'
import {
  canChangePrivacy, defaultGroupBy, GROUP_BY_LABELS, groupChoices, groupOptions, listGrouping, listKind, LIST_KINDS, movedCategory, partsText, rowTotal, zoneOf,
  type Block, type GroupBy, type ListItem, type ListKind, type Row, type ShoppingList, type StoreOrder,
} from './shoppingLists'
import { ConfirmSheet, Sheet } from './Sheet'
import { Chip, LockedValue, Segmented } from './Controls'
import { ITEM_NAME_MAX, NAME_MAX, NOTE_MAX } from './limits'
import { draftOf, readQty, stepQty, unitChoices, type ItemDraft } from './rename'
import { itemName } from './text'
import type { SwapOption, Swaps } from './substitutes'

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
  const locked = Boolean(list?.is_default) || !canShare
  const pickKind = (k: ListKind) => {
    setKind(k)
    if (!groupTouched) setGroupBy(defaultGroupBy(k))
  }
  const formId = useId()
  if (confirmDelete && list && onDelete) {
    return (
      <ConfirmSheet title={`Slet ${list.name}?`} action={`Slet ${list.name}`} onConfirm={onDelete} onClose={() => setConfirmDelete(false)}>
        <p className="confirm-text">Listen og alle dens varer slettes.</p>
      </ConfirmSheet>
    )
  }
  return (
    <Sheet onClose={onClose} title={list ? 'Ret listen' : 'Ny liste'} closeX={false} footer={<>
      <button type="button" className="btn" onClick={onClose}>Annuller</button>
      <button className="btn primary" form={formId} disabled={!name.trim()}>{list ? 'Gem' : 'Opret'}</button>
    </>}>
      <form id={formId} onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave({ name: name.trim(), kind, groupBy: shownGroupBy, isPrivate })
      }}>
        <label className="field">
          <span className="field-label">Navn</span>
          <input className="text-input" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="Fx Byggemarked" autoFocus={!list} />
        </label>
        <div className="field privacy-field">
          {locked ? <LockedValue value={isPrivate ? 'Kun mig' : 'Familien'} /> : (
            <Segmented label="Hvem kan se listen" value={isPrivate} onChange={setPrivate} options={[{ value: true, label: 'Kun mig' }, { value: false, label: 'Familien' }]} />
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
        {list && !list.is_default && onDelete && (
          <div className="list-delete">
            <button type="button" className="link-btn with-icon danger" onClick={() => setConfirmDelete(true)}><Trash />Slet listen</button>
          </div>
        )}
      </form>
    </Sheet>
  )
}

export function RowSheet({ row, aisles, grocery, order, amounts, label, onClose, onCategory, onRemove, onSplit, onEdit, swaps, onSwap, total }: {
  row: Row
  swaps?: Swaps | null
  total?: string
  onSwap?: (choice: SwapOption) => void
  aisles: boolean
  grocery: boolean
  order: StoreOrder
  amounts: boolean
  label: (p: ListItem) => string
  onClose: () => void
  onCategory: (c: string) => void
  onRemove: () => void
  onSplit?: () => void
  onEdit?: (draft: ItemDraft, before: ItemDraft) => void
}) {
  const [before] = useState(() => draftOf(row))
  const [draft, setDraft] = useState<ItemDraft>(before)
  const set = (patch: Partial<ItemDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const qty = readQty(draft.qty)
  const named = itemName(draft.name.trim()) !== ''
  const dirty = draft.name !== before.name || draft.qty !== before.qty || draft.unit !== before.unit || draft.note !== before.note
  const save = () => {
    if (onEdit && dirty && named && qty !== undefined) onEdit(draft, before)
    else onClose()
  }
  const current = zoneOf(row.category, grocery)
  const pickGroup = (c: string) => {
    if (onEdit && dirty && named && qty !== undefined) onEdit(draft, before)
    onCategory(c)
  }
  const hint = [amounts ? total ?? rowTotal(row) : '', partsText(row.parts, label)].filter(Boolean).join(' · ')
  const formId = useId()
  const [picking, setPicking] = useState(false)
  const groups = (
    <ul className="group-list" aria-label="Varegruppe">
      {groupChoices(grocery, order).map((g) => (
        <li key={g.id}>
          <button type="button" className={g.tone ? `tone-${g.tone}` : undefined} aria-pressed={g.id === current.id}
            onClick={() => (g.id === current.id ? (onEdit ? setPicking(false) : save()) : pickGroup(movedCategory(row.category, g, grocery)))}>
            <span className="group-dot" aria-hidden />{g.label}{g.id === current.id && <Check />}
          </button>
        </li>
      ))}
    </ul>
  )
  return (
    <Sheet onClose={onClose} title={onEdit ? 'Ret vare' : row.name} label={row.name} closeX={!onEdit}
      action={onEdit && <button className="btn primary small" form={formId} disabled={!named || qty === undefined}>Gem</button>}>
      {onEdit ? (
        <form id={formId} className="row-form" onSubmit={(e) => {
          e.preventDefault()
          save()
        }}>
          <input className="text-input row-name-input" aria-label="Navn" placeholder="Navn" value={draft.name} maxLength={ITEM_NAME_MAX} autoCapitalize="none" autoComplete="off" enterKeyHint="done"
            onChange={(e) => set({ name: e.target.value })} />
          {amounts && (
            <div className="row-amount">
              <input className="text-input row-qty-input" aria-label="Mængde" placeholder={before.fixedAmount ?? 'Mængde'} inputMode="decimal" autoComplete="off" enterKeyHint="done" maxLength={8}
                aria-invalid={qty === undefined} value={draft.qty} onChange={(e) => set({ qty: e.target.value })} />
              <select className={draft.unit ? 'text-input' : 'text-input unset'} aria-label="Enhed" value={draft.unit} onChange={(e) => set({ unit: e.target.value })}>
                <option value="">Enhed</option>
                {unitChoices(before.unit).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <button type="button" className="field-btn" aria-label="Mindre" disabled={qty === null} onClick={() => set({ qty: stepQty(draft.qty, -1) })}><Minus /></button>
              <button type="button" className="field-btn" aria-label="Mere" onClick={() => set({ qty: stepQty(draft.qty, 1) })}><Plus /></button>
            </div>
          )}
          <input className="text-input" aria-label="Note" placeholder="Note" value={draft.note} maxLength={NOTE_MAX} autoComplete="off" enterKeyHint="done"
            onChange={(e) => set({ note: e.target.value })} />
        </form>
      ) : (
        hint && <p className="hint">{hint}</p>
      )}
      {swaps && onSwap && (
        <section className="row-swaps" aria-labelledby={`${formId}-swaps`}>
          <span className="field-label" id={`${formId}-swaps`}>Kan erstattes med</span>
          <ul>
            {swaps.options.map((o) => (
              <li key={o.key}>
                <span className="row-swap-text"><span>{o.name}</span>{o.note && <small>{o.note}</small>}</span>
                <button type="button" className="btn small edge" aria-label={`Byt til ${o.name}`} onClick={() => onSwap(o)}>Byt</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {aisles && (onEdit ? (
        <div className="row-group">
          <button type="button" className={`text-input group-current${current.tone ? ` tone-${current.tone}` : ''}`} aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
            <span className="group-current-label">Varegruppe</span>
            <span className="group-dot" aria-hidden />{current.label}
            {picking ? <Down /> : <Right />}
          </button>
          {picking && groups}
        </div>
      ) : (
        <div className="field">
          <span className="field-label">Varegruppe</span>
          {groups}
        </div>
      ))}
      <div className="row-more">
        {onSplit && <button type="button" className="link-btn with-icon" onClick={onSplit}>Del op</button>}
        <button type="button" className="link-btn with-icon danger" onClick={onRemove}><Trash />Fjern fra listen</button>
      </div>
    </Sheet>
  )
}
