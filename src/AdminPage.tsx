import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import * as api from './api'
import type { AllowedEmail, FamilyStats, UserStats } from './api'
import { PageHeader } from './PageHeader'
import { ConfirmSheet } from './Sheet'
import { Check, Trash } from './icons'
import { userMessage } from './errors'
import { leaveAdmin } from './route'
import { compactDate, emailProblem, FAMILY_COLUMNS, GROUP_COLUMNS, GROUP_NAME_SPAN, households, localPart, NEVER, normalizeEmail, USER_COLUMNS, type Column } from './admin'
import './admin.css'

type Data = { emails: AllowedEmail[]; users: UserStats[]; families: FamilyStats[] }
type Layout = 'sheets' | 'households'

const LAYOUT: Layout = 'sheets'

export function AdminPage() {
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () =>
    Promise.all([api.allowlist(), api.userStats(), api.familyStats()])
      .then(([emails, users, families]) => {
        setData({ emails, users, families })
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
      <PageHeader back={{ label: 'Indstillinger', name: 'Tilbage til Indstillinger', onClick: leaveAdmin }} title="Admin" />
      <div className="admin-page">
        {admin === false && <p className="group-note">Ingen adgang.</p>}
        {failed && <p className="group-note" role="alert">Det gik ikke. Prøv igen.</p>}
        {admin && data && <AdminView data={data} onChanged={load} />}
      </div>
    </>
  )
}

export function AdminView({ data, onChanged, layout = LAYOUT }: { data: Data; onChanged: () => void; layout?: Layout }) {
  return (
    <div className="admin">
      <section className="settings-section admin-allow" aria-labelledby="admin-allow">
        <Allowlist emails={data.emails} onChanged={onChanged} />
      </section>
      {layout === 'sheets' ? (
        <>
          <section className="settings-section" aria-labelledby="admin-users">
            <SectionHead id="admin-users" title="Brugere" count={data.users.length} />
            <StatSheet labelledBy="admin-users" head="Bruger" rows={data.users} rowKey={(u) => u.email} rowHead={(u) => localPart(u.email)} rowTitle={(u) => u.email} columns={USER_COLUMNS} />
          </section>
          <section className="settings-section" aria-labelledby="admin-families">
            <SectionHead id="admin-families" title="Familier" count={data.families.length} />
            <StatSheet labelledBy="admin-families" head="Familie" rows={data.families} rowKey={(f) => f.id} rowHead={(f) => f.name} rowTitle={(f) => f.name} columns={FAMILY_COLUMNS} />
          </section>
        </>
      ) : (
        <section className="settings-section" aria-labelledby="admin-households">
          <SectionHead id="admin-households" title="Familier og brugere" count={`${data.families.length} · ${data.users.length}`} />
          <HouseholdSheet labelledBy="admin-households" users={data.users} families={data.families} />
        </section>
      )}
    </div>
  )
}

function SectionHead({ id, title, count }: { id: string; title: string; count: ReactNode }) {
  return <div className="group-head"><h3 id={id}>{title}</h3><span className="row-sub">{count}</span></div>
}

type Head = { label: string; title: string; text?: boolean; wide?: boolean }
type Value = string | number

const fmt = (v: Value) => (typeof v === 'number' ? v.toLocaleString('da-DK') : v)
const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ') || undefined

function Cell({ v, col }: { v: Value; col: Head }) {
  return <td className={classes(!col.text && 'num', col.wide && 'admin-wide', (v === 0 || v === NEVER) && 'admin-quiet')}>{fmt(v)}</td>
}

function HeadRow({ name, columns }: { name: string; columns: Head[] }) {
  return (
    <tr>
      <th scope="col" className="admin-name">{name}</th>
      {columns.map((c) => (
        <th key={c.label} scope="col" title={c.title} aria-label={c.label === c.title ? undefined : c.title} className={classes(!c.text && 'num', c.wide && 'admin-wide')}>{c.label}</th>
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
              {columns.map((c) => <Cell key={c.label} v={c.value(r)} col={c} />)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="admin-name">I alt</th>
            {columns.map((c) => <Cell key={c.label} v={c.total(rows)} col={c} />)}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function HouseholdSheet({ labelledBy, users, families }: { labelledBy: string; users: UserStats[]; families: FamilyStats[] }) {
  const groups = households(users, families)
  return (
    <div className="group admin-sheet-wrap">
      <table className="admin-sheet admin-households" aria-labelledby={labelledBy}>
        <thead><HeadRow name="Navn" columns={GROUP_COLUMNS} /></thead>
        {groups.map((h) => (
          <tbody key={h.family?.id ?? ''}>
            <tr className="admin-family">
              <th scope="rowgroup" colSpan={GROUP_NAME_SPAN + 1} className="admin-name" title={h.family?.name}>{h.family?.name ?? 'Uden familie'}</th>
              {GROUP_COLUMNS.slice(GROUP_NAME_SPAN).map((c) => <Cell key={c.label} v={c.family(h)} col={c} />)}
            </tr>
            {h.members.map((u) => (
              <tr key={u.email}>
                <th scope="row" className="admin-name admin-member" title={u.email}>{localPart(u.email)}</th>
                {GROUP_COLUMNS.map((c) => <Cell key={c.label} v={c.user(u)} col={c} />)}
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot>
          <tr>
            <th scope="row" className="admin-name">I alt</th>
            {GROUP_COLUMNS.map((c) => <Cell key={c.label} v={c.total(groups)} col={c} />)}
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
