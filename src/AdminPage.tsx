import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import * as api from './api'
import type { AllowedEmail, ChangeRequest, FamilySous, FamilyStats, IngredientRequest, LlmSpend, ReviewQueueRow, TaggingRun, UserStats } from './api'
import { krOf, PERIODS, spendRows, usdOf, type SpendRow } from './adminSpend'
import { ChangeRequests, IngredientRequests, ReviewQueue } from './AdminRecipes'
import { PageHeader } from './PageHeader'
import { ConfirmSheet } from './Sheet'
import { Check, Trash } from './icons'
import { userMessage } from './errors'
import { adminReturn, leaveAdmin } from './route'
import { TAB_NAMES } from '../supabase/functions/chat/context'
import { compactDate, emailProblem, FAMILY_COLUMNS, localPart, NEVER, normalizeEmail, USER_COLUMNS, type Column } from './admin'
import './admin.css'

type Data = { emails: AllowedEmail[]; users: UserStats[]; families: FamilyStats[]; requests?: IngredientRequest[]; changes?: ChangeRequest[]; queue?: ReviewQueueRow[]; runs?: TaggingRun[]; spend?: LlmSpend[]; sous?: FamilySous[] }

export function AdminPage() {
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () =>
    Promise.all([api.allowlist(), api.userStats(), api.familyStats(), api.ingredientRequests(), api.changeRequests(), api.reviewQueue(), api.taggingRuns().catch(() => []),
      api.adminLlmSpend().catch(() => undefined), api.adminFamilySous().catch(() => undefined)])
      .then(([emails, users, families, requests, changes, queue, runs, spend, sous]) => {
        setData({ emails, users, families, requests, changes, queue, runs, spend, sous })
        setFailed(false)
      })
      .catch(() => setFailed(true))

  useEffect(() => {
    api.isAdmin().then((ok) => {
      setAdmin(ok)
      if (ok) load()
    })
  }, [])

  return (
    <>
      <PageHeader back={{ label: TAB_NAMES[adminReturn()], name: `Tilbage til ${TAB_NAMES[adminReturn()]}`, onClick: leaveAdmin }} title="Admin" />
      <div className="admin-page">
        {admin === false && <p className="group-note">Ingen adgang.</p>}
        {failed && <p className="group-note" role="alert">Det gik ikke. Prøv igen.</p>}
        {admin && data && <AdminView data={data} onChanged={load} />}
      </div>
    </>
  )
}

export function AdminView({ data, onChanged }: { data: Data; onChanged: () => void }) {
  return (
    <div className="admin">
      <section className="settings-section" aria-labelledby="admin-allow">
        <Allowlist emails={data.emails} onChanged={onChanged} />
      </section>
      {data.requests && <IngredientRequests rows={data.requests} onChanged={onChanged} />}
      {data.changes && <ChangeRequests rows={data.changes} onChanged={onChanged} />}
      {data.queue && <ReviewQueue rows={data.queue} runs={data.runs} onChanged={onChanged} />}
      {data.spend && <Spend rows={data.spend} />}
      {data.sous && <SousAccess rows={data.sous} />}
      <section className="settings-section" aria-labelledby="admin-users">
        <SectionHead id="admin-users" title="Brugere" count={data.users.length} />
        <StatSheet labelledBy="admin-users" head="Bruger" rows={data.users} rowKey={(u) => u.email} rowHead={(u) => localPart(u.email)} rowTitle={(u) => u.email} columns={USER_COLUMNS} />
      </section>
      <section className="settings-section" aria-labelledby="admin-families">
        <SectionHead id="admin-families" title="Familier" count={data.families.length} />
        <StatSheet labelledBy="admin-families" head="Familie" rows={data.families} rowKey={(f) => f.id} rowHead={(f) => f.name} rowTitle={(f) => f.name} columns={FAMILY_COLUMNS} />
      </section>
    </div>
  )
}

function SpendCell({ usd }: { usd: number }) {
  return (
    <td className={classes('num', usd === 0 && 'admin-quiet')} title={usdOf(usd)}>{krOf(usd)}</td>
  )
}

function SpendLine({ row }: { row: SpendRow }) {
  return (
    <tr>
      <th scope="row" className="admin-name">{row.label}</th>
      {PERIODS.map((p) => <SpendCell key={p.key} usd={row.usd[p.key]} />)}
    </tr>
  )
}

/** What Claude has cost, per feature, in Copenhagen days; weeks start on Monday. */
function Spend({ rows }: { rows: LlmSpend[] }) {
  const { features, total } = spendRows(rows)
  return (
    <section className="settings-section" aria-labelledby="admin-spend">
      <SectionHead id="admin-spend" title="Claude-forbrug" count={krOf(total.usd.month_usd) + ' denne måned'} />
      <div className="group admin-sheet-wrap">
        <table className="admin-sheet admin-spend" aria-labelledby="admin-spend">
          <thead>
            <tr>
              <th scope="col" className="admin-name">Funktion</th>
              {PERIODS.map((p) => <th key={p.key} scope="col" className="num">{p.label}</th>)}
            </tr>
          </thead>
          <tbody>{features.map((f) => <SpendLine key={f.label} row={f} />)}</tbody>
          <tfoot><SpendLine row={total} /></tfoot>
        </table>
      </div>
    </section>
  )
}

/** Which families have Sous, which also opens Fra billede; cost is this month's Sous use in Copenhagen months. */
function SousAccess({ rows }: { rows: FamilySous[] }) {
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.id, r.llm_enabled])))
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => setOn(Object.fromEntries(rows.map((r) => [r.id, r.llm_enabled]))), [rows])

  const flip = async (id: string, next: boolean) => {
    setOn((o) => ({ ...o, [id]: next }))
    setFailed(null)
    try {
      await api.setFamilySous(id, next)
    } catch (err) {
      setOn((o) => ({ ...o, [id]: !next }))
      setFailed(userMessage(err))
    }
  }

  const count = rows.filter((r) => on[r.id]).length
  return (
    <section className="settings-section" aria-labelledby="admin-sous">
      <SectionHead id="admin-sous" title="Sous" count={`${count} af ${rows.length}`} />
      {failed && <p className="group-note" role="alert">{failed}</p>}
      <div className="group admin-sheet-wrap">
        <table className="admin-sheet admin-sous" aria-labelledby="admin-sous">
          <thead>
            <tr>
              <th scope="col" className="admin-name">Familie</th>
              <th scope="col" className="num">Måned</th>
              <th scope="col" className="admin-action"><span className="admin-sr">Sous til</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="admin-name" title={r.name}>{r.name}</th>
                <SpendCell usd={r.month_usd} />
                <td className="admin-action">
                  <input type="checkbox" role="switch" className="switch" aria-label={`Sous for ${r.name}`} checked={Boolean(on[r.id])}
                    onChange={(e) => flip(r.id, e.target.checked)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function SectionHead({ id, title, count }: { id: string; title: string; count: ReactNode }) {
  return <div className="group-head"><h3 id={id}>{title}</h3><span className="row-sub">{count}</span></div>
}

type Head = { label: string; title: string; text?: boolean; wide?: boolean }
type Value = string | number

const fmt = (v: Value) => (typeof v === 'number' ? v.toLocaleString('da-DK') : v)
const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ') || undefined

function Cell({ v, note, col }: { v: Value; note?: string; col: Head }) {
  return <td className={classes(!col.text && 'num', col.wide && 'admin-wide', (v === 0 || v === NEVER) && 'admin-quiet')} title={note}>{fmt(v)}</td>
}

function Label({ label, title }: Head) {
  if (label === title) return label
  return <><span className="admin-short">{label}</span><span className="admin-long">{title}</span></>
}

function HeadRow({ name, columns }: { name: string; columns: Head[] }) {
  return (
    <tr>
      <th scope="col" className="admin-name">{name}</th>
      {columns.map((c) => (
        <th key={c.label} scope="col" title={c.title} aria-label={c.label === c.title ? undefined : c.title} className={classes(!c.text && 'num', c.wide && 'admin-wide')}><Label label={c.label} title={c.title} /></th>
      ))}
    </tr>
  )
}

function StatSheet<T>({ labelledBy, head, rows, rowKey, rowHead, rowTitle, columns }: {
  labelledBy: string; head: string; rows: T[]; rowKey: (row: T) => string; rowHead: (row: T) => ReactNode; rowTitle: (row: T) => string; columns: Column<T>[]
}) {
  return (
    <div className="group admin-sheet-wrap">
      <table className="admin-sheet" aria-labelledby={labelledBy}>
        <thead><HeadRow name={head} columns={columns} /></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              <th scope="row" className="admin-name" title={rowTitle(r)}>{rowHead(r)}</th>
              {columns.map((c) => <Cell key={c.label} v={c.value(r)} note={c.note?.value(r)} col={c} />)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="admin-name">I alt</th>
            {columns.map((c) => <Cell key={c.label} v={c.total(rows)} note={c.note?.total(rows)} col={c} />)}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function Allowlist({ emails, onChanged }: { emails: AllowedEmail[]; onChanged: () => void }) {
  const [typed, setTyped] = useState('')
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<AllowedEmail | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const problem = emailProblem(typed, emails.map((x) => x.email))
    if (problem) return setMsg({ text: problem, error: true })
    setBusy(true)
    try {
      await api.allowEmail(normalizeEmail(typed))
      setTyped('')
      setMsg({ text: 'Tilføjet.', error: false })
      onChanged()
    } catch (err) {
      setMsg({ text: userMessage(err), error: true })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!removing) return
    try {
      await api.disallowEmail(removing.email)
      setMsg({ text: 'Fjernet.', error: false })
      onChanged()
    } catch (err) {
      setMsg({ text: userMessage(err), error: true })
    }
    setRemoving(null)
  }

  return (
    <>
      <SectionHead id="admin-allow" title="Tilladte e-mails" count={emails.length} />
      <form className="admin-add" onSubmit={add} noValidate>
        <input
          className="text-input"
          type="email"
          inputMode="email"
          autoComplete="off"
          aria-label="E-mail"
          placeholder="E-mail"
          value={typed}
          aria-invalid={msg?.error || undefined}
          onChange={(e) => {
            setTyped(e.target.value)
            setMsg(null)
          }}
        />
        <button className="btn primary" type="submit" disabled={busy || !typed.trim()}>Tilføj</button>
      </form>
      {msg && <p className="group-note" role={msg.error ? 'alert' : 'status'}>{msg.text}</p>}
      {emails.length > 0 && (
        <div className="group admin-sheet-wrap">
          <table className="admin-sheet admin-allowlist" aria-labelledby="admin-allow">
            <thead>
              <tr>
                <th scope="col" className="admin-name">E-mail</th>
                <th scope="col" className="num">Konto</th>
                <th scope="col" className="num">Tilføjet</th>
                <th scope="col" className="admin-action"><span className="admin-sr">Fjern</span></th>
              </tr>
            </thead>
            <tbody>
              {emails.map((x) => (
                <tr key={x.email}>
                  <th scope="row" className="admin-name">
                    <button type="button" className="admin-email" title={x.email} aria-expanded={open === x.email} onClick={() => setOpen(open === x.email ? null : x.email)}>{x.email}</button>
                  </th>
                  <td className={classes('num', x.has_account ? 'admin-yes' : 'admin-quiet')}>
                    {x.has_account ? <Check /> : NEVER}<span className="admin-sr">{x.has_account ? 'har konto' : 'ingen konto'}</span>
                  </td>
                  <td className="num">{compactDate(x.added_at)}</td>
                  <td className="admin-action">
                    <button type="button" className="icon-btn quiet" aria-label={`Fjern ${x.email}`} title="Fjern" onClick={() => setRemoving(x)}><Trash /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {removing && (
        <ConfirmSheet title={`Fjern ${removing.email}?`} action="Fjern" onConfirm={remove} onClose={() => setRemoving(null)}>
          <p className="confirm-text">Kun nye tilmeldinger stoppes.</p>
        </ConfirmSheet>
      )}
    </>
  )
}
