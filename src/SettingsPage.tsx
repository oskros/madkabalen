import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import * as api from './api'
import type { Household, Member } from './api'
import { ALLERGIES, toggleAllergy, umbrellaLabel } from './allergies'
import { coveredBy, dietBase, FOOD_GROUPS, GROUP_BREAKS, isExtra, optionalIn, PRESET_NOTE, presets, toggleGroup, withDiet } from './diet'
import { childPortion, formatQty, portions } from './grocery'
import { toggled } from './exploreFilters'
import { IngredientSearch } from './IngredientSearch'
import { Chip, SaveError, Segmented, Stepper } from './Controls'
import { DAY_LIMITS, type DayLimit } from './types'
import './household.css'
import { Check, Close, Down, Lock, LogOut, Plus, Right } from './icons'
import { createPortal } from 'react-dom'
import { Explainer, EXPLAINER_TITLE } from './Explainer'
import { InfoTitle, infoTitleId } from './InfoTitle'
import { PageHeader } from './PageHeader'
import { ConfirmSheet } from './Sheet'
import { disablePush, pushConfigured, pushState, type PushState } from './push'
import { Reminders } from './Reminders'
import { useTimedValue } from './Toast'
import { displayName } from './recipeText'
import { levelAt, levelOf, levelStep, nudgeLevel, SOURCE_LEVELS, withLevel, type SourceLevel } from './sources'
import { supabase } from './supabase'
import { resetChatPref, setChatOff, useChatOff } from './chatPref'
import { resetKcalPref, setShowKcal, useShowKcal } from './kcal'
import { forgetLists, hasUnsent } from './listSync'
import { inviteLink } from './invite'
import { ADULTS_MAX, AVOID_MAX, CHILD_AGE_MAX, CHILDREN_MAX, DINNER_TIMES } from '../supabase/functions/chat/context'
import { NAME_MAX } from './limits'
import { DAY_MS } from './dates'
import { OWN_SOURCE, sourceShares } from '../supabase/functions/_shared/planning'
import { useWide } from './media'
import { leaveSettings, settingsHash, settingsReturn, type SettingsSection } from './route'
import { TAB_NAMES } from '../supabase/functions/chat/context'
import { useOverviewBack } from './useOverviewBack'
import { familySummary, madplanSummary, remindersSummary } from './settingsSummary'
import { setTheme, useTheme, type ThemeChoice } from './theme'
import { StoreOrderSettings } from './StoreOrderSettings'
import { orderSummary, useStoreChains } from './storeChains'
import { useIngredientNames } from './ingredientNames'

async function signOut() {
  await disablePush().catch(() => {})
  await supabase.auth.signOut()
  resetChatPref()
  resetKcalPref()
  forgetLists()
}

/** Invite codes expire after a week, as invite_expires_at does in the database. */
const INVITE_DAYS = 7

const FROZEN_FISH = 'Fisk, der fås på frost, kommer på listen som frost, og madplanen minder om at tø den op. Gælder hvid fisk, laks, rejer og kammuslinger, men ikke røget, hel eller rå fisk, dåsefisk eller fisk med skind.'

export function SettingsPage({ household, section, onChange, onNews, newsUnread = false }: { household: Household; section?: SettingsSection; onChange: () => void; onNews: () => void; newsUnread?: boolean }) {
  useIngredientNames()
  const chatOff = useChatOff()
  const showKcal = useShowKcal()
  const theme = useTheme()
  const wide = useWide()
  const chains = useStoreChains()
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
  const leave = leaveDialog(membersFailed ? null : members.length)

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
              <ConfirmSheet title={`Fjern ${removing.name}?`} action="Fjern" onClose={() => setRemoving(null)} onConfirm={async () => {
                await api.removeMember(removing.user_id)
                setRemoving(null)
                setMsg(`${removing.name} fjernet. Ny invitationskode.`)
                loadMembers()
                onChange()
              }}>
                <p className="confirm-text">Invitationskoden skiftes også.</p>
              </ConfirmSheet>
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
                  setCodeMsg('Den gamle kode er erstattet.')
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
      <DinnerTime household={household} onChange={onChange} />

      <div className="group-head"><h3>Kost og allergier</h3></div>
      <DietSettings household={household} onChange={onChange} />
      <Allergies household={household} onChange={onChange} />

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
      <div className="row switch-line">
        <span>
          <span id="kcal-title">Vis kalorier</span>
          <small id="kcal-hint" className="row-sub">Et skøn pr. person.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          aria-labelledby="kcal-title"
          aria-describedby="kcal-hint"
          checked={showKcal}
          onChange={(e) => setShowKcal(e.target.checked).catch(() => {})}
        />
      </div>
      <div className="row">
        <span id="theme-title">Udseende</span>
        <Segmented<ThemeChoice> labelledBy="theme-title" value={theme} onChange={setTheme}
          options={[{ value: 'auto', label: 'Auto', name: 'Automatisk' }, { value: 'light', label: 'Lys' }, { value: 'dark', label: 'Mørk' }]} />
      </div>
      <button className="row row-link" onClick={onNews}>
        <span>Nyheder<small className="row-sub">Version {__APP_VERSION__}, testversion</small></span>
        <span aria-hidden="true">›</span>
      </button>
      <button className="row row-link" onClick={() => setExplainer(true)}>
        <span>{EXPLAINER_TITLE}</span>
        <span aria-hidden="true">›</span>
      </button>
      {explainer && createPortal(<Explainer back="Indstillinger" onClose={() => setExplainer(false)} />, document.body)}
      <button className="row row-link" onClick={() => (hasUnsent() ? setConfirmSignOut(true) : signOut())}>
        <span>Log ud</span>
        <LogOut />
      </button>
      {confirmSignOut && (
        <ConfirmSheet title="Log ud?" action="Log ud" onConfirm={signOut} onClose={() => setConfirmSignOut(false)}>
          <p className="confirm-text">Ikke-gemte ændringer går tabt.</p>
        </ConfirmSheet>
      )}
      <button className="row row-link danger" onClick={() => setConfirmLeave(true)}>
        <span>Forlad familien</span>
      </button>
      {confirmLeave && (
        <ConfirmSheet title={leave.title} action={leave.action} form="leave-form" disabled={leave.typed && typed.trim() !== household.name}
          onClose={() => { setConfirmLeave(false); setTyped('') }}>
          <form id="leave-form" onSubmit={async (e) => {
            e.preventDefault()
            if (leave.typed && typed.trim() !== household.name) return
            await api.leaveHousehold()
            onChange()
          }}>
            <p className="confirm-text">{leave.text}</p>
            {leave.typed && (
              <label className="field">
                <span className="field-label">Skriv {household.name} for at bekræfte</span>
                <input id="leave-confirm" className="text-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
              </label>
            )}
          </form>
        </ConfirmSheet>
      )}
    </div>
  )

  const sections: { id: SettingsSection; label: string; summary: string; content: ReactNode }[] = [
    { id: 'familie', label: 'Familie', summary: familySummary(adults, ages, members.length || null), content: familie },
    { id: 'madplan', label: 'Madplan', summary: madplanSummary(household.avoid_groups, household.allergies, household.dinner_time), content: madplan },
    { id: 'lister', label: 'Lister', summary: orderSummary(household.store_order, chains.find((c) => c.id === household.store_chain)), content: <StoreOrderSettings household={household} onChange={onChange} /> },
    ...(pushConfigured() ? [{ id: 'paamindelser' as const, label: 'Påmindelser', summary: remindersSummary(push), content: <Reminders /> }] : []),
    { id: 'appen', label: 'Appen', summary: `Version ${__APP_VERSION__}`, content: appen },
  ]
  const note = msg && <p className="group-note" role="status">{msg}</p>
  const from = TAB_NAMES[settingsReturn()]
  const back = { label: from, name: `Tilbage til ${from}`, onClick: leaveSettings }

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
        <PageHeader back={back} title="Indstillinger" />
        <button type="button" className={`news-pill${newsUnread ? ' unread' : ''}`} onClick={onNews}>Nyt i version {__APP_VERSION__}</button>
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
      <PageHeader back={back} title="Indstillinger" />
      <button type="button" className={`news-pill${newsUnread ? ' unread' : ''}`} onClick={onNews}>Nyt i version {__APP_VERSION__}</button>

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

/** The last member leaving deletes the family, so that case is named as a deletion and asks for the family name. */
export function leaveDialog(members: number | null): { title: string; text: string; action: string; typed: boolean } {
  if (members === 1) return { title: 'Slet familien?', text: 'Alle madplaner og lister slettes.', action: 'Slet familien', typed: true }
  if (members) return { title: 'Forlad familien?', text: 'Kræver en ny invitation for at komme tilbage.', action: 'Forlad familien', typed: false }
  return { title: 'Forlad familien?', text: 'Er du den sidste, slettes familien.', action: 'Forlad familien', typed: true }
}

function useSynced<T>(value: T, hold = false) {
  const [local, setLocal] = useState(value)
  const [seen, setSeen] = useState(value)
  if (!hold && JSON.stringify(seen) !== JSON.stringify(value)) {
    setSeen(value)
    setLocal(value)
  }
  return [local, setLocal] as const
}

type Saved = 'avoid_groups' | 'avoid' | 'allergies' | 'frozen_fish' | 'source_weights' | 'dinner_time' | 'max_minutes'

function useHouseholdField<K extends Saved>(household: Household, key: K, onChange: () => void) {
  const [saving, setSaving] = useState(0)
  const [value, setValue] = useSynced<Household[K]>(household[key], saving > 0)
  const [failed, setFailed] = useState(false)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const save = (next: Household[K]) => {
    const before = value
    setValue(next)
    setSaving((n) => n + 1)
    queue.current = queue.current.then(async () => {
      try {
        await api.updateHousehold(household.id, { [key]: next })
        setFailed(false)
        onChange()
      } catch {
        setValue(before)
        setFailed(true)
      } finally {
        setSaving((n) => n - 1)
      }
    })
    return queue.current
  }
  return [value, save, failed] as const
}

type FieldProps = { household: Household; onChange: () => void; head?: boolean }

function Fold({ id, label, value, unfolded, children }: { id: string; label: string; value: string; unfolded?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (unfolded) return <div className="diet-panel" role="group" aria-label={label}>{children}</div>
  return (
    <>
      <button type="button" className="row row-link diet-fold" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((o) => !o)}>
        <span>{label}</span>
        <span className="row-end"><span className="diet-value">{value}</span>{open ? <Down /> : <Right />}</span>
      </button>
      {open && <div className="diet-panel" id={`${id}-panel`} role="group" aria-label={label}>{children}</div>}
    </>
  )
}

function DietCheck({ label, on, onToggle, coveredBy, defaultOf }: { label: string; on: boolean; onToggle: () => void; coveredBy?: string; defaultOf?: string }) {
  const note = coveredBy ?? defaultOf
  return (
    <label className={`diet-check${coveredBy ? ' covered' : defaultOf ? ' preset' : ''}${!coveredBy && on ? ' on' : ''}`}>
      <input type="checkbox" className="diet-input" checked={on} disabled={!!coveredBy} onChange={onToggle} />
      <span className="diet-box" aria-hidden="true">{coveredBy ? <Lock /> : on && <Close />}</span>
      <span>{label}{note && <small className="row-sub"><span className="diet-sr">{coveredBy ? 'Dækket af ' : 'Valgfri i '}</span>{note}</small>}</span>
    </label>
  )
}

/** More picks than this show as a count, so the summary stays on the row's line. */
const SUMMARY_NAMES_MAX = 2

const pickedText = (labels: string[], none: string) =>
  !labels.length ? none : labels.length > SUMMARY_NAMES_MAX ? `${labels.length} valgt` : labels.join(', ')

export function DietSettings({ household, onChange, unfolded }: FieldProps & { unfolded?: boolean }) {
  const [groups, saveGroups, groupsFailed] = useHouseholdField(household, 'avoid_groups', onChange)
  const [avoid, saveAvoid, avoidFailed] = useHouseholdField(household, 'avoid', onChange)
  const [searching, setSearching] = useState(false)
  const base = dietBase(groups)
  const toggleAvoid = (v: string) => saveAvoid(toggled(avoid, v, AVOID_MAX))
  const baseLabel = presets.find((p) => p.value === base)!.label
  const extras = [...FOOD_GROUPS.filter((g) => isExtra(groups, base, g.value)).map((g) => g.label), ...avoid.map(umbrellaLabel)]
  return (
    <>
      <div className={`group group-search diet${unfolded ? ' group-pad' : ''}`}>
        <Fold id="diet-kost" label="Kost" value={baseLabel} unfolded={unfolded}>
          <div className="diet-options">
            {presets.map((p) => (
              <label key={p.value} className={`diet-option${base === p.value ? ' on' : ''}`}>
                <input type="radio" className="diet-input" name="diet-kost" checked={base === p.value} onChange={() => saveGroups(withDiet(groups, p.value))} />
                <span className="diet-box" aria-hidden="true">{base === p.value && <Check />}</span>
                <span>{p.label}{PRESET_NOTE[p.value] && <small className="row-sub">{PRESET_NOTE[p.value]}</small>}</span>
              </label>
            ))}
          </div>
        </Fold>
        <Fold id="diet-skip" label="Spiser ikke" value={pickedText(extras, 'Intet ekstra')} unfolded={unfolded}>
          <div className="diet-checks">
            {FOOD_GROUPS.map((g) => (
              <DietCheck key={g.value} label={GROUP_BREAKS[g.value] ?? g.label} on={groups.includes(g.value)} onToggle={() => saveGroups(toggleGroup(groups, g.value))}
                coveredBy={coveredBy(base, g.value) ? baseLabel : undefined} defaultOf={optionalIn(base, g.value) ? baseLabel : undefined} />
            ))}
          </div>
          <div className="diet-chips">
            {avoid.map((v) => (
              <Chip key={v} className="exclude small" on onClick={() => toggleAvoid(v)}>{umbrellaLabel(v)}</Chip>
            ))}
            {!searching && (
              <button type="button" className="chip small with-icon" onClick={() => setSearching(true)} disabled={avoid.length >= AVOID_MAX}>
                <Plus />
                Ingrediens
              </button>
            )}
          </div>
          {searching && (
            <IngredientSearch label="Spiser ikke" searchLabel="Søg ingrediens, I ikke spiser" selected={avoid} onToggle={toggleAvoid} max={AVOID_MAX}
              umbrellas fitKeyboard exclude chips={false} autoFocus onClose={() => setSearching(false)} />
          )}
        </Fold>
      </div>
      {(groupsFailed || avoidFailed) && <SaveError />}
    </>
  )
}

export function Allergies({ household, onChange, unfolded }: FieldProps & { unfolded?: boolean }) {
  const [list, save, failed] = useHouseholdField(household, 'allergies', onChange)
  return (
    <>
      <div className={`group diet${unfolded ? ' group-pad' : ''}`}>
        <Fold id="diet-allergies" label="Allergier" value={pickedText(ALLERGIES.filter((a) => list.includes(a.value)).map((a) => a.label), 'Ingen')} unfolded={unfolded}>
          <div className="diet-checks">
            {ALLERGIES.map((a) => (
              <DietCheck key={a.value} label={a.label} on={list.includes(a.value)} onToggle={() => save(toggleAllergy(list, a.value))} />
            ))}
          </div>
        </Fold>
      </div>
      <p className="group-note">Tjek altid varedeklarationen.</p>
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
          <span id="dinner-time-title">Vi spiser kl.</span>
          <select id="dinner-time" className="text-input dinner-time" aria-labelledby="dinner-time-title" value={time} onChange={(e) => save(e.target.value)}>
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
  return (
    <>
      <div className="group-head"><h3>Indkøb</h3></div>
      <div className="group">
        <div className="row switch-line">
          <span>
            <InfoTitle id="frozen" title="Køb fisk på frost" info={FROZEN_FISH} />
          </span>
          <input id="frozen-switch" type="checkbox" role="switch" className="switch" aria-labelledby={infoTitleId('frozen')} checked={on} onChange={(e) => save(e.target.checked)} />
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
      <div className="group-head"><h3>Skjulte retter</h3></div>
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
  const [dragging, setDragging] = useState<{ host: string; level: SourceLevel } | null>(null)
  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])
  if (!sources.length) return null
  const shown = (host: string) => (dragging?.host === host ? dragging.level : levelOf(weights, host))
  const shares = sourceShares(sources, shown)
  return (
    <>
      <div className="group-head"><h3>Opskriftskilder</h3></div>
      <ul className="group sources">
        {sources.map((x) => {
          const level = levelOf(weights, x.host)
          return (
            <li key={x.host} className={`row source-row level-${level}`}>
              <span className="source-name">
                <span>{x.host === OWN_SOURCE ? 'Egne opskrifter' : x.host.split('.').map((part, i) => i ? <Fragment key={i}><wbr />.{part}</Fragment> : part)}</span>
                <small className="row-sub">{shareText(shares.get(x.host) ?? 0)}</small>
              </span>
              <LevelMeter host={x.host} level={level} onChange={(next) => save(withLevel(weights, x.host, next))}
                onDrag={(next) => setDragging(next ? { host: x.host, level: next } : null)} />
            </li>
          )
        })}
      </ul>
      {failed && <SaveError />}
    </>
  )
}

export function shareText(share: number): string {
  if (share <= 0) return 'ingen forslag'
  const percent = Math.round(share * 100)
  return percent < 1 ? 'under 1\u00a0% af forslagene' : `ca. ${percent}\u00a0% af forslagene`
}

const LEVEL_KEYS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }

function LevelMeter({ host, level, onChange, onDrag }: { host: string; level: SourceLevel; onChange: (level: SourceLevel) => void; onDrag: (level: SourceLevel | null) => void }) {
  const [dragged, setDraggedLevel] = useState<SourceLevel | null>(null)
  const setDragged = (next: SourceLevel | null) => {
    setDraggedLevel(next)
    onDrag(next)
  }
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
      aria-label={`Hvor tit ${host === OWN_SOURCE ? 'egne opskrifter' : host} kommer med`}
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
