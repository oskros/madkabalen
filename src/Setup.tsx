import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import * as api from './api'
import type { Household } from './api'
import { Allergies, AvoidIngredients, DietSettings, DinnerTime } from './SettingsPage'
import { firstSetupStep, nextLabel, setupSteps, stepChanged, type SetupRole, type SetupStep } from './onboarding'
import { enablePush, pushConfigured, pushState, type PushState } from './push'
import { PUSH_NOTES, unblockHint } from './Reminders'
import { presetOf, presets, FOOD_GROUPS } from './diet'
import { ALLERGIES, umbrellaLabel } from './allergies'
import { NAME_MAX } from './limits'
import { Bell, Check, Clock, Left, Leaf, House, Info, Right, Plate } from './icons'
import './setup.css'

type Look = { title: string; lead: string; icon: ComponentType; accent: string }

const LOOKS: Record<SetupStep, Look> = {
  familie: { title: 'Familie', lead: 'Navnet ses af alle i familien.', icon: House, accent: 'kale' },
  kost: { title: 'Kost', lead: 'Vælg det, I ikke spiser.', icon: Leaf, accent: 'kale' },
  allergier: { title: 'Allergier', lead: 'Retter med dem foreslås aldrig.', icon: Info, accent: 'beet' },
  middagstid: { title: 'Middagstid', lead: 'Påmindelser regnes ud fra tidspunktet.', icon: Clock, accent: 'saffron' },
  oversigt: { title: 'Familiens indstillinger', lead: 'Kan ændres under Indstillinger.', icon: Plate, accent: 'kale' },
  paamindelser: { title: 'Påmindelser', lead: 'Fx når noget skal tø op, eller maden skal i gang.', icon: Bell, accent: 'beet' },
}

const clock = (t: string) => t.replace(':', '.')

export function Setup({ household, role, onChange, onDone }: { household: Household; role: SetupRole; onChange: () => void; onDone: () => void }) {
  const steps = setupSteps(role, pushConfigured())
  const [at, setAt] = useState(() => firstSetupStep(role))
  const [back, setBack] = useState(false)
  const [entered, setEntered] = useState(household)
  const [familyAllergies] = useState(household.allergies)
  const heading = useRef<HTMLHeadingElement>(null)
  const step = steps[at]
  const last = at === steps.length - 1
  const look = LOOKS[step]
  const Icon = look.icon

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [at])

  const go = (to: number) => {
    setBack(to < at)
    setEntered(household)
    setAt(to)
  }
  const next = () => (last ? onDone() : go(at + 1))
  const canGoBack = at > 0

  return (
    <main className={`app setup accent-${look.accent}`}>
      <header className="setup-hero">
        <div className="setup-top">
          {canGoBack ? (
            <button type="button" className="btn small setup-back" aria-label="Tilbage til forrige trin" onClick={() => go(at - 1)}>
              <Left />
              <span>Tilbage</span>
            </button>
          ) : <span />}
          <Progress at={at} total={steps.length} />
        </div>
        <span className="setup-icon" key={step} aria-hidden="true"><Icon /></span>
        <h1 ref={heading} tabIndex={-1} className="setup-title">{look.title}</h1>
        <p className="setup-lead">{step === 'familie' && role === 'joiner' ? `Du er med i ${household.name}.` : look.lead}</p>
      </header>

      <div className={`setup-body${back ? ' from-back' : ''}`} key={step}>
        {step === 'familie' && role !== 'joiner' && <FamilyName household={household} onChange={onChange} onNext={next} />}
        {step === 'kost' && <DietSettings household={household} onChange={onChange} head={false} />}
        {step === 'allergier' && (
          <>
            <Allergies household={household} onChange={onChange} />
            <AvoidIngredients household={household} onChange={onChange} />
          </>
        )}
        {step === 'middagstid' && <DinnerTime household={household} onChange={onChange} head={false} />}
        {step === 'oversigt' && <Summary household={household} onChange={onChange} keep={familyAllergies} />}
        {step === 'paamindelser' && <PushAsk onDone={onDone} />}
      </div>

      {step !== 'paamindelser' && !(step === 'familie' && role !== 'joiner') && (
        <NextBar label={step === 'familie' ? 'Næste' : nextLabel(stepChanged(step, entered, household), last)} skip={!last && step !== 'familie' && !stepChanged(step, entered, household)} last={last} onNext={next} />
      )}
    </main>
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

function NextBar({ label, skip, last, onNext }: { label: string; skip: boolean; last: boolean; onNext: () => void }) {
  return (
    <div className="setup-actions">
      <button type="button" className={`btn setup-next${skip ? '' : ' primary'}`} onClick={onNext}>
        <span>{label}</span>
        {last ? <Check /> : <Right />}
      </button>
    </div>
  )
}

function FamilyName({ household, onChange, onNext }: { household: Household; onChange: () => void; onNext: () => void }) {
  const [name, setName] = useState(household.name)
  const [failed, setFailed] = useState(false)
  const changed = name.trim() !== '' && name.trim() !== household.name
  return (
    <form
      className="setup-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!changed) return onNext()
        try {
          await api.updateHousehold(household.id, { name: name.trim() })
          onChange()
          onNext()
        } catch {
          setFailed(true)
        }
      }}
    >
      <div className="group group-pad">
        <label className="field-label" htmlFor="setup-name">Familiens navn</label>
        <input id="setup-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} />
      </div>
      {failed && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
      <div className="setup-actions">
        <button type="submit" className={`btn setup-next${changed ? ' primary' : ''}`}>
          <span>{changed ? 'Gem og fortsæt' : 'Næste'}</span>
          <Right />
        </button>
      </div>
    </form>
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

function Summary({ household, onChange, keep }: { household: Household; onChange: () => void; keep: Household['allergies'] }) {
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
      <div className="group-head"><h2 className="setup-sub">Tilføj allergi</h2></div>
      <Allergies household={household} onChange={onChange} keep={keep} />
    </>
  )
}

function PushAsk({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<PushState | null>(null)
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    pushState().then(setState).catch(() => setState('off'))
  }, [])
  if (state === null) return null
  const turnOn = async () => {
    setBusy(true)
    setFailed(false)
    try {
      setState(await enablePush())
      setAsked(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const note = PUSH_NOTES[state]
  const outcome = state === 'on' ? 'Påmindelser er slået til.' : asked && state === 'off' ? 'Ikke slået til. Det kan ændres under Indstillinger.' : null
  return (
    <>
      <ul className="setup-perks">
        <li>Tø op aftenen før</li>
        <li>Start madlavningen</li>
        <li>Bedøm aftensmad</li>
      </ul>
      {outcome && <p className={`setup-outcome${state === 'on' ? ' on' : ''}`} role="status">{state === 'on' && <Check />}{outcome}</p>}
      {note && (
        <div className="group-note setup-note" role="status">
          <p>{note}</p>
          {state === 'blocked' && <p>{unblockHint()}</p>}
        </div>
      )}
      {failed && <p className="group-note" role="alert">Det gik ikke. Prøv igen.</p>}
      <div className="setup-actions">
        {state === 'off' && !asked ? (
          <>
            <button type="button" className="btn setup-later" onClick={onDone}>Ikke nu</button>
            <button type="button" className="btn primary setup-next" onClick={turnOn} disabled={busy}>
              <Bell />
              <span>Slå til</span>
            </button>
          </>
        ) : (
          <button type="button" className="btn primary setup-next" onClick={onDone}>
            <span>Færdig</span>
            <Check />
          </button>
        )}
      </div>
    </>
  )
}
