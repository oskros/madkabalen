import { useEffect, useState } from 'react'
import { InfoTitle, infoTitleId } from './InfoTitle'
import { startAt, thawAt } from '../supabase/functions/send-reminders/reminders'
import { defaultOff, disablePush, enablePush, pushOff, pushState, savePushOff, type Kind, type PushState } from './push'

const rows: { kind: Kind; title: string; info: string }[] = [
  { kind: 'thaw', title: 'Tø op', info: `Fisk fra frost og kød fra fryseren, aftenen før kl. ${thawAt / 60}.` },
  { kind: 'prep', title: 'Forberedelse', info: 'Når en ret skal i blød, hæve eller marinere.' },
  { kind: 'cook', title: 'Start madlavningen', info: 'Ud fra rettens tid og Vi spiser kl.' },
  { kind: 'start', title: 'Madplanen starter', info: `Dagen før kl. ${startAt / 60}, hvis intet er købt.` },
  { kind: 'plan', title: 'Ændret madplan', info: 'Når en anden gør en madplan klar.' },
  { kind: 'rating', title: 'Bedøm aftensmad', info: 'To timer efter spisetid.' },
  { kind: 'list', title: 'Nye varer', info: 'Når andre tilføjer til fælles lister.' },
]

const notes: Partial<Record<PushState, string>> = {
  install: 'Føj til hjemmeskærm for at få påmindelser.',
  unsupported: 'Browseren kan ikke vise påmindelser.',
  blocked: 'Påmindelser er blokeret i browseren.',
}

export function Reminders() {
  const [state, setState] = useState<PushState | null>(null)
  const [off, setOff] = useState<Kind[]>(defaultOff)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    pushState().then(setState).catch(() => setState('off'))
    pushOff().then(setOff).catch(() => {})
  }, [])

  const act = async (f: () => Promise<PushState>) => {
    setBusy(true)
    setFailed(false)
    try {
      setState(await f())
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (kind: Kind, on: boolean) => {
    const before = off
    const next = on ? off.filter((k) => k !== kind) : [...off, kind]
    setOff(next)
    try {
      await savePushOff(next)
      setFailed(false)
    } catch {
      setOff(before)
      setFailed(true)
    }
  }

  if (state === null) return null
  const on = state === 'on'
  const canSwitch = on || state === 'off'
  return (
    <>
      <div className="group">
        <div className="row switch-line">
          <span className="row-title" id="push-master-title">Påmindelser på denne enhed</span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            aria-labelledby="push-master-title"
            checked={on}
            disabled={busy || !canSwitch}
            onChange={(e) => act(e.target.checked ? enablePush : async () => (await disablePush(), 'off'))}
          />
        </div>
        {notes[state] && <p className="row reminder-note">{notes[state]}</p>}
        {rows.map((r) => (
          <div key={r.kind} className={`row switch-line${on ? '' : ' locked'}`}>
            <span><InfoTitle id={`push-${r.kind}`} title={r.title} info={r.info} /></span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-labelledby={infoTitleId(`push-${r.kind}`)}
              checked={!off.includes(r.kind)}
              disabled={!on}
              onChange={(e) => toggle(r.kind, e.target.checked)}
            />
          </div>
        ))}
      </div>
      {failed && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
    </>
  )
}
