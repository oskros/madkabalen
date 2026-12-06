import { useEffect, useState } from 'react'
import { Trash } from './icons'
import { Family } from './ListRows'
import { blocks, buildRows, canChangePrivacy, groupOf, guessByStore, isOptionalRow, partLabel, partsText, rowTotal, sections, storeGroups, type Block, type ListItem, type Row, type ShoppingList } from './lists'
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
        <li><button type="button" onClick={onEdit}><span>Ret listen</span><small>Navn, deling og sortering</small></button></li>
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

export function ListSheet({ list, me, onClose, onSave }: {
  list?: ShoppingList
  me: string | null
  onClose: () => void
  onSave: (name: string, byStore: boolean, isPrivate: boolean) => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [byStore, setByStore] = useState<boolean | null>(list ? list.by_store : null)
  const [isPrivate, setPrivate] = useState(list ? list.private : true)
  const shownByStore = byStore ?? guessByStore(name)
  const canShare = !list || canChangePrivacy(list, me)
  const shareHint = list?.is_default ? 'Madplanens liste er altid delt.' : canShare ? null : 'Kun den, der lavede listen, kan ændre det.'
  return (
    <Sheet onClose={onClose} title={list ? 'Ret listen' : 'Ny liste'}>
      <form onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave(name.trim(), shownByStore, isPrivate)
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
        <label className="switch-row">
          <span>
            <strong>Sortér efter butik</strong>
            <small className="hint">Varer står efter afdeling, ellers i jeres egen rækkefølge.</small>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={shownByStore} onChange={(e) => setByStore(e.target.checked)} />
        </label>
        <div className="actions sheet-actions">
          <button type="button" className="btn" onClick={onClose}>Annuller</button>
          <button className="btn primary" disabled={!name.trim()}>{list ? 'Gem' : 'Opret'}</button>
        </div>
      </form>
    </Sheet>
  )
}

export function RowSheet({ row, byStore, label, onClose, onCategory, onRemove, onSplit }: {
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
    <Sheet onClose={onClose} title={row.name}>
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
      <div className="actions sheet-actions">
        {onSplit && <button className="btn" onClick={onSplit}>Del op</button>}
        <button className="btn danger" onClick={onRemove}>Fjern fra listen</button>
      </div>
    </Sheet>
  )
}
