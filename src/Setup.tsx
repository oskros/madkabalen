import { useEffect, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from 'react'
import * as api from './api'
import type { Household } from './api'
import { userMessage } from './errors'
import { NAME_MAX } from './limits'
import { Allergies, AvoidIngredients, DietSettings, DinnerTime } from './SettingsPage'
import { enableSetupReminders, firstStep, saveFamilyName, setupSteps, SETUP_MUTED, SETUP_REMINDERS, type SetupRole, type SetupStep } from './onboarding'
import { enablePush, pushConfigured, pushState, saveMutedReminders, type PushState } from './push'
import { PUSH_NOTES, REMINDER_ROWS, unblockHint } from './Reminders'
import { presetOf, presets, FOOD_GROUPS } from './diet'
import { ALLERGIES, umbrellaLabel } from './allergies'
import { Bag, Bell, Check, Clock, House, Left, Leaf, Info, Right, Plate } from './icons'
import { StoreChainPicker } from './StoreChainPicker'
import { useStoreChains } from './storeChains'
import './setup.css'

type Look = { title: string; icon: ComponentType; accent: string }

const LOOKS: Record<SetupStep, Look> = {
  navn: { title: 'Familiens navn', icon: House, accent: 'saffron' },
  kost: { title: 'Kost', icon: Leaf, accent: 'kale' },
  allergier: { title: 'Allergier', icon: Info, accent: 'beet' },
  middagstid: { title: 'Middagstid', icon: Clock, accent: 'saffron' },
  butik: { title: 'Hvor handler I?', icon: Bag, accent: 'kale' },
  oversigt: { title: 'Familiens indstillinger', icon: Plate, accent: 'kale' },
  paamindelser: { title: 'Påmindelser', icon: Bell, accent: 'beet' },
}

const clock = (t: string) => t.replace(':', '.')

type SetupProps = {
  household: Household | null
  role: SetupRole
  onChange: () => void
  onDone: () => void
  onCreate?: (name: string) => Promise<void>
  onExit?: () => void
}

export function Setup({ household, role, onChange, onDone, onCreate, onExit }: SetupProps) {
  const steps = setupSteps(role, pushConfigured())
  const [at, setAt] = useState(() => firstStep(steps, household !== null))
  const [back, setBack] = useState(false)
  const [naming, setNaming] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const step = steps[at]
  const last = at === steps.length - 1
  const look = LOOKS[step]
  const Icon = look.icon

  useEffect(() => {
    if (step !== 'navn') heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [step])

  const go = (to: number) => {
    setBack(to < at)
    setAt(to)
  }
  const next = () => (last ? onDone() : go(at + 1))

  return (
    <main className="app setup">
      <section className={`setup-card accent-${look.accent}`} aria-labelledby="setup-title">
        <header className="setup-head setup-band">
          <div className="setup-top">
            {(at > 0 || (!household && onExit)) && (
              <button type="button" className="icon-btn quiet on-color setup-back" aria-label="Tilbage til forrige trin" onClick={() => (at > 0 ? go(at - 1) : onExit?.())}>
                <Left />
              </button>
            )}
            <Progress at={at} total={steps.length} />
          </div>
          <div className="setup-heading">
            <span className="setup-icon" key={step} aria-hidden="true"><Icon /></span>
            <h1 ref={heading} id="setup-title" tabIndex={-1} className="setup-title">{look.title}</h1>
          </div>
        </header>

        {step === 'paamindelser' ? <PushAsk onDone={onDone} back={back} /> : <div className={`setup-body${back ? ' from-back' : ''}`} key={step}>
          {step === 'navn' && <NameStep household={household} onCreate={onCreate} onChange={onChange} onNext={next} onBusy={setNaming} />}
          {household && step === 'kost' && <DietSettings household={household} onChange={onChange} head={false} />}
          {household && step === 'allergier' && (
            <>
              <Allergies household={household} onChange={onChange} />
              <AvoidIngredients household={household} onChange={onChange} />
            </>
          )}
          {household && step === 'middagstid' && <DinnerTime household={household} onChange={onChange} head={false} maxTime={false} />}
          {household && step === 'butik' && <ChainStep household={household} onChange={onChange} />}
          {household && step === 'oversigt' && <Summary household={household} />}
        </div>}

        {step !== 'paamindelser' && (
          <div className="setup-actions">
            {step === 'navn' ? (
              <button className="btn large primary setup-next" type="submit" form={NAME_FORM} disabled={naming}>
                <span>Næste</span>
                <Right />
              </button>
            ) : (
              <button type="button" className="btn large primary setup-next" onClick={next}>
                <span>{last ? 'Færdig' : 'Næste'}</span>
                {last ? <Check /> : <Right />}
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  )
}

const NAME_FORM = 'setup-name-form'

function NameStep({ household, onCreate, onChange, onNext, onBusy: setBusy }: {
  household: Household | null; onCreate?: (name: string) => Promise<void>; onChange: () => void; onNext: () => void; onBusy: (busy: boolean) => void
}) {
  const [name, setName] = useState(household?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const sending = useRef(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending.current) return
    const value = name.trim()
    if (!value) return setError('Skriv et navn.')
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      await saveFamilyName(value, household, (n) => onCreate?.(n) ?? Promise.resolve(), async (id, n) => {
        await api.updateHousehold(id, { name: n })
        onChange()
      })
      if (household) onNext()
    } catch (err) {
      console.error(err)
      sending.current = false
      setBusy(false)
      setError(userMessage(err))
    }
  }
  return (
    <form id={NAME_FORM} className="setup-form setup-name" onSubmit={submit} noValidate>
      <label className="field-label" htmlFor="family-name">Navn</label>
      <input
        id="family-name"
        type="search"
        aria-labelledby="setup-title"
        className="text-input"
        placeholder="Fx Rosendal"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setError(null)
        }}
        onKeyDown={(e) => e.key === 'Escape' && e.preventDefault()}
        maxLength={NAME_MAX}
        required
        autoFocus
        autoComplete="off"
        enterKeyHint="next"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'name-error' : undefined}
      />
      {error && <p className="error start-error" id="name-error" role="alert">{error}</p>}
    </form>
  )
}

/** What a new family goes through before its first plan. */
export function SetupPreview() {
  return (
    <ol className="setup-preview">
      {setupSteps('creator', pushConfigured()).map((s) => {
        const Icon = LOOKS[s].icon
        return <li key={s}><span className="setup-preview-icon" aria-hidden="true"><Icon /></span>{LOOKS[s].title}</li>
      })}
    </ol>
  )
}

function Progress({ at, total }: { at: number; total: number }) {
  return (
    <div className="setup-progress">
      <span className="setup-dots" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < at ? 'done' : i === at ? 'now' : undefined} />)}
      </span>
      <span className="setup-count">{at + 1} af {total}</span>
    </div>
  )
}

function ChainStep({ household, onChange }: { household: Household; onChange: () => void }) {
  const chains = useStoreChains()
  return (
    <>
      <div className="group group-pad">
        <StoreChainPicker household={household} chains={chains} label="Butikskæde" none="Ved ikke" onChange={onChange} />
      </div>
      <p className="group-note">Indkøbslisten følger butikkens rækkefølge.</p>
    </>
  )
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row setup-fact">
      <span className="setup-fact-label">{label}</span>
      <span className="setup-fact-value">{children}</span>
    </div>
  )
}

function Summary({ household }: { household: Household }) {
  const preset = presetOf(household.avoid_groups)
  const skipped = FOOD_GROUPS.filter((g) => household.avoid_groups.includes(g.value)).map((g) => g.label)
  const diet = preset ? presets.find((p) => p.value === preset)?.label : `Spiser ikke ${skipped.join(', ').toLowerCase()}`
  const allergies = ALLERGIES.filter((a) => household.allergies.includes(a.value)).map((a) => a.label)
  return (
    <>
      <div className="group setup-facts">
        <SummaryRow label="Kost">{diet}</SummaryRow>
        <SummaryRow label="Allergier">{allergies.length ? allergies.join(', ') : 'Ingen'}</SummaryRow>
        <SummaryRow label="Ekskluderet">{household.avoid.length ? household.avoid.map(umbrellaLabel).join(', ') : 'Intet'}</SummaryRow>
        <SummaryRow label="Vi spiser kl.">{clock(household.dinner_time)}</SummaryRow>
      </div>
      <p className="group-note">Kan ændres under Indstillinger.</p>
    </>
  )
}

function PushAsk({ onDone, back }: { onDone: () => void; back: boolean }) {
  const [state, setState] = useState<PushState | null>(null)
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    pushState().then(setState).catch(() => setState('off'))
  }, [])
  if (state === null) return null
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try {
      await f()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const turnOn = () => run(async () => {
    const result = await enableSetupReminders(enablePush, saveMutedReminders)
    setState(result.state)
    setPending(result.pending)
    setAsked(true)
  })
  const retry = () => run(async () => {
    await saveMutedReminders(SETUP_MUTED)
    setPending(false)
  })
  const note = PUSH_NOTES[state]
  const outcome = state === 'on' && !pending ? 'Påmindelser er slået til.' : asked && state === 'off' ? 'Ikke slået til. Det kan ændres under Indstillinger.' : null
  return (
    <>
      <div className={`setup-body${back ? ' from-back' : ''}`}>
      <ul className="group setup-kinds">
        {REMINDER_ROWS.filter((r) => SETUP_REMINDERS.includes(r.kind)).map((r) => <li key={r.kind} className="row"><strong>{r.title}</strong><span>{r.info}</span></li>)}
      </ul>
      <p className="group-note">Flere påmindelser under Indstillinger.</p>
      {outcome && <p className={`setup-outcome${state === 'on' ? ' on' : ''}`} role="status">{state === 'on' && <Check />}{outcome}</p>}
      {note && (
        <div className="group-note setup-note" role="status">
          <p>{note}</p>
          {state === 'blocked' && <p>{unblockHint()}</p>}
        </div>
      )}
      {(failed || pending) && <p className="group-note setup-alert" role="alert">{pending ? 'Valget blev ikke gemt. Prøv igen.' : 'Det gik ikke. Prøv igen.'}</p>}
      </div>
      <div className="setup-actions">
        {pending ? (
          <>
            <button type="button" className="btn large primary setup-next" onClick={retry} disabled={busy}>Prøv igen</button>
            <button type="button" className="btn large ghost setup-later" onClick={onDone}>Færdig</button>
          </>
        ) : state === 'off' && !asked ? (
          <>
            <button type="button" className="btn large primary setup-next" onClick={turnOn} disabled={busy}>
              <Bell />
              <span>Slå påmindelser til</span>
            </button>
            <button type="button" className="btn large ghost setup-later" onClick={onDone}>Spring over</button>
          </>
        ) : (
          <button type="button" className="btn large primary setup-next" onClick={onDone}>
            <span>Færdig</span>
            <Check />
          </button>
        )}
      </div>
    </>
  )
}
