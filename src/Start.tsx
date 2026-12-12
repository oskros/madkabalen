import { Logo } from './Logo'
import { useState } from 'react'
import * as api from './api'
import { isLocal, supabase } from './supabase'
import { clearJoinCode, pendingJoinCode } from './invite'
import { CategoryTile } from './CategoryBadge'
import type { Category } from './category'
import type { SetupRole } from './onboarding'
import { Setup, SetupPreview } from './Setup'
import './setup.css'

const SAMPLE_DAYS: { day: string; dish: string; cat: Category }[] = [
  { day: 'I aften', dish: 'Citronlaks med jordskokker', cat: 'fish' },
  { day: 'I morgen', dish: 'Vegetarlasagne med spinat', cat: 'vegetarian' },
  { day: 'Fredag', dish: 'Kyllingelår med rodfrugter', cat: 'poultry' },
]

function signInError() {
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1))
  const description = params.get('error_description')
  if (!description) return null
  return description.includes('saving new user')
    ? 'Din konto mangler adgang. Spørg den, der inviterede dig.'
    : 'Login mislykkedes. Prøv igen.'
}

export function Login() {
  const [error, setError] = useState<string | null>(signInError)
  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.href },
    })
    if (error) setError(error.message)
  }
  const invited = pendingJoinCode() !== null
  return (
    <main className="app center login">
      <header className="login-band">
        <Logo className="brand-logo" />
        <h1 className="brand">Madkabalen</h1>
        <p className="brand-sub">Får ugen til at gå op.</p>
      </header>
      <ul className="login-days" aria-hidden="true">
        {SAMPLE_DAYS.map((d) => (
          <li key={d.day} className="login-day">
            <CategoryTile cat={d.cat} />
            <span>
              <small>{d.day}</small>
              <strong>{d.dish}</strong>
            </span>
          </li>
        ))}
      </ul>
      {invited && <p className="login-invite">Kom med i familien.</p>}
      <button className="btn primary login-go" onClick={google}>Fortsæt med Google</button>
      <p className="login-source">Opskrifter fra danske madsider.</p>
      {error && <p className="error">{error}</p>}
      {isLocal && <LocalLogin />}
    </main>
  )
}

function LocalLogin() {
  const [email, setEmail] = useState('oskar@local.test')
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    const password = 'local-password'
    const res = await supabase.auth.signInWithPassword({ email, password })
    if (res.error) {
      const up = await supabase.auth.signUp({ email, password })
      if (up.error) setError(up.error.message)
    }
  }
  return (
    <div className="stack" style={{ marginTop: 24 }}>
      <span className="hint">Lokal test</span>
      <input className="text-input" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className="btn" onClick={go}>Log ind lokalt</button>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

const INVITE_ERROR = 'Koden virker ikke. Bed om en ny.'
const ALREADY_MEMBER = 'already in a household'

type Path = 'join' | 'create'

/** `onDone` without a role leaves it to the members list, for a family that was there before this screen made one. */
export function Onboarding({ onDone }: { onDone: (role?: SetupRole) => void }) {
  const [path, setPath] = useState<Path>(() => (pendingJoinCode() ? 'join' : 'create'))
  const [naming, setNaming] = useState(false)
  const [code, setCode] = useState(pendingJoinCode() ?? '')
  const [error, setError] = useState<string | null>(null)
  const leave = (role?: SetupRole) => {
    clearJoinCode()
    history.replaceState(null, '', location.pathname)
    onDone(role)
  }
  const create = async (name: string) => {
    try {
      await api.createHousehold(name)
    } catch (err) {
      if (!(err instanceof Error && err.message === ALREADY_MEMBER)) throw err
      return leave()
    }
    leave('creator')
  }
  const join = async (e: React.FormEvent) => {
    e.preventDefault()
    const missing = code.trim() ? null : 'Skriv koden.'
    setError(missing)
    if (missing) return
    try {
      await api.joinHousehold(code)
      leave('joiner')
    } catch (err) {
      const known: Record<string, string> = {
        'unknown invite code': INVITE_ERROR,
        [ALREADY_MEMBER]: 'Du er allerede med i en familie.',
        'invite code expired': INVITE_ERROR,
      }
      console.error(err)
      setError(known[err instanceof Error ? err.message : ''] ?? 'Det gik ikke. Prøv igen.')
    }
  }
  const pick = (p: Path) => {
    setPath(p)
    setError(null)
  }
  if (naming) return <Setup household={null} role="creator" onCreate={create} onExit={() => setNaming(false)} onChange={() => {}} onDone={() => {}} />
  return (
    <main className="app setup">
      <section className="setup-card setup-start" aria-labelledby="start-title">
        <header className="setup-head setup-band">
          <div className="setup-heading">
            <Logo className="setup-logo" />
            <span>
              <h1 id="start-title" className="setup-title">Madkabalen</h1>
              <p className="setup-tagline">En familie deler madplan og indkøbsliste.</p>
            </span>
          </div>
        </header>
        {path === 'join' ? (
          <form id="join-form" className="setup-body setup-form" onSubmit={join} noValidate>
            <label className="field-label" htmlFor="join-code">Invitationskode</label>
            <input id="join-code" className="text-input" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" autoFocus={!pendingJoinCode()} aria-invalid={error ? true : undefined} aria-describedby={error ? 'start-error' : undefined} />
            {error && <p className="error start-error" id="start-error" role="alert">{error}</p>}
          </form>
        ) : (
          <div className="setup-body">
            <SetupPreview />
            <p className="group-note">Bagefter laver I jeres første madplan.</p>
          </div>
        )}
        <div className="setup-actions" role="group" aria-label="Kom i gang">
          {path === 'join' ? (
            <>
              <button className="btn large primary setup-next" type="submit" form="join-form">Kom med</button>
              <button className="btn large setup-later" type="button" onClick={() => pick('create')}>Ny familie</button>
            </>
          ) : (
            <>
              <button className="btn large primary setup-next" type="button" onClick={() => setNaming(true)}>Opret familie</button>
              <button className="btn large setup-later" type="button" onClick={() => pick('join')}>Har en kode</button>
            </>
          )}
        </div>
      </section>
    </main>
  )
}
