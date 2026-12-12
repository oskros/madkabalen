import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import * as api from './api'
import type { Household, Member } from './api'
import { ALLERGIES, toggleAllergy } from './allergies'
import { FOOD_GROUPS, presetChoice, presetOf, presets, toggleGroup } from './diet'
import { childPortion, formatQty, portions } from './grocery'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { Chip, SaveError, Segmented, Stepper } from './Controls'
import { DAY_LIMITS, type DayLimit } from './types'
import './household.css'
import { LogOut } from './icons'
import { createPortal } from 'react-dom'
import { Explainer, EXPLAINER_TITLE } from './Explainer'
import { InfoTitle, infoTextId, infoTitleId } from './InfoTitle'
import { PageHeader } from './PageHeader'
import { disablePush, pushConfigured, pushState, type PushState } from './push'
import { Reminders } from './Reminders'
import { useTimedValue } from './Toast'
import { displayName } from './recipeText'
import { levelAt, levelOf, levelStep, nudgeLevel, SOURCE_LEVELS, withLevel, type SourceLevel } from './sources'
import { supabase } from './supabase'
import { resetChatPref, setChatOff, useChatOff } from './chatPref'
import { forgetLists, hasUnsent } from './listSync'
import { inviteLink } from './invite'
import { ADULTS_MAX, AVOID_MAX, CHILD_AGE_MAX, CHILDREN_MAX, DINNER_TIMES } from '../supabase/functions/chat/context'
import { NAME_MAX } from './limits'
import { DAY_MS } from './dates'
import { useWide } from './media'
import { settingsHash, type SettingsSection } from './route'
import { useOverviewBack } from './useOverviewBack'
import { familySummary, madplanSummary, remindersSummary } from './settingsSummary'
import { setTheme, useTheme, type ThemeChoice } from './theme'
import { StoreOrderSettings } from './StoreOrderSettings'
import { isDefaultOrder } from './shoppingLists'

async function signOut() {
  await disablePush().catch(() => {})
  await supabase.auth.signOut()
  resetChatPref()
  forgetLists()
}

/** Invite codes expire after a week, as invite_expires_at does in the database. */
const INVITE_DAYS = 7

export function SettingsPage({ household, section, onChange, onNews }: { household: Household; section?: SettingsSection; onChange: () => void; onNews: () => void }) {
  const chatOff = useChatOff()
  const theme = useTheme()
  const wide = useWide()
  const overview = useOverviewBack(settingsHash(), !section)
  const [push, setPush] = useState<PushState | null>(null)
  const [membersFailed, setMembersFailed] = useState(false)
  const [members, setMembers] = useState<Member[]>([])
  const [removing, setRemoving] = useState<Member | null>(null)
  const [expires, setExpires] = useState(household.invite_expires_at)
  const loadMembers = () => api.householdMembers().then(setMembers).catch(() => setMembersFailed(true))
  const amCreator = members.some((p) => p.is_me && p.is_creator)
  const expired = new Date(expires) < new Date()
  const [name, setName] = useState(household.name)
  const [code, setCode] = useState(household.invite_code)
  const [msg, setMsg] = useState<string | null>(null)
  const [codeMsg, setCodeMsg] = useTimedValue<string>()
  const [confirmLeave, setConfirmLeave] = useState(false)
  const leaveForm = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const form = leaveForm.current
    if (!confirmLeave || !form) return
    form.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    form.querySelector<HTMLInputElement>('#leave-confirm')?.focus({ preventScroll: true })
  }, [confirmLeave])
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [explainer, setExplainer] = useState(false)
  const [typed, setTyped] = useState('')
  const [adults, setAdults] = useSynced(household.adults)
  const [ages, setAges] = useSynced<number[]>(household.child_ages)
  const savePeople = async (a: number, kids: number[]) => {
    setAdults(a)
    setAges(kids)
    await api.updateHousehold(household.id, { adults: a, child_ages: kids })
    onChange()
  }
  const total = portions(adults, ages)

  useEffect(() => {
    loadMembers()
  }, [household.id])

  useEffect(() => {
    if (pushConfigured()) pushState().then(setPush).catch(() => {})
  }, [section])

  useEffect(() => {
    if (wide && section) document.getElementById(`s-${section}`)?.scrollIntoView({ block: 'start' })
  }, [wide, section])

  const share = async () => {
    const url = inviteLink(`${location.origin}${import.meta.env.BASE_URL}`, code)
    if (navigator.share) {
      await navigator.share({ title: 'Madkabalen', text: `Kom med i ${household.name} på Madkabalen`, url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url)
      setMsg('Link kopieret.')
    }
  }

  const familie = (
    <>
      <form
        className="name-form"
        onSubmit={async (e) => {
          e.preventDefault()
          await api.updateHousehold(household.id, { name: name.trim() || household.name })
          setMsg('Navn gemt.')
          onChange()
        }}
      >
        <div className="group-head">
          <label htmlFor="hname">Familienavn</label>
        </div>
        <div className="name-field">
          <input id="hname" className="text-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} />
          {name.trim() !== household.name && <button className="btn" type="submit">Gem</button>}
        </div>
      </form>

      <div className="group-head">
        <h3>Hvem spiser med</h3>
        <span className="portions">{formatQty(total)} {total === 1 ? 'portion' : 'portioner'}</span>
      </div>
      <div className="group">
        <div className="row">
          <span>Voksne</span>
          <Stepper value={adults} min={1} max={ADULTS_MAX} onChange={(n) => savePeople(n, ages)} less="Færre voksne" more="Flere voksne" />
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
                {Array.from({ length: CHILD_AGE_MAX + 1 }, (_, n) => <option key={n} value={n}>{n} år</option>)}
              </select>
              <button className="icon-btn small" aria-label={`Fjern barn ${i + 1}`} onClick={() => savePeople(adults, ages.filter((_, j) => j !== i))}>×</button>
            </div>
          </div>
        ))}
        {ages.length < CHILDREN_MAX && (
          <button className="row row-action" onClick={() => savePeople(adults, [...ages, 5])}>+ Tilføj barn</button>
        )}
      </div>

      {members.length > 0 && (
        <>
          <div className="group-head"><h3>Medlemmer</h3></div>
          <div className="group">
            {members.map((p) => (
              <div key={p.user_id} className="row">
                <span>{p.name}{p.is_me && <small className="row-sub">dig</small>}</span>
                {amCreator && !p.is_me && <button className="btn small" onClick={() => setRemoving(p)}>Fjern</button>}
              </div>
            ))}
            {removing && (
              <div className="row row-confirm">
                <span>Fjern {removing.name}? Invitationskoden skiftes også.</span>
                <div className="row-end">
                  <button className="btn small" onClick={() => setRemoving(null)}>Annuller</button>
                  <button
                    className="btn small danger"
                    onClick={async () => {
                      await api.removeMember(removing.user_id)
                      setRemoving(null)
                      setMsg(`${removing.name} fjernet. Ny invitationskode.`)
                      loadMembers()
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
                  setExpires(new Date(Date.now() + INVITE_DAYS * DAY_MS).toISOString())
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
    </>
  )

  const madplan = (
    <>
      <DietSettings household={household} onChange={onChange} />

      <div className="group-head">
        <InfoTitle id="allergies" heading title="Allergier" info="Retter med dem foreslås aldrig i madplaner eller chat og skjules under Opskrifter." />
      </div>
      <Allergies household={household} onChange={onChange} />

      <AvoidIngredients household={household} onChange={onChange} />

      <DinnerTime household={household} onChange={onChange} />

      <FrozenFish household={household} onChange={onChange} />

      <Sources household={household} onChange={onChange} />

      <HiddenRecipes />
    </>
  )

  const appen = (
    <div className="group">
      {household.llm_enabled && (
        <div className="row switch-line">
          <span id="chat-pref-title">Chat med Sous</span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            aria-labelledby="chat-pref-title"
            checked={!chatOff}
            onChange={(e) => setChatOff(!e.target.checked).catch(() => {})}
          />
        </div>
      )}
      <div className="row">
        <span id="theme-title">Udseende</span>
        <Segmented<ThemeChoice> labelledBy="theme-title" value={theme} onChange={setTheme}
          options={[{ value: 'auto', label: 'Automatisk' }, { value: 'light', label: 'Lys' }, { value: 'dark', label: 'Mørk' }]} />
      </div>
      <button className="row row-link" onClick={onNews}>
        <span>Nyheder<small className="row-sub">Version {__APP_VERSION__}, testversion</small></span>
        <span aria-hidden="true">›</span>
      </button>
      <button className="row row-link" onClick={() => setExplainer(true)}>
        <span>{EXPLAINER_TITLE}</span>
        <span aria-hidden="true">›</span>
      </button>
      {explainer && createPortal(<Explainer onClose={() => setExplainer(false)} />, document.body)}
      {!confirmSignOut ? (
        <button className="row row-link" onClick={() => (hasUnsent() ? setConfirmSignOut(true) : signOut())}>
          <span>Log ud</span>
          <LogOut />
        </button>
      ) : (
        <div className="row row-confirm">
          <span>Ikke synkroniserede ændringer går tabt. Log ud?</span>
          <div className="row-end">
            <button type="button" className="btn small" onClick={() => setConfirmSignOut(false)}>Annuller</button>
            <button type="button" className="btn small danger" onClick={signOut}>Log ud</button>
          </div>
        </div>
      )}
      {!confirmLeave ? (
        <button className="row row-link danger" onClick={() => setConfirmLeave(true)}>
          <span>Forlad familien</span>
        </button>
      ) : (
        <form
          className="row row-confirm"
          ref={leaveForm}
          onSubmit={async (e) => {
            e.preventDefault()
            if (typed.trim() !== household.name) return
            await api.leaveHousehold()
            onChange()
          }}
        >
          <span>
            {membersFailed
              ? 'Er du den eneste tilbage, slettes familien og alle madplanerne for altid.'
              : members.length === 1
                ? 'Du er det sidste medlem af denne familie. Familien og dens data slettes permanent, hvis du forlader den.'
                : 'Du kan ikke se familiens madplaner, før nogen inviterer dig igen.'}
          </span>
          <label className="field-label" htmlFor="leave-confirm" style={{ margin: 0 }}>Skriv {household.name} for at bekræfte</label>
          <input id="leave-confirm" className="text-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          <div className="row-end">
            <button type="button" className="btn small" onClick={() => { setConfirmLeave(false); setTyped('') }}>Annuller</button>
            <button type="submit" className="btn small danger" disabled={typed.trim() !== household.name}>Forlad familien</button>
          </div>
        </form>
      )}
    </div>
  )

  const sections: { id: SettingsSection; label: string; summary: string; content: ReactNode }[] = [
    { id: 'familie', label: 'Familie', summary: familySummary(adults, ages, members.length || null), content: familie },
    { id: 'madplan', label: 'Madplan', summary: madplanSummary(household.avoid_groups, household.allergies, household.dinner_time), content: madplan },
    { id: 'lister', label: 'Lister', summary: isDefaultOrder(household.store_order) ? 'Standardrækkefølge' : 'Egen rækkefølge', content: <StoreOrderSettings household={household} onChange={onChange} /> },
    ...(pushConfigured() ? [{ id: 'paamindelser' as const, label: 'Påmindelser', summary: remindersSummary(push), content: <Reminders /> }] : []),
    { id: 'appen', label: 'Appen', summary: `Version ${__APP_VERSION__}`, content: appen },
  ]
  const note = msg && <p className="group-note" role="status">{msg}</p>

  if (!wide) {
    const shown = sections.find((x) => x.id === section)
    if (shown) {
      return (
        <>
          <PageHeader back={{ label: 'Indstillinger', name: 'Tilbage til Indstillinger', onClick: overview.goBack }} title={shown.label} />
          <div className="settings settings-sub">
            <section id={`s-${shown.id}`} className="settings-section">{shown.content}</section>
            {note}
          </div>
        </>
      )
    }
    return (
      <>
        <PageHeader title="Indstillinger" />
        <button type="button" className="news-pill" onClick={onNews}>Nyt i version {__APP_VERSION__}</button>
        <nav className="group settings-index" aria-label="Afsnit">
          {sections.map((x) => (
            <a key={x.id} className="row row-link" href={settingsHash(x.id)} onClick={overview.markFromOverview}>
              <span>{x.label}<small className="row-sub">{x.summary}</small></span>
              <span aria-hidden="true">›</span>
            </a>
          ))}
        </nav>
      </>
    )
  }

  return (
    <>
      <PageHeader title="Indstillinger" />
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
          {sections.map((x) => (
            <section key={x.id} id={`s-${x.id}`} className="settings-section">
              <h2>{x.label}</h2>
              {x.content}
            </section>
          ))}
          {note}
        </div>
      </div>
    </>
  )
}

function useSynced<T>(value: T) {
  const [local, setLocal] = useState(value)
  const [seen, setSeen] = useState(value)
  if (JSON.stringify(seen) !== JSON.stringify(value)) {
    setSeen(value)
    setLocal(value)
  }
  return [local, setLocal] as const
}

type Saved = 'avoid_groups' | 'avoid' | 'allergies' | 'frozen_fish' | 'source_weights' | 'dinner_time' | 'max_minutes'

function useHouseholdField<K extends Saved>(household: Household, key: K, onChange: () => void) {
  const [value, setValue] = useSynced<Household[K]>(household[key])
  const [failed, setFailed] = useState(false)
  const save = async (next: Household[K]) => {
    const before = value
    setValue(next)
    try {
      await api.updateHousehold(household.id, { [key]: next })
      setFailed(false)
      onChange()
    } catch {
      setValue(before)
      setFailed(true)
    }
  }
  return [value, save, failed] as const
}

type FieldProps = { household: Household; onChange: () => void; head?: boolean }

export function DietSettings({ household, onChange, head = true }: FieldProps) {
  const [groups, saveGroups, failed] = useHouseholdField(household, 'avoid_groups', onChange)
  const preset = presetOf(groups)
  return (
    <>
      {head && (
        <div className="group-head">
          <InfoTitle id="diet" heading title="Kost" info="Retter med det, I ikke spiser, foreslås aldrig i madplaner eller chat og skjules under Opskrifter. Knapperne udfylder Spiser ikke. Rødt kød: okse, kalv, lam og vildt." />
        </div>
      )}
      <div className="group group-pad diet">
        <div className="segmented" role="group" aria-label="Kost">
          {presets.map((p) => (
            <Chip key={p.value} on={preset === p.value} onClick={() => preset !== p.value && saveGroups(presetChoice(p.value))}>{p.label}</Chip>
          ))}
        </div>
        <span className="diet-label" id="diet-skip">Spiser ikke</span>
        <div className="segmented chip-grid" role="group" aria-labelledby="diet-skip">
          {FOOD_GROUPS.map((g) => (
            <Chip key={g.value} className="exclude block" on={groups.includes(g.value)} onClick={() => saveGroups(toggleGroup(groups, g.value))}>
              {g.label}
            </Chip>
          ))}
        </div>
      </div>
      {failed && <SaveError />}
    </>
  )
}

export function Allergies({ household, onChange }: FieldProps) {
  const [list, save, failed] = useHouseholdField(household, 'allergies', onChange)
  return (
    <>
      <div className="group group-pad diet">
        <div className="segmented chip-grid" role="group" aria-label="Allergier">
          {ALLERGIES.map((a) => (
            <Chip key={a.value} className="exclude block" on={list.includes(a.value)} onClick={() => save(toggleAllergy(list, a.value))}>
              {a.label}
            </Chip>
          ))}
        </div>
      </div>
      <p className="group-note">Ud fra opskrifternes ingredienser. Tjek altid varerne.</p>
      {failed && <SaveError />}
    </>
  )
}

export function AvoidIngredients({ household, onChange }: FieldProps) {
  const [avoid, save, failed] = useHouseholdField(household, 'avoid', onChange)
  return (
    <>
      <div className="group-head">
        <InfoTitle id="avoid" heading title="Ekskluderede ingredienser" info="Retter med dem foreslås aldrig i madplaner eller chat og skjules under Opskrifter." />
      </div>
      <div className="group group-pad group-search">
        <IngredientSearch label="Ekskluderede ingredienser" selected={avoid} onToggle={(v) => save(toggled(avoid, v, AVOID_MAX))} max={AVOID_MAX} umbrellas fitKeyboard exclude />
      </div>
      {failed && <SaveError />}
    </>
  )
}

export function DinnerTime({ household, onChange, head = true, maxTime = true }: FieldProps & { maxTime?: boolean }) {
  const [time, save, failed] = useHouseholdField(household, 'dinner_time', onChange)
  const [cap, saveCap, capFailed] = useHouseholdField(household, 'max_minutes', onChange)
  const times = DINNER_TIMES.includes(time) ? DINNER_TIMES : [...DINNER_TIMES, time].sort()
  return (
    <>
      {head && <div className="group-head"><h3>Aftensmad</h3></div>}
      <div className="group">
        <div className="row switch-line">
          <span>
            <InfoTitle id="dinner-time" title="Vi spiser kl." info="Påmindelser om fx marinering regnes ud fra tidspunktet. To timer efter spørger appen, hvordan maden var." />
          </span>
          <select id="dinner-time" className="text-input dinner-time" aria-labelledby={infoTitleId('dinner-time')} value={time} onChange={(e) => save(e.target.value)}>
            {times.map((t) => <option key={t} value={t}>{t.replace(':', '.')}</option>)}
          </select>
        </div>
        {maxTime && (
          <div className="row switch-line">
            <span>
              <InfoTitle id="max-time" title="Maks tid" info="Hver aften i en ny madplan starter her. Tid i alt, uden forberedelse dagen før." />
            </span>
            <select id="max-time" className="text-input dinner-time" aria-labelledby={infoTitleId('max-time')} value={cap ?? ''} onChange={(e) => saveCap(e.target.value ? Number(e.target.value) as DayLimit : null)}>
              {DAY_LIMITS.map((l) => <option key={String(l)} value={l ?? ''}>{l ? `${l} min` : 'Ingen'}</option>)}
            </select>
          </div>
        )}
      </div>
      {(failed || capFailed) && <SaveError />}
    </>
  )
}

function FrozenFish({ household, onChange }: { household: Household; onChange: () => void }) {
  const [on, save, failed] = useHouseholdField(household, 'frozen_fish', onChange)
  const [info, setInfo] = useState(false)
  return (
    <>
      <div className="group-head"><h3>Indkøb</h3></div>
      <div className="group">
        <div className="row switch-line">
          <span>
            <InfoTitle id="frozen" title="Fisk fra frost" info="Laks, torsk, sej og rejer på frost. Påmindelse om at tø dem op." onToggle={setInfo} />
          </span>
          <input id="frozen-switch" type="checkbox" role="switch" className="switch" aria-labelledby={infoTitleId('frozen')} aria-describedby={info ? infoTextId('frozen') : undefined} checked={on} onChange={(e) => save(e.target.checked)} />
        </div>
      </div>
      {failed && <SaveError />}
    </>
  )
}

function HiddenRecipes() {
  const [hidden, setHidden] = useState<{ id: string; name: string }[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    api.hiddenRecipes().then(setHidden).catch(() => {})
  }, [])
  if (!hidden.length) return null
  const show = (id: string) => {
    setFailed(false)
    setHidden((h) => h.filter((r) => r.id !== id))
    api.setHiddenForHousehold(id, false).catch(() => {
      setFailed(true)
      api.hiddenRecipes().then(setHidden).catch(() => {})
    })
  }
  return (
    <>
      <div className="group-head">
        <InfoTitle id="hidden" heading title="Skjulte retter" info="Foreslås aldrig i madplanen eller chatten. Retterne findes stadig under Opskrifter." />
      </div>
      <ul className="group">
        {hidden.map((r) => (
          <li key={r.id} className="row">
            <span className="hidden-name">{displayName(r.name)}</span>
            <button type="button" className="btn small" onClick={() => show(r.id)}>Vis igen</button>
          </li>
        ))}
      </ul>
      {failed && <SaveError />}
    </>
  )
}

function Sources({ household, onChange }: { household: Household; onChange: () => void }) {
  const [sources, setSources] = useState<{ host: string; recipes: number }[]>([])
  const [weights, save, failed] = useHouseholdField(household, 'source_weights', onChange)
  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])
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
              <li>Flere opskrifter giver flere forslag, men ikke lige så mange: 9 gange så mange opskrifter giver 3 gange så mange forslag.</li>
              <li>Mere: 2 gange. Mindre: 0,4 gange.</li>
              <li>Aldrig: ingen forslag. Retterne findes stadig under Opskrifter.</li>
            </ul>
          }
        />
      </div>
      <ul className="group sources">
        {sources.map((x) => {
          const level = levelOf(weights, x.host)
          return (
            <li key={x.host} className={`row source-row level-${level}`}>
              <span className="source-name">
                <span>{x.host.split('.').map((part, i) => i ? <Fragment key={i}><wbr />.{part}</Fragment> : part)}</span>
                <small className="row-sub">{x.recipes.toLocaleString('da-DK')} opskrifter</small>
              </span>
              <LevelMeter host={x.host} level={level} onChange={(next) => save(withLevel(weights, x.host, next))} />
            </li>
          )
        })}
      </ul>
      {failed && <SaveError />}
    </>
  )
}

const LEVEL_KEYS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }

function LevelMeter({ host, level, onChange }: { host: string; level: SourceLevel; onChange: (level: SourceLevel) => void }) {
  const [dragged, setDragged] = useState<SourceLevel | null>(null)
  const drag = useRef<number | null>(null)
  const shown = dragged ?? level
  const at = (e: PointerEvent<HTMLElement>) => {
    const r = (e.currentTarget.firstElementChild ?? e.currentTarget).getBoundingClientRect()
    return levelAt((e.clientX - r.left) / r.width)
  }
  const pick = (next: SourceLevel) => {
    if (next !== level) onChange(next)
  }
  const end = (e: PointerEvent<HTMLElement>, keep: boolean) => {
    if (drag.current !== e.pointerId) return
    drag.current = null
    setDragged(null)
    if (keep) pick(at(e))
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const by = LEVEL_KEYS[e.key]
    const next = by ? nudgeLevel(level, by) : e.key === 'Home' ? 'aldrig' : e.key === 'End' ? 'mere' : null
    if (!next) return
    e.preventDefault()
    pick(next)
  }
  const label = SOURCE_LEVELS.find((l) => l.value === shown)?.label
  return (
    <span
      className={`level-meter level-${shown}`}
      role="slider"
      tabIndex={0}
      aria-label={`Hvor tit ${host} kommer med`}
      aria-valuemin={1}
      aria-valuemax={SOURCE_LEVELS.length}
      aria-valuenow={levelStep(shown)}
      aria-valuetext={label}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        drag.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragged(at(e))
      }}
      onPointerMove={(e) => {
        if (drag.current === e.pointerId) setDragged(at(e))
      }}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
    >
      <span className="level-steps" aria-hidden="true">
        {SOURCE_LEVELS.map((l, i) => <i key={l.value} className={i < levelStep(shown) ? 'on' : undefined} />)}
      </span>
      <span className="level-name" aria-hidden="true">{label}</span>
    </span>
  )
}
