import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import type { Household } from './api'
import { Allergies, AvoidIngredients, DietSettings, DinnerTime } from './SettingsPage'
import { enableSetupReminders, setupSteps, SETUP_MUTED, SETUP_REMINDERS, type SetupRole, type SetupStep } from './onboarding'
import { enablePush, pushConfigured, pushState, saveMutedReminders, type PushState } from './push'
import { PUSH_NOTES, REMINDER_ROWS, unblockHint } from './Reminders'
import { presetOf, presets, FOOD_GROUPS } from './diet'
import { ALLERGIES, umbrellaLabel } from './allergies'
import { Bell, Check, Clock, Left, Leaf, Info, Right, Plate } from './icons'
import './setup.css'

type Look = { title: string; icon: ComponentType; accent: string }

const LOOKS: Record<SetupStep, Look> = {
  kost: { title: 'Kost', icon: Leaf, accent: 'kale' },
  allergier: { title: 'Allergier', icon: Info, accent: 'beet' },
  middagstid: { title: 'Middagstid', icon: Clock, accent: 'saffron' },
  oversigt: { title: 'Familiens indstillinger', icon: Plate, accent: 'kale' },
  paamindelser: { title: 'Påmindelser', icon: Bell, accent: 'beet' },
}

const clock = (t: string) => t.replace(':', '.')

export function Setup({ household, role, onChange, onDone }: { household: Household; role: SetupRole; onChange: () => void; onDone: () => void }) {
  const steps = setupSteps(role, pushConfigured())
  const [at, setAt] = useState(0)
  const [back, setBack] = useState(false)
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
    setAt(to)
  }
  const next = () => (last ? onDone() : go(at + 1))

  return (
    <main className="app setup">
      <section className={`setup-card accent-${look.accent}`} aria-labelledby="setup-title">
        <header className="setup-head">
          <div className="setup-top">
            {at > 0 && (
              <button type="button" className="setup-back" aria-label="Tilbage til forrige trin" onClick={() => go(at - 1)}>
                <Left />
                <span>Tilbage</span>
              </button>
            )}
            <Progress at={at} total={steps.length} />
          </div>
          <div className="setup-heading">
            <span className="setup-icon" key={step} aria-hidden="true"><Icon /></span>
            <h1 ref={heading} id="setup-title" tabIndex={-1} className="setup-title">{look.title}</h1>
          </div>
        </header>

        <div className={`setup-body${back ? ' from-back' : ''}`} key={step}>
          {step === 'kost' && <DietSettings household={household} onChange={onChange} head={false} />}
          {step === 'allergier' && (
            <>
              <Allergies household={household} onChange={onChange} />
              <AvoidIngredients household={household} onChange={onChange} />
            </>
          )}
          {step === 'middagstid' && <DinnerTime household={household} onChange={onChange} head={false} maxTime={false} />}
          {step === 'oversigt' && <Summary household={household} />}
          {step === 'paamindelser' && <PushAsk onDone={onDone} />}
        </div>

        {step !== 'paamindelser' && (
          <div className="setup-actions">
            <button type="button" className="btn primary setup-next" onClick={next}>
              <span>{last ? 'Færdig' : 'Næste'}</span>
              {last ? <Check /> : <Right />}
            </button>
          </div>
        )}
      </section>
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

function PushAsk({ onDone }: { onDone: () => void }) {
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
      <ul className="group setup-kinds">
        {REMINDER_ROWS.filter((r) => SETUP_REMINDERS.includes(r.kind)).map((r) => <li key={r.kind} className="row">{r.title}</li>)}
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
      <div className="setup-actions">
        {pending ? (
          <>
            <button type="button" className="btn primary setup-next" onClick={retry} disabled={busy}>Prøv igen</button>
            <button type="button" className="btn setup-later" onClick={onDone}>Færdig</button>
          </>
        ) : state === 'off' && !asked ? (
          <>
            <button type="button" className="btn primary setup-next" onClick={turnOn} disabled={busy}>
              <Bell />
              <span>Slå til</span>
            </button>
            <button type="button" className="btn setup-later" onClick={onDone}>Ikke nu</button>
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
