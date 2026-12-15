import { Fragment, useState, type ReactNode } from 'react'
import * as api from './api'
import type { ChangeRequest, IngredientRequest, ReviewQueueRow } from './api'
import { ConfirmSheet } from './Sheet'
import { Check, Close } from './icons'
import { IngredientSearch } from './IngredientSearch'
import { userMessage } from './errors'
import { compactDate } from './admin'
import { capitalise } from './text'

const KIND_TEXT = { edit: 'Redigér', delete: 'Slet' } as const

function Head({ id, title, count }: { id: string; title: string; count: number }) {
  return <div className="group-head"><h3 id={id}>{title}</h3><span className="row-sub">{count}</span></div>
}

function Actions({ name, onAccept, onDecline, accept }: { name: string; onAccept: () => void; onDecline: () => void; accept: string }) {
  return (
    <td className="admin-action">
      <span className="admin-buttons">
        <button type="button" className="icon-btn quiet" aria-label={`${accept} ${name}`} title={accept} onClick={onAccept}><Check /></button>
        <button type="button" className="icon-btn quiet" aria-label={`Afvis ${name}`} title="Afvis" onClick={onDecline}><Close /></button>
      </span>
    </td>
  )
}

function useAct(onChanged: () => void) {
  const [msg, setMsg] = useState<string | null>(null)
  const act = async (f: () => Promise<unknown>) => {
    try {
      await f()
      setMsg(null)
      onChanged()
    } catch (e) {
      setMsg(userMessage(e))
    }
  }
  return [msg, act] as const
}

function Note({ msg }: { msg: string | null }) {
  return msg ? <p className="group-note" role="alert">{msg}</p> : null
}

export function IngredientRequests({ rows, onChanged }: { rows: IngredientRequest[]; onChanged: () => void }) {
  const [using, setUsing] = useState<string | null>(null)
  const [declining, setDeclining] = useState<IngredientRequest | null>(null)
  const [msg, act] = useAct(onChanged)
  const open = rows.filter((r) => r.status === 'open')
  return (
    <section className="settings-section" aria-labelledby="admin-requests">
      <Head id="admin-requests" title="Ingrediensønsker" count={open.length} />
      {rows.length > 0 && (
        <div className="group admin-sheet-wrap">
          <table className="admin-sheet admin-requests" aria-labelledby="admin-requests">
            <thead>
              <tr>
                <th scope="col" className="admin-name">Ønske</th>
                <th scope="col">Familie</th>
                <th scope="col" className="num">Dato</th>
                <th scope="col" className="admin-action"><span className="admin-sr">Handling</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr className={r.status === 'open' ? undefined : 'admin-done'}>
                    <th scope="row" className="admin-name" title={r.recipe ?? undefined}>
                      {capitalise(r.name)}
                      {r.status === 'resolved' && <span className="admin-quiet"> → {r.ingredient}</span>}
                      {r.status === 'declined' && <span className="admin-quiet"> · afvist</span>}
                    </th>
                    <td>{r.family}</td>
                    <td className="num">{compactDate(r.requested_at)}</td>
                    {r.status === 'open'
                      ? <Actions name={r.name} accept="Brug" onAccept={() => setUsing(using === r.id ? null : r.id)} onDecline={() => setDeclining(r)} />
                      : <td className="admin-action" />}
                  </tr>
                  {using === r.id && (
                    <tr className="admin-use">
                      <td colSpan={4}>
                        <IngredientSearch label="Ingrediens" searchLabel={`Ingrediens til ${r.name}`} selected={[]} max={1} single chips={false} autoFocus
                          search={api.ingredientPick} placeholder="Brug ingrediens" onClose={() => setUsing(null)}
                          onToggle={(v) => act(() => api.resolveIngredientRequest(r.id, v)).then(() => setUsing(null))} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Note msg={msg} />
      {declining && (
        <ConfirmSheet title={`Afvis ${declining.name}?`} action="Afvis" onClose={() => setDeclining(null)}
          onConfirm={() => act(() => api.declineIngredientRequest(declining.id)).finally(() => setDeclining(null))} />
      )}
    </section>
  )
}

export function ChangeRequests({ rows, onChanged }: { rows: ChangeRequest[]; onChanged: () => void }) {
  const [deciding, setDeciding] = useState<{ row: ChangeRequest; accept: boolean } | null>(null)
  const [msg, act] = useAct(onChanged)
  const open = rows.filter((r) => r.status === 'open')
  const confirm: Record<string, { title: (n: string) => string; action: string; text?: ReactNode }> = {
    edit: { title: (n) => `Redigér ${n}?`, action: 'Lav kopi', text: 'Familien retter en kopi, som erstatter opskriften efter gennemgang.' },
    delete: { title: (n) => `Slet ${n}?`, action: 'Slet', text: 'Bliver på madplaner, den allerede er på.' },
    decline: { title: () => 'Afvis ønsket?', action: 'Afvis' },
  }
  const shown = deciding && confirm[deciding.accept ? deciding.row.kind : 'decline']
  return (
    <section className="settings-section" aria-labelledby="admin-changes">
      <Head id="admin-changes" title="Ændringsønsker" count={open.length} />
      {rows.length > 0 && (
        <div className="group admin-sheet-wrap">
          <table className="admin-sheet admin-requests" aria-labelledby="admin-changes">
            <thead>
              <tr>
                <th scope="col" className="admin-name">Opskrift</th>
                <th scope="col">Familie</th>
                <th scope="col">Ønske</th>
                <th scope="col" className="num">Dato</th>
                <th scope="col" className="admin-action"><span className="admin-sr">Handling</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.status === 'open' ? undefined : 'admin-done'}>
                  <th scope="row" className="admin-name" title={r.recipe}>{r.recipe}</th>
                  <td>{r.family}</td>
                  <td>{KIND_TEXT[r.kind]}{r.status !== 'open' && <span className="admin-quiet">{r.status === 'done' ? ' · udført' : ' · afvist'}</span>}</td>
                  <td className="num">{compactDate(r.requested_at)}</td>
                  {r.status === 'open'
                    ? <Actions name={r.recipe} accept={r.kind === 'edit' ? 'Lav kopi af' : 'Slet'} onAccept={() => setDeciding({ row: r, accept: true })} onDecline={() => setDeciding({ row: r, accept: false })} />
                    : <td className="admin-action" />}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Note msg={msg} />
      {deciding && shown && (
        <ConfirmSheet title={shown.title(deciding.row.recipe)} action={shown.action} safe={deciding.accept && deciding.row.kind === 'edit'} onClose={() => setDeciding(null)}
          onConfirm={() => act(() => api.resolveChangeRequest(deciding.row.id, deciding.accept)).finally(() => setDeciding(null))}>
          {shown.text && <p className="confirm-text">{shown.text}</p>}
        </ConfirmSheet>
      )}
    </section>
  )
}

export function ReviewQueue({ rows }: { rows: ReviewQueueRow[] }) {
  return (
    <section className="settings-section" aria-labelledby="admin-queue">
      <Head id="admin-queue" title="Til gennemgang" count={rows.length} />
      {rows.length > 0 && (
        <div className="group admin-sheet-wrap">
          <table className="admin-sheet" aria-labelledby="admin-queue">
            <thead>
              <tr>
                <th scope="col" className="admin-name">Opskrift</th>
                <th scope="col">Familie</th>
                <th scope="col" className="num" title="Ingredienser" aria-label="Ingredienser">Ingr</th>
                <th scope="col" className="num">Dato</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.recipe_id}>
                  <th scope="row" className="admin-name" title={r.replaces ? `Erstatter ${r.replaces}` : r.recipe}>
                    {r.recipe}{r.replaces && <span className="admin-quiet"> · ny udgave</span>}
                  </th>
                  <td>{r.family}</td>
                  <td className="num">{r.lines}</td>
                  <td className="num">{compactDate(r.requested_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
