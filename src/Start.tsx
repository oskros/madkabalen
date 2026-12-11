import { Logo } from './Logo'
import { useState } from 'react'
import * as api from './api'
import { isLocal, supabase } from './supabase'
import { NAME_MAX } from './limits'
import { clearJoinCode, pendingJoinCode } from './invite'
import { Segmented } from './Controls'
import { CategoryTile } from './CategoryBadge'
import type { Category } from './category'
import type { SetupRole } from './onboarding'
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
      <Logo className="brand-logo" />
      <h1 className="brand">Madkabalen</h1>
      <p className="brand-sub">Får ugen til at gå op.</p>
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

type Path = 'join' | 'create'

export function Onboarding({ onDone }: { onDone: (role: SetupRole) => void }) {
  const [path, setPath] = useState<Path>(() => (pendingJoinCode() ? 'join' : 'create'))
  const [name, setName] = useState('')
  const [code, setCode] = useState(pendingJoinCode() ?? '')
  const [error, setError] = useState<string | null>(null)
  const act = (missing: string | null, fn: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault()
    setError(missing)
    if (missing) return
    try {
      await fn()
      clearJoinCode()
      history.replaceState(null, '', location.pathname)
      onDone(path === 'join' ? 'joiner' : 'creator')
    } catch (err) {
      const known: Record<string, string> = {
        'unknown invite code': INVITE_ERROR,
        'already in a household': 'Du er allerede med i en familie.',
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
  return (
    <main className="app setup">
      <section className="setup-card setup-start accent-kale" aria-labelledby="start-title">
        <header className="setup-heading">
          <Logo className="setup-logo" />
          <span>
            <h1 id="start-title" className="setup-title">Madkabalen</h1>
            <p className="setup-tagline">En familie deler madplan og indkøbsliste.</p>
          </span>
        </header>
        <Segmented label="Kom i gang" value={path} onChange={pick} options={[{ value: 'create', label: 'Ny familie' }, { value: 'join', label: 'Har en kode' }]} />
        {path === 'join' ? (
          <form className="setup-form" onSubmit={act(code.trim() ? null : 'Skriv koden.', () => api.joinHousehold(code))} noValidate>
            <label className="field-label" htmlFor="join-code">Invitationskode</label>
            <input id="join-code" className="text-input" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" aria-invalid={error ? true : undefined} aria-describedby={error ? 'start-error' : undefined} />
            {error && <p className="error start-error" id="start-error" role="alert">{error}</p>}
            <div className="setup-actions">
              <button className="btn primary setup-next" type="submit">Kom med</button>
            </div>
          </form>
        ) : (
          <form className="setup-form" onSubmit={act(name.trim() ? null : 'Skriv et navn.', () => api.createHousehold(name.trim()))} noValidate>
            <label className="field-label" htmlFor="family-name">Familiens navn</label>
            <input id="family-name" className="text-input" placeholder="Fx Rosendal" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} aria-invalid={error ? true : undefined} aria-describedby={error ? 'start-error' : undefined} />
            {error && <p className="error start-error" id="start-error" role="alert">{error}</p>}
            <div className="setup-actions">
              <button className="btn primary setup-next" type="submit">Opret familie</button>
            </div>
          </form>
        )}
      </section>
    </main>
  )
}
