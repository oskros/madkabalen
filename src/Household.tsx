import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household as H, Member } from './api'
import { avoidCategories } from './avoid'
import { childPortion, formatQty, portions } from './grocery'
import { IngredientPicker } from './IngredientPicker'
import './household.css'
import { LogOut } from './icons'
import { InfoTitle, infoTextId, infoTitleId } from './InfoTitle'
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

  const sections = [
    { id: 'familie', label: 'Familie' },
    { id: 'madplan', label: 'Madplan' },
    { id: 'appen', label: 'Appen' },
  ]

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">Indstillinger</h1>
      </div>
      <button type="button" className="news-pill" onClick={onNews}>Nyt i version {__APP_VERSION__}</button>

      <div className="settings">
        <nav className="settings-nav" aria-label="Afsnit">
          {sections.map((x) => (
            <button key={x.id} type="button" onClick={() => document.getElementById(`s-${x.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {x.label}
            </button>
          ))}
        </nav>

        <div className="settings-main">
          <section id="s-familie" className="settings-section">
            <h2>Familie</h2>

            <form
              className="group"
              onSubmit={async (e) => {
                e.preventDefault()
                await api.updateHousehold(household.id, { name: name.trim() || household.name })
                setMsg('Navnet er gemt.')
                onChange()
              }}
            >
              <div className="row">
                <label htmlFor="hname">Navn</label>
                <div className="row-end">
                  <input id="hname" className="text-input inline" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
                  {name.trim() !== household.name && <button className="btn small" type="submit">Gem</button>}
                </div>
              </div>
            </form>

            <div className="group-head">
              <h3>Hvem spiser med</h3>
              <span className="portions">{formatQty(total)} {total === 1 ? 'portion' : 'portioner'}</span>
            </div>
            <div className="group">
              <div className="row">
                <span>Voksne</span>
                <div className="stepper">
                  <button className="icon-btn" aria-label="Færre voksne" disabled={adults <= 1} onClick={() => savePeople(adults - 1, ages)}>−</button>
                  <output>{adults}</output>
                  <button className="icon-btn" aria-label="Flere voksne" disabled={adults >= 12} onClick={() => savePeople(adults + 1, ages)}>+</button>
                </div>
              </div>
              {ages.map((age, i) => (
                <div className="row" key={i}>
                  <span>Barn {ages.length > 1 ? i + 1 : ''}<small className="row-sub">{formatQty(childPortion(age))} portion</small></span>
                  <div className="row-end">
                    <select
                      className="age"
                      aria-label={`Alder på barn ${i + 1}`}
                      value={age}
                      onChange={(e) => savePeople(adults, ages.map((a, j) => (j === i ? Number(e.target.value) : a)))}
                    >
                      {Array.from({ length: 18 }, (_, n) => <option key={n} value={n}>{n} år</option>)}
                    </select>
                    <button className="icon-btn small" aria-label={`Fjern barn ${i + 1}`} onClick={() => savePeople(adults, ages.filter((_, j) => j !== i))}>×</button>
                  </div>
                </div>
              ))}
              {ages.length < 10 && (
                <button className="row row-action" onClick={() => savePeople(adults, [...ages, 5])}>+ Tilføj barn</button>
              )}
            </div>

            {people.length > 0 && (
              <>
                <div className="group-head"><h3>Medlemmer</h3></div>
                <div className="group">
                  {people.map((p) => (
                    <div key={p.user_id} className="row">
                      <span>{p.name}{p.is_me && <small className="row-sub">dig</small>}</span>
                      {amCreator && !p.is_me && <button className="btn small" onClick={() => setRemoving(p)}>Fjern</button>}
                    </div>
                  ))}
                  {removing && (
                    <div className="row row-confirm">
                      <span>Fjern {removing.name}? De mister adgang, og invitationskoden skiftes.</span>
                      <div className="row-end">
                        <button className="btn small" onClick={() => setRemoving(null)}>Annuller</button>
                        <button
                          className="btn small danger"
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
                  <div className="row invite">
                    <span>
                      Invitationskode
                      <small className="row-sub">
                        {expired ? 'Udløbet. Lav en ny.' : `Gælder til ${new Date(expires).toLocaleDateString('da-DK', { day: 'numeric', month: 'long' })}`}
                      </small>
                    </span>
                    <span className="code">{code}</span>
                  </div>
                  <div className="row row-buttons">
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
                {codeMsg && <p className="group-note" role="status">{codeMsg}</p>}
              </>
            )}
          </section>

          <section id="s-madplan" className="settings-section">
            <h2>Madplan</h2>
            <div className="group-head">
              <InfoTitle id="avoid" heading title="Ekskluderede ingredienser" info="Gælder alle uger: madplanen og chatten foreslår aldrig retter med dem. Retterne findes stadig under Opskrifter." />
            </div>
            <div className="group group-pad">
              <IngredientPicker label="Ekskluderede ingredienser" selected={avoid} onChange={saveAvoid} quick={avoidCategories} max={20} />
            </div>
            {avoidFailed && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}

            <FrozenFish household={household} onChange={onChange} />

            <Sources household={household} onChange={onChange} />
          </section>

          <section id="s-appen" className="settings-section">
            <h2>Appen</h2>
            <div className="group">
              <button className="row row-link" onClick={onNews}>
                <span>Nyt i appen<small className="row-sub">Version {__APP_VERSION__}, testversion</small></span>
                <span aria-hidden="true">›</span>
              </button>
              <button className="row row-link" onClick={() => supabase.auth.signOut()}>
                <span>Log ud</span>
                <LogOut />
              </button>
              {!confirmLeave ? (
                <button className="row row-link danger" onClick={() => setConfirmLeave(true)}>
                  <span>Forlad familien</span>
                </button>
              ) : (
                <form
                  className="row row-confirm"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (typed.trim() !== household.name) return
                    await api.leaveHousehold()
                    onChange()
                  }}
                >
                  <span>
                    {peopleFailed
                      ? 'Er du den eneste tilbage, slettes familien og alle planerne for altid.'
                      : people.length === 1
                        ? 'Du er den eneste tilbage, så familien og alle planerne slettes for altid.'
                        : 'Du kan ikke se familiens planer, før nogen inviterer dig igen.'}
                  </span>
                  <label className="field-label" htmlFor="leave-confirm" style={{ margin: 0 }}>Skriv {household.name} for at bekræfte</label>
                  <input id="leave-confirm" className="text-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                  <div className="row-end">
                    <button type="button" className="btn small" onClick={() => { setConfirmLeave(false); setTyped('') }}>Annuller</button>
                    <button type="submit" className="btn small danger" disabled={typed.trim() !== household.name}>Forlad</button>
                  </div>
                </form>
              )}
            </div>
          </section>

          {msg && <p className="group-note" role="status">{msg}</p>}
        </div>
      </div>

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="indstillinger" />
        </div>
      </div>
    </>
  )
}

function FrozenFish({ household, onChange }: { household: H; onChange: () => void }) {
  const [on, setOn] = useState(household.frozen_fish)
  const [failed, setFailed] = useState(false)
  const [info, setInfo] = useState(false)
  const save = async (next: boolean) => {
    setOn(next)
    try {
      await api.updateHousehold(household.id, { frozen_fish: next })
      setFailed(false)
      onChange()
    } catch {
      setOn(!next)
      setFailed(true)
    }
  }
  return (
    <>
      <div className="group-head"><h3>Indkøb</h3></div>
      <div className="group">
        <label className="row switch-line" htmlFor="frozen-switch">
          <span>
            <InfoTitle id="frozen" title="Fisk fra frost" info="Laks, torsk, sej og rejer på frost. Påmindelse om at tø dem op." onToggle={setInfo} />
          </span>
          <input id="frozen-switch" type="checkbox" role="switch" className="switch" aria-labelledby={infoTitleId('frozen')} aria-describedby={info ? infoTextId('frozen') : undefined} checked={on} onChange={(e) => save(e.target.checked)} />
        </label>
      </div>
      {failed && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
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
    <>
      <div className="group-head">
        <InfoTitle
          id="sources"
          heading
          title="Opskriftskilder"
          info={
            <ul className="source-rules">
              <li>En sides andel af forslagene følger kvadratroden af dens antal opskrifter: 9 gange så mange opskrifter giver 3 gange så mange forslag.</li>
              <li>Mere: 2 gange så mange. Mindre: 0,4 gange så mange.</li>
              <li>Aldrig: ingen forslag. Retterne findes stadig under Opskrifter.</li>
            </ul>
          }
        />
      </div>
      <ul className="group sources">
        {sources.map((x) => {
          const level = levelOf(weights, x.host)
          return (
            <li key={x.host} className={`row${level === 'aldrig' ? ' off' : ''}`}>
              <span className="source-name">
                {x.host}
                <small className="row-sub">{x.recipes.toLocaleString('da-DK')} opskrifter</small>
              </span>
              <div className="toggle" role="group" aria-label={`Hvor tit ${x.host} kommer med`}>
                {sourceLevels.map((l) => (
                  <button key={l.value} aria-pressed={level === l.value} onClick={() => level !== l.value && save(withLevel(weights, x.host, l.value))}>
                    {l.label}
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {failed && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
    </>
  )
}
