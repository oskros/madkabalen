import { useEffect, useState, type ComponentType } from 'react'
import { Bag, Garden, Gift, Hammer, House, ListLines, Party, Pill, Shirt, Suitcase, Trash } from './icons'
import { Family } from './ListRows'
import {
  blocks, buildRows, canChangePrivacy, defaultGroupBy, groupByLabels, groupOf, groupOptions, isOptionalRow, listGrouping, listKind, listKinds, partLabel, partsText, rowTotal, sections, storeGroups,
  type Block, type GroupBy, type ListItem, type ListKind, type Row, type ShoppingList,
} from './lists'
import { Sheet } from './Sheet'
import type { ListsState } from './useLists'

export function ListMenu({ list, onClose, onEdit, onDelete }: {
  list: ShoppingList
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <Sheet onClose={onClose} title={list.name}>
      <ul className="merge-pick list-menu">
        <li><button type="button" onClick={onEdit}><span>Ret listen</span><small>Navn, type, deling og gruppering</small></button></li>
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

export function MergeSheet({ block, onClose, onPick }: { block: Block & { kind: 'family' }; onClose: () => void; onPick: (target: Row) => void }) {
  return (
    <Sheet onClose={onClose} label={`Køb én slags ${block.label.toLocaleLowerCase('da-DK')}`} title="Køb én slags">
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

export function PantryStep({ items, state, onDone }: { items: ListItem[]; state: ListsState; onDone: () => void }) {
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
          <span className="row-name">{r.name}{isOptionalRow(r) && <span className="row-evt">evt.</span>}</span>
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
          <section key={s.id} className={`gcard tone-${s.tone ?? 'staple'}`}>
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

const kindIcons: Record<ListKind, ComponentType> = {
  dagligvarer: Bag, gaver: Gift, apotek: Pill, byggemarked: Hammer, toj: Shirt, fest: Party, rejse: Suitcase, husprojekter: House, haveprojekter: Garden, andet: ListLines,
}

export function KindIcon({ kind }: { kind: ListKind }) {
  const Icon = kindIcons[kind] ?? ListLines
  return <Icon />
}

export type ListFields = { name: string; kind: ListKind; groupBy: GroupBy; isPrivate: boolean }

export function ListSheet({ list, me, onClose, onSave }: {
  list?: ShoppingList
  me: string | null
  onClose: () => void
  onSave: (fields: ListFields) => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [kind, setKind] = useState<ListKind>(list ? listKind(list) : 'andet')
  const [groupBy, setGroupBy] = useState<GroupBy | null>(list ? listGrouping(list) : null)
  const [groupTouched, setGroupTouched] = useState(false)
  const [isPrivate, setPrivate] = useState(list ? list.private : true)
  const shownGroupBy = groupBy ?? defaultGroupBy(kind)
  const canShare = !list || canChangePrivacy(list, me)
  const shareHint = list?.is_default ? 'Madplanens liste er altid delt.' : canShare ? null : 'Kun den, der lavede listen, kan ændre det.'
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
          <input className="text-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Fx Byggemarked" autoFocus={!list} />
        </label>
        <div className="field privacy-field" role="group" aria-label="Hvem kan se listen">
          <div className="segmented">
            {([true, false] as const).map((p) => (
              <button key={String(p)} type="button" className={`chip${isPrivate === p ? ' on' : ''}`} aria-pressed={isPrivate === p} disabled={!canShare} onClick={() => setPrivate(p)}>
                {p ? 'Privat' : 'Delt'}
              </button>
            ))}
          </div>
          <small className="hint">{shareHint ?? (isPrivate ? 'Andre i familien kan ikke se den.' : 'Hele familien kan se den.')}</small>
        </div>
        {!list?.is_default && (
          <div className="field" role="group" aria-labelledby="list-kind-label">
            <span className="field-label" id="list-kind-label">Type</span>
            <div className="kind-pick">
              {listKinds.map((k) => (
                <button key={k.key} type="button" className={`chip kind-chip${kind === k.key ? ' on' : ''}`} aria-pressed={kind === k.key} onClick={() => pickKind(k.key)}>
                  <KindIcon kind={k.key} />{k.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {list && (
          <div className="field" role="group" aria-labelledby="list-group-label">
            <span className="field-label" id="list-group-label">Gruppér efter</span>
            <div className="segmented">
              {groupOptions(list).map((g) => (
                <button key={g} type="button" className={`chip${shownGroupBy === g ? ' on' : ''}`} aria-pressed={shownGroupBy === g} onClick={() => {
                  setGroupBy(g)
                  setGroupTouched(true)
                }}>{groupByLabels[g]}</button>
              ))}
            </div>
          </div>
        )}
        <div className="actions sheet-actions">
          <button type="button" className="btn" onClick={onClose}>Annuller</button>
          <button className="btn primary" disabled={!name.trim()}>{list ? 'Gem' : 'Opret'}</button>
        </div>
      </form>
    </Sheet>
  )
}

export function RowSheet({ row, aisles, amounts, label, onClose, onCategory, onRemove, onSplit }: {
  row: Row
  aisles: boolean
  amounts: boolean
  label: (p: ListItem) => string
  onClose: () => void
  onCategory: (c: string) => void
  onRemove: () => void
  onSplit?: () => void
}) {
  const current = groupOf(row.category).id
  return (
    <Sheet onClose={onClose} title={row.name}>
      <p className="hint">{[amounts ? rowTotal(row) : '', partsText(row.parts, label)].filter(Boolean).join(' · ')}</p>
      {aisles && (
        <div className="field">
          <span className="field-label">Afdeling</span>
          <div className="segmented">
            {storeGroups.map((g) => (
              <button key={g.id} className={`chip${g.id === current ? ' on' : ''}`} onClick={() => onCategory(g.categories[0])}>{g.label}</button>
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
