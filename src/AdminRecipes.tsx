import { Fragment, useEffect, useState, type ReactNode } from 'react'
import * as api from './api'
import type { ChangeRequest, IngredientRequest, ReviewQueueRow, ReviewRecipe, TaggingRun, TagQuote } from './api'
import { ConfirmSheet } from './Sheet'
import { RecipeSheet } from './RecipeSheet'
import { outcomeText, reviewAsDetail, reviewAsRecipe, runText, tagPriceText } from './adminTagging'
import { Check, Close } from './icons'
import { IngredientSearch } from './IngredientSearch'
import { userMessage } from './errors'
import { compactDate } from './admin'
import { capitalise } from './text'
import { OWN_LIMITS } from './ownRecipe'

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

const READ_SERVINGS = 4

function TagPicked({ ids, runs, onChanged }: { ids: string[]; runs: TaggingRun[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<'quote' | 'run' | null>(null)
  const [quote, setQuote] = useState<TagQuote | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const ask = async () => {
    setBusy('quote')
    setMsg(null)
    try {
      setQuote(await api.tagQuote(ids))
    } catch (e) {
      setMsg(userMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const run = async () => {
    setQuote(null)
    setBusy('run')
    try {
      setMsg(outcomeText((await api.tagRun(ids)).outcomes))
      onChanged()
    } catch (e) {
      setMsg(userMessage(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      {ids.length > 0 && (
        <div className="admin-tag">
          <p className="group-note" role="status">{busy === 'run' ? `Tagger ${ids.length}…` : `${ids.length} valgt.`}</p>
          <button type="button" className="btn small" disabled={busy !== null} onClick={ask}>Tag valgte</button>
        </div>
      )}
      {msg && <p className="group-note" role="alert">{msg}</p>}
      {runs[0] && <p className="group-note">{runText(runs[0])}</p>}
      {quote && (
        <ConfirmSheet title="Tag valgte?" action="Tag" safe onClose={() => setQuote(null)} onConfirm={run}>
          <p className="confirm-text">{tagPriceText(quote.recipes, quote.usd)}</p>
        </ConfirmSheet>
      )}
    </>
  )
}

export function ReviewQueue({ rows, runs = [], onChanged }: { rows: ReviewQueueRow[]; runs?: TaggingRun[]; onChanged: () => void }) {
  const [declining, setDeclining] = useState<ReviewQueueRow | null>(null)
  const [reason, setReason] = useState('')
  const [reading, setReading] = useState<ReviewRecipe | null>(null)
  const [msg, act] = useAct(onChanged)
  const [shown, setShown] = useState<Record<string, boolean>>({})
  useEffect(() => setShown({}), [rows])
  const isPicked = (r: ReviewQueueRow) => shown[r.recipe_id] ?? r.picked
  const pick = (ids: string[], on: boolean) => {
    setShown((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, on])) }))
    act(() => api.pickForTagging(ids, on).catch((e) => {
      setShown({})
      throw e
    }))
  }
  const pickedIds = rows.filter(isPicked).map((r) => r.recipe_id)
  const picked = pickedIds.length
  const read = (id: string) => act(() => api.reviewRecipe(id).then(setReading))
  const all = rows.length > 0 && picked === rows.length
  const close = () => {
    setDeclining(null)
    setReason('')
  }
  return (
    <section className="settings-section" aria-labelledby="admin-queue">
      <Head id="admin-queue" title="Til gennemgang" count={rows.length} />
      {rows.length > 0 && (
        <div className="group admin-sheet-wrap">
          <table className="admin-sheet admin-queue" aria-labelledby="admin-queue">
            <thead>
              <tr>
                <th scope="col" className="admin-pick">
                  <input type="checkbox" aria-label="Vælg alle" checked={all}
                    onChange={() => pick(rows.filter((r) => isPicked(r) === all).map((r) => r.recipe_id), !all)} />
                </th>
                <th scope="col" className="admin-name">Opskrift</th>
                <th scope="col">Familie</th>
                <th scope="col" className="num" title="Ingredienser" aria-label="Ingredienser">Ingr</th>
                <th scope="col" className="num">Dato</th>
                <th scope="col" className="admin-action"><span className="admin-sr">Handling</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.recipe_id}>
                  <td className="admin-pick">
                    <input type="checkbox" aria-label={`Vælg ${r.recipe}`} checked={isPicked(r)} onChange={() => pick([r.recipe_id], !isPicked(r))} />
                  </td>
                  <th scope="row" className="admin-name" title={r.replaces ? `Erstatter ${r.replaces}` : r.recipe}>
                    <button type="button" className="admin-open" onClick={() => read(r.recipe_id)}>
                      {r.recipe}{r.replaces && <span className="admin-quiet"> · ny udgave</span>}
                    </button>
                  </th>
                  <td>{r.family}</td>
                  <td className="num">{r.lines}</td>
                  <td className="num">{compactDate(r.requested_at)}</td>
                  <td className="admin-action">
                    <button type="button" className="icon-btn quiet" aria-label={`Afvis ${r.recipe}`} title="Afvis" onClick={() => setDeclining(r)}><Close /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <TagPicked ids={pickedIds} runs={runs} onChanged={onChanged} />
      <Note msg={msg} />
      {reading && (
        <RecipeSheet recipe={reviewAsRecipe(reading)} household={{ servings: Number.parseInt(reading.servings ?? '', 10) || READ_SERVINGS }} readOnly
          load={async () => reviewAsDetail(reading)} onClose={() => setReading(null)} />
      )}
      {declining && (
        <ConfirmSheet title={`Afvis ${declining.recipe}?`} action="Afvis" form="decline-form" disabled={!reason.trim()} onClose={close}>
          <form id="decline-form" onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim()) act(() => api.declineReview(declining.recipe_id, reason)).finally(close)
          }}>
            <label className="field">
              <span className="field-label">Grund til familien</span>
              <input className="text-input" value={reason} maxLength={OWN_LIMITS.REVIEW_REASON} onChange={(e) => setReason(e.target.value)} autoComplete="off" autoFocus />
            </label>
          </form>
        </ConfirmSheet>
      )}
    </section>
  )
}
