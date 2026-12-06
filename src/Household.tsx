import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H, Member } from './api'
import { avoidCategories } from './avoid'
import { childPortion, formatQty, portions } from './grocery'
import { IngredientPicker } from './IngredientPicker'
import './household.css'
import { LogOut } from './icons'
import { levelOf, sourceLevels, withLevel, type SourceWeights } from './sources'
import { supabase } from './supabase'
import { Tabs } from './Week'

export function inviteLink(code: string) {
  return `${location.origin}${import.meta.env.BASE_URL}?join=${code}`
}

export function Household({ household, onChange, onNews }: { household: H; onChange: () => void; onNews: () => void }) {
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
  const [codeMsg, setCodeMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!codeMsg) return
    const t = setTimeout(() => setCodeMsg(null), 4000)
    return () => clearTimeout(t)
  }, [codeMsg])
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [typed, setTyped] = useState('')
  const [adults, setAdults] = useState(household.adults)
  const [ages, setAges] = useState<number[]>(household.child_ages)
  const savePeople = async (a: number, kids: number[]) => {
    setAdults(a)
    setAges(kids)
    await api.updateHousehold(household.id, { adults: a, child_ages: kids })
    onChange()
  }
  const total = portions(adults, ages)
  const [avoid, setAvoid] = useState<string[]>(household.avoid)
  const [avoidFailed, setAvoidFailed] = useState(false)
  const saveAvoid = async (next: string[]) => {
    const before = avoid
    setAvoid(next)
    try {
      await api.updateHousehold(household.id, { avoid: next })
      setAvoidFailed(false)
      onChange()
    } catch {
      setAvoid(before)
      setAvoidFailed(true)
    }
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
      <div className="page-head">
        <h1 className="page-title">Indstillinger</h1>
        <button className="icon-btn logout" aria-label="Log ud" title="Log ud" onClick={() => supabase.auth.signOut()}><LogOut /></button>
      </div>
      <button type="button" className="news-pill" onClick={onNews}>Nyt i version {__APP_VERSION__}</button>

      <div className="household-grid" style={{ marginTop: 20 }}>
        <div className="stack">
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault()
            await api.updateHousehold(household.id, { name: name.trim() || household.name })
            setMsg('Navnet er gemt.')
            onChange()
          }}
        >
          <label className="field-label" htmlFor="hname" style={{ margin: 0 }}>Familiens navn</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="hname" className="text-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            <button className="btn small" type="submit" disabled={name.trim() === household.name}>Gem</button>
          </div>
        </form>

        <div className="card stack">
          <div className="person-head">
            <strong>Hvem spiser med</strong>
            <span className="portions">{formatQty(total)} {total === 1 ? 'portion' : 'portioner'}</span>
          </div>
          <div className="person-row">
            <span>Voksne</span>
            <div className="stepper">
              <button className="icon-btn" aria-label="Færre voksne" disabled={adults <= 1} onClick={() => savePeople(adults - 1, ages)}>−</button>
              <output>{adults}</output>
              <button className="icon-btn" aria-label="Flere voksne" disabled={adults >= 12} onClick={() => savePeople(adults + 1, ages)}>+</button>
            </div>
          </div>
          {ages.map((age, i) => (
            <div className="person-row" key={i}>
              <span>Barn</span>
              <div className="child">
                <select
                  className="age"
                  aria-label={`Alder på barn ${i + 1}`}
                  value={age}
                  onChange={(e) => savePeople(adults, ages.map((a, j) => (j === i ? Number(e.target.value) : a)))}
                >
                  {Array.from({ length: 18 }, (_, n) => <option key={n} value={n}>{n} år</option>)}
                </select>
                <span className="child-portion">{formatQty(childPortion(age))}</span>
                <button className="icon-btn small" aria-label={`Fjern barn ${i + 1}`} onClick={() => savePeople(adults, ages.filter((_, j) => j !== i))}>×</button>
              </div>
            </div>
          ))}
          {ages.length < 10 && (
            <button className="link-btn" style={{ justifySelf: 'start' }} onClick={() => savePeople(adults, [...ages, 5])}>Tilføj barn</button>
          )}
        </div>

        <div className="card stack">
          <strong>Undgår altid</strong>
          <p className="hint" style={{ margin: 0 }}>Kommer aldrig med på planen, uanset uge.</p>
          <IngredientPicker label="Undgår altid" selected={avoid} onChange={saveAvoid} quick={avoidCategories} max={20} />
          {avoidFailed && <p className="hint" role="alert" style={{ margin: 0 }}>Kunne ikke gemme. Prøv igen.</p>}
        </div>

        <Sources household={household} onChange={onChange} />
        </div>

        <div className="stack">
        {people.length > 0 && (
          <div className="card stack">
            <strong>Med i familien</strong>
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
          <p className="hint" style={{ margin: 0 }}>Send koden til dem, du vil lave madplan og indkøbsliste sammen med.</p>
          <div className="code">{code}</div>
          <p className="hint" style={{ margin: 0 }}>
            {expired
              ? 'Koden er udløbet. Lav en ny.'
              : `Gælder til ${new Date(expires).toLocaleDateString('da-DK', { day: 'numeric', month: 'long' })}.`}
          </p>
          {codeMsg && <p className="hint code-msg" role="status" style={{ margin: 0 }}>{codeMsg}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary small" onClick={share} disabled={expired}>Del link</button>
            <button
              className="btn small"
              onClick={async () => {
                setCode(await api.newInviteCode())
                setExpires(new Date(Date.now() + 7 * 864e5).toISOString())
                setCodeMsg('Den gamle kode virker ikke mere.')
              }}
            >
              Ny kode
            </button>
          </div>
        </div>
        </div>

        {msg && <p className="hint household-wide" role="status">{msg}</p>}

        <div className="danger-zone stack household-wide">
          {!confirmLeave ? (
            <button className="link-btn" style={{ color: 'var(--danger)', justifySelf: 'start' }} onClick={() => setConfirmLeave(true)}>
              Forlad familien
            </button>
          ) : (
            <form
              className="card stack"
              onSubmit={async (e) => {
                e.preventDefault()
                if (typed.trim() !== household.name) return
                await api.leaveHousehold()
                onChange()
              }}
            >
              <strong>Forlad {household.name}</strong>
              <span>
                {peopleFailed
                  ? 'Er du den eneste tilbage, slettes familien og alle planerne for altid.'
                  : people.length === 1
                    ? 'Du er den eneste tilbage, så familien og alle planerne slettes for altid.'
                    : 'Du kan ikke se familiens planer, før nogen inviterer dig igen.'}
              </span>
              <label className="field-label" htmlFor="leave-confirm" style={{ margin: 0 }}>Skriv {household.name} for at bekræfte</label>
              <input id="leave-confirm" className="text-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => { setConfirmLeave(false); setTyped('') }}>Annuller</button>
                <button type="submit" className="btn danger" disabled={typed.trim() !== household.name}>Forlad</button>
              </div>
            </form>
          )}
        </div>
      </div>

      <p className="hint app-version">
        Version {__APP_VERSION__}, testversion.
      </p>

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="indstillinger" />
        </div>
      </div>
    </>
  )
}

function Sources({ household, onChange }: { household: H; onChange: () => void }) {
  const [sources, setSources] = useState<{ host: string; recipes: number }[]>([])
  const [weights, setWeights] = useState<SourceWeights>(household.source_weights)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])
  const save = async (next: SourceWeights) => {
    const before = weights
    setWeights(next)
    try {
      await api.updateHousehold(household.id, { source_weights: next })
      setFailed(false)
      onChange()
    } catch {
      setWeights(before)
      setFailed(true)
    }
  }
  if (!sources.length) return null
  return (
    <div className="card stack">
      <strong>Opskriftskilder</strong>
      <ul className="hint source-rules">
        <li>En sides andel af forslagene følger kvadratroden af dens antal opskrifter: 4 gange så mange opskrifter giver 2 gange så mange forslag.</li>
        <li>Mere: 2 gange så mange. Mindre: 0,4 gange så mange.</li>
        <li>Aldrig: ingen forslag. Retterne findes stadig under Opskrifter.</li>
      </ul>
      <ul className="sources">
        {sources.map((s) => {
          const level = levelOf(weights, s.host)
          return (
            <li key={s.host} className={level === 'aldrig' ? 'off' : undefined}>
              <span className="source-name">
                {s.host}
                <small>{s.recipes.toLocaleString('da-DK')} opskrifter</small>
              </span>
              <div className="toggle" role="group" aria-label={`Hvor tit ${s.host} kommer med`}>
                {sourceLevels.map((l) => (
                  <button key={l.value} aria-pressed={level === l.value} onClick={() => level !== l.value && save(withLevel(weights, s.host, l.value))}>
                    {l.label}
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {failed && <p className="hint" role="alert" style={{ margin: 0 }}>Kunne ikke gemme. Prøv igen.</p>}
    </div>
  )
}
