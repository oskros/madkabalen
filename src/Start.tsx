import { Logo } from './Logo'
import { useState } from 'react'
import * as api from './api'
import { isLocal, supabase } from './supabase'
import { NAME_MAX } from './limits'
import { clearJoinCode, pendingJoinCode } from './invite'
import { Segmented } from './Controls'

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
  return (
    <main className="app center">
      <Logo className="brand-logo" />
      <h1 className="brand">Madplan</h1>
      <p className="brand-sub">Madplaner bygget på opskrifter fra danske madsider.</p>
      <button className="btn primary" onClick={google} style={{ marginTop: 16 }}>Fortsæt med Google</button>
      {pendingJoinCode() && <p className="hint">Du er inviteret. Log ind for at komme med.</p>}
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

export function Onboarding({ onDone }: { onDone: () => void }) {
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
      onDone()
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
    <main className="app onboarding">
      <Logo className="brand-logo" />
      <h1 className="brand" style={{ marginTop: 24 }}>Madplan</h1>
      <p className="brand-sub" style={{ marginTop: 8 }}>En familie deler madplan og indkøbsliste.</p>
      <div className="stack" style={{ marginTop: 28 }}>
        <Segmented label="Kom i gang" value={path} onChange={pick} options={[{ value: 'join', label: 'Har en kode' }, { value: 'create', label: 'Ny familie' }]} />
        {path === 'join' ? (
          <form className="card stack" onSubmit={act(code.trim() ? null : 'Skriv koden.', () => api.joinHousehold(code))} noValidate>
            <input className="text-input" aria-label="Invitationskode" placeholder="Invitationskode" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" />
            <button className="btn primary" type="submit">Kom med</button>
          </form>
        ) : (
          <form className="card stack" onSubmit={act(name.trim() ? null : 'Skriv et navn.', () => api.createHousehold(name.trim()))} noValidate>
            <input className="text-input" aria-label="Familiens navn" placeholder="Fx Rosendal" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} />
            <button className="btn primary" type="submit">Opret</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </main>
  )
}
