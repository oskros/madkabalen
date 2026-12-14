import { useEffect, useState, type FormEvent } from 'react'
import * as api from './api'
import type { AllowedEmail, AppTotals, UserStats } from './api'
import { PageHeader } from './PageHeader'
import { ConfirmSheet } from './Sheet'
import { userMessage } from './errors'
import { leaveAdmin } from './route'
import { emailProblem, FAMILY, normalizeEmail, PERSONAL, shortDate, TOTALS } from './admin'
import './admin.css'

type Data = { emails: AllowedEmail[]; users: UserStats[]; totals: AppTotals }

export function AdminPage() {
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () =>
    Promise.all([api.allowlist(), api.userStats(), api.appTotals()])
      .then(([emails, users, totals]) => {
        setData({ emails, users, totals })
        setFailed(false)
      })
      .catch(() => setFailed(true))

  useEffect(() => {
    api.isAppAdmin().then((ok) => {
      setAdmin(ok)
      if (ok) load()
    })
  }, [])

  return (
    <>
      <PageHeader back={{ label: 'Indstillinger', name: 'Tilbage til Indstillinger', onClick: leaveAdmin }} title="Admin" />
      <div className="settings settings-sub">
        {admin === false && <p className="group-note">Ingen adgang.</p>}
        {failed && <p className="group-note" role="alert">Det gik ikke. Prøv igen.</p>}
        {admin && data && <AdminView data={data} onChanged={load} />}
      </div>
    </>
  )
}

export function AdminView({ data, onChanged }: { data: Data; onChanged: () => void }) {
  return (
    <div className="settings-main">
      <section className="settings-section" aria-labelledby="admin-allow">
        <Allowlist emails={data.emails} onChanged={onChanged} />
      </section>
      <section className="settings-section" aria-labelledby="admin-use">
        <div className="group-head"><h3 id="admin-use">Brug</h3></div>
        <div className="group group-pad"><Counts entries={TOTALS.map(([key, label]) => [label, data.totals[key]])} /></div>
        <div className="group-head"><h3>Brugere</h3><span className="row-sub">{data.users.length}</span></div>
        <div className="admin-users">
          {data.users.map((u) => <UserCard key={u.email} user={u} />)}
        </div>
      </section>
    </div>
  )
}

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

function UserCard({ user }: { user: UserStats }) {
  return (
    <article className="group group-pad admin-user">
      <h4 className="admin-email">{user.email}</h4>
      <p className="row-sub">{user.family ?? 'Ingen familie'} · {user.onboarded ? 'sat op' : 'ikke sat op'}</p>
      <p className="row-sub">Tilmeldt {shortDate(user.joined_at)} · logget ind {shortDate(user.last_sign_in_at)} · aktiv {shortDate(user.last_active_at)}</p>
      <Counts entries={PERSONAL.map(([key, label]) => [label, user[key] as number])} />
      {user.family !== null && (
        <>
          <h5 className="admin-label">Familien</h5>
          <Counts entries={FAMILY.map(([key, label]) => [label, user[key] as number])} />
        </>
      )}
    </article>
  )
}

function Counts({ entries }: { entries: [string, number][] }) {
  return (
    <dl className="admin-counts">
      {entries.map(([label, n]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{n.toLocaleString('da-DK')}</dd>
        </div>
      ))}
    </dl>
  )
}
