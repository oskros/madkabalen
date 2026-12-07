import { useEffect, useState } from 'react'
import { InfoTitle, infoTitleId } from './InfoTitle'
import { disablePush, enablePush, pushOff, pushState, savePushOff, type Kind, type PushState } from './push'

const rows: { kind: Kind; title: string; info: string }[] = [
  { kind: 'thaw', title: 'Tø fisk op', info: 'Aftenen før kl. 20.' },
  { kind: 'prep', title: 'Forberedelse', info: 'Når en ret skal i blød, hæve eller marinere.' },
  { kind: 'start', title: 'Madplanen starter', info: 'Dagen før kl. 18, hvis intet er købt.' },
  { kind: 'plan', title: 'Ændret madplan', info: 'Når en anden gør en madplan klar.' },
  { kind: 'rating', title: 'Bedøm aftensmad', info: 'To timer efter spisetid.' },
  { kind: 'list', title: 'Nye varer', info: 'Når andre tilføjer til fælles lister.' },
]

const notes: Partial<Record<PushState, string>> = {
  install: 'Føj til hjemmeskærm for at få påmindelser.',
  unsupported: 'Browseren kan ikke vise påmindelser.',
  blocked: 'Påmindelser er blokeret i browseren.',
}

export function Reminders({ frozenFish }: { frozenFish: boolean }) {
  const [state, setState] = useState<PushState | null>(null)
  const [off, setOff] = useState<Kind[]>([])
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
  return (
    <>
      <div className="group">
        {state === 'off' && (
          <button className="row row-action" disabled={busy} onClick={() => act(enablePush)}>Slå påmindelser til</button>
        )}
        {notes[state] && <p className="row reminder-note">{notes[state]}</p>}
        {state === 'on' && (
          <>
            {rows.filter((r) => r.kind !== 'thaw' || frozenFish).map((r) => (
              <label key={r.kind} className="row switch-line" htmlFor={`push-${r.kind}`}>
                <span><InfoTitle id={`push-${r.kind}`} title={r.title} info={r.info} /></span>
                <input
                  id={`push-${r.kind}`}
                  type="checkbox"
                  role="switch"
                  className="switch"
                  aria-labelledby={infoTitleId(`push-${r.kind}`)}
                  checked={!off.includes(r.kind)}
                  onChange={(e) => toggle(r.kind, e.target.checked)}
                />
              </label>
            ))}
            <button className="row row-link danger" disabled={busy} onClick={() => act(async () => (await disablePush(), 'off'))}>
              <span>Slå fra på enheden</span>
            </button>
          </>
        )}
      </div>
      {failed && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
    </>
  )
}
