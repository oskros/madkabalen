import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H, Member } from './api'
import { supabase } from './supabase'
import { Tabs } from './Week'

export function inviteLink(code: string) {
  return `${location.origin}${import.meta.env.BASE_URL}?join=${code}`
}

export function Household({ household, onChange }: { household: H; onChange: () => void }) {
  const [peopleFailed, setPeopleFailed] = useState(false)
  const [people, setPeople] = useState<Member[]>([])
  const [removing, setRemoving] = useState<Member | null>(null)
  const [expires, setExpires] = useState(household.invite_expires_at)
  const loadPeople = () => api.members().then(setPeople).catch(() => setPeopleFailed(true))
  const amCreator = people.some((p) => p.is_me && p.is_creator)
  const expired = new Date(expires) < new Date()
  const [name, setName] = useState(household.name)
  const [code, setCode] = useState(household.invite_code)
  const [msg, setMsg] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [servings, setServings] = useState(household.servings)
  const saveServings = async (n: number) => {
    setServings(n)
    await api.updateHousehold(household.id, { servings: n })
    onChange()
  }

  useEffect(() => {
    loadPeople()
  }, [household.id])

  const share = async () => {
    const url = inviteLink(code)
    if (navigator.share) {
      await navigator.share({ title: 'Madplan', text: `Kom med i ${household.name} på Madplan`, url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url)
      setMsg('Linket er kopieret.')
    }
  }

  return (
    <>
      <h1 className="page-title">Husstand</h1>
      <p className="week-sub">{people.length === 1 ? 'Kun dig indtil videre' : `${people.length} personer deler planen`}</p>

      <div className="stack" style={{ marginTop: 24 }}>
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault()
            await api.updateHousehold(household.id, { name: name.trim() || household.name })
            setMsg('Navnet er gemt.')
            onChange()
          }}
        >
          <label className="field-label" htmlFor="hname" style={{ margin: 0 }}>Navn</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="hname" className="text-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            <button className="btn small" type="submit" disabled={name.trim() === household.name}>Gem</button>
          </div>
        </form>

        <div className="card stack">
          <strong>Antal personer</strong>
          <div className="stepper">
            <button className="icon-btn" aria-label="Færre personer" disabled={servings <= 1} onClick={() => saveServings(servings - 1)}>−</button>
            <output>{servings}</output>
            <button className="icon-btn" aria-label="Flere personer" disabled={servings >= 12} onClick={() => saveServings(servings + 1)}>+</button>
          </div>
          <p className="hint" style={{ margin: 0 }}>Indkøbslisten regner mængderne ud fra det.</p>
        </div>

        {people.length > 0 && (
          <div className="card stack">
            <strong>Med i husstanden</strong>
            {people.map((p) => (
              <div key={p.user_id} className="person">
                <span>
                  {p.name}
                  {p.is_me ? ' (dig)' : ''}
                </span>
                {amCreator && !p.is_me && (
                  <button className="btn small" onClick={() => setRemoving(p)}>Fjern</button>
                )}
              </div>
            ))}
            {removing && (
              <div className="stack">
                <span>Fjern {removing.name}? De mister adgang til planer og indkøbsliste, og invitationskoden skiftes.</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn" onClick={() => setRemoving(null)}>Annuller</button>
                  <button
                    className="btn danger"
                    onClick={async () => {
                      await api.removeMember(removing.user_id)
                      setRemoving(null)
                      setMsg(`${removing.name} er fjernet. Invitationskoden er skiftet.`)
                      loadPeople()
                      onChange()
                    }}
                  >
                    Fjern
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="card stack">
          <strong>Inviter nogen</strong>
          <p className="hint" style={{ margin: 0 }}>Dem du inviterer, ser og retter i samme plan og indkøbsliste.</p>
          <div className="code">{code}</div>
          <p className="hint" style={{ margin: 0 }}>
            {expired
              ? 'Koden er udløbet. Lav en ny.'
              : `Virker til ${new Date(expires).toLocaleDateString('da-DK', { day: 'numeric', month: 'long' })}.`}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary small" onClick={share} disabled={expired}>Del link</button>
            <button
              className="btn small"
              onClick={async () => {
                setCode(await api.newInviteCode())
                setExpires(new Date(Date.now() + 7 * 864e5).toISOString())
                setMsg('Ny kode. Den gamle virker ikke længere.')
              }}
            >
              Ny kode
            </button>
          </div>
        </div>

        {msg && <p className="hint" role="status">{msg}</p>}

        <div className="stack" style={{ marginTop: 12 }}>
          <button className="btn" onClick={() => supabase.auth.signOut()}>Log ud</button>
          {!confirmLeave ? (
            <button className="btn danger" onClick={() => setConfirmLeave(true)}>Forlad husstanden</button>
          ) : (
            <div className="card stack">
              <span>{peopleFailed ? 'Er du den sidste, bliver husstanden og alle dens planer slettet.' : people.length === 1 ? 'Du er den sidste. Husstanden og alle dens planer bliver slettet.' : 'Du mister adgang til husstandens planer.'}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" onClick={() => setConfirmLeave(false)}>Annuller</button>
                <button
                  className="btn danger"
                  onClick={async () => {
                    await api.leaveHousehold()
                    onChange()
                  }}
                >
                  Forlad
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="husstand" />
        </div>
      </div>
    </>
  )
}
