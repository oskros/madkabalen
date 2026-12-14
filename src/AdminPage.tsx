import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import * as api from './api'
import type { AllowedEmail, FamilyStats, UserStats } from './api'
import { PageHeader } from './PageHeader'
import { ConfirmSheet } from './Sheet'
import { userMessage } from './errors'
import { leaveAdmin } from './route'
import { emailProblem, FAMILY_COLUMNS, normalizeEmail, shortDate, USER_COLUMNS, USER_FAMILY_COLUMNS, type Column } from './admin'
import './admin.css'

type Data = { emails: AllowedEmail[]; users: UserStats[]; families: FamilyStats[] }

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

export function AdminView({ data, onChanged }: { data: Data; onChanged: () => void }) {
  return (
    <div className="admin">
      <section className="settings-section admin-allow" aria-labelledby="admin-allow">
        <Allowlist emails={data.emails} onChanged={onChanged} />
      </section>
      <section className="settings-section" aria-labelledby="admin-use">
        <div className="group-head"><h3 id="admin-use">Brug</h3></div>
        <StatsTable caption="Brugere" head="Bruger" rows={data.users} rowKey={(u) => u.email} rowHead={(u) => <Email email={u.email} />} rowTitle={(u) => u.email}
          columns={USER_COLUMNS} group={{ label: 'Familien', columns: USER_FAMILY_COLUMNS }} />
        <StatsTable caption="Familier" head="Familie" rows={data.families} rowKey={(f) => f.id} rowHead={(f) => f.name} columns={FAMILY_COLUMNS} />
      </section>
    </div>
  )
}

function Email({ email }: { email: string }) {
  const at = email.indexOf('@')
  return <>{email.slice(0, at)}<span className="admin-domain">{email.slice(at)}</span></>
}

function StatsTable<T>({ caption, head, rows, rowKey, rowHead, rowTitle, columns, group }: {
  caption: string; head: string; rows: T[]; rowKey: (row: T) => string; rowHead: (row: T) => ReactNode; rowTitle?: (row: T) => string; columns: Column<T>[]; group?: { label: string; columns: Column<T>[] }
}) {
  const all = [...columns, ...(group?.columns ?? [])]
  const cls = (c: Column<T>, i: number) => [c.num && 'num', group && i === columns.length && 'admin-group-start'].filter(Boolean).join(' ') || undefined
  return (
    <>
    <div className="group-head"><h4>{caption}</h4><span className="row-sub">{rows.length}</span></div>
    <div className="group admin-table-wrap" tabIndex={0} role="region" aria-label={caption}>
      <table className="admin-table">
        <caption className="admin-caption">{caption}</caption>
        <thead>
          {group && (
            <tr>
              <td className="admin-corner" />
              <td colSpan={columns.length} />
              <th scope="colgroup" colSpan={group.columns.length} className="admin-group">{group.label}</th>
            </tr>
          )}
          <tr>
            <th scope="col" className="admin-corner">{head}</th>
            {all.map((c, i) => <th key={i} scope="col" className={cls(c, i)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              <th scope="row" title={rowTitle?.(r)}>{rowHead(r)}</th>
              {all.map((c, i) => <td key={i} className={cls(c, i)}>{fmt(c.value(r))}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">I alt</th>
            {all.map((c, i) => <td key={i} className={cls(c, i)}>{fmt(c.total(rows))}</td>)}
          </tr>
        </tfoot>
      </table>
    </div>
    </>
  )
}

const fmt = (v: string | number) => (typeof v === 'number' ? v.toLocaleString('da-DK') : v)

function Allowlist({ emails, onChanged }: { emails: AllowedEmail[]; onChanged: () => void }) {
  const [typed, setTyped] = useState('')
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<AllowedEmail | null>(null)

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
      <div className="group-head"><h3 id="admin-allow">Tilladte e-mails</h3><span className="row-sub">{emails.length}</span></div>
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
        <ul className="group">
          {emails.map((x) => (
            <li key={x.email} className="row">
              <span>
                <span className="admin-email">{x.email}</span>
                <small className="row-sub">{shortDate(x.added_at)} · {x.has_account ? 'har konto' : 'ingen konto'}</small>
              </span>
              <button className="btn small" aria-label={`Fjern ${x.email}`} onClick={() => setRemoving(x)}>Fjern</button>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <ConfirmSheet title={`Fjern ${removing.email}?`} action="Fjern" onConfirm={remove} onClose={() => setRemoving(null)}>
          <p className="confirm-text">Stopper kun nye tilmeldinger. Konti, der findes, virker stadig.</p>
        </ConfirmSheet>
      )}
    </>
  )
}
