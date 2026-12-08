import { Logo } from './Logo'
import { useState } from 'react'
import * as api from './api'
import { isLocal, supabase } from './supabase'
import { NAME_MAX } from './limits'

export function pendingJoinCode(): string | null {
  return new URLSearchParams(location.search).get('join')
}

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

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState(pendingJoinCode() ?? '')
  const [error, setError] = useState<string | null>(null)
  const act = (fn: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      await fn()
      history.replaceState(null, '', location.pathname)
      onDone()
    } catch (err) {
      const known: Record<string, string> = {
        'unknown invite code': 'Koden findes ikke. Tjek den, eller bed om en ny.',
        'already in a household': 'Du er allerede med i en familie.',
        'invite code expired': 'Linket er udløbet. Bed om et nyt.',
      }
      console.error(err)
      setError(known[err instanceof Error ? err.message : ''] ?? 'Det gik ikke. Prøv igen.')
    }
  }
  const invited = Boolean(pendingJoinCode())
  const join = (
    <form className="card stack" onSubmit={act(() => api.joinHousehold(code))}>
      <strong>{invited ? 'Du er inviteret' : 'Har du en kode?'}</strong>
      <input className="text-input" placeholder="Invitationskode" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" />
      <button className={`btn${invited ? ' primary' : ''}`} type="submit" disabled={!code.trim()}>Kom med</button>
    </form>
  )
  const create = (
    <form className="card stack" onSubmit={act(() => api.createHousehold(name.trim()))}>
      <strong>Ny familie</strong>
      <input className="text-input" placeholder="Fx Rosendal" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} />
      <button className={`btn${invited ? '' : ' primary'}`} type="submit" disabled={!name.trim()}>Opret</button>
    </form>
  )
  return (
    <main className="app">
      <Logo className="brand-logo" />
      <h1 className="brand" style={{ marginTop: 24 }}>Madplan</h1>
      <p className="brand-sub" style={{ marginTop: 8 }}>En familie deler madplan og indkøbsliste.</p>
      <div className="stack" style={{ marginTop: 28 }}>
        {invited ? join : create}
        {invited ? create : join}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  )
}
