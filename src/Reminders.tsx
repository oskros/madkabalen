import { useEffect, useState } from 'react'
import { SaveError } from './Controls'
import * as api from './api'
import { Collapse } from './Collapse'
import { START_AT, THAW_AT } from '../supabase/functions/send-reminders/reminders'
import { DEFAULT_OFF, disablePush, enablePush, isIphone, mutedReminders, pushState, saveMutedReminders, type ReminderKind, type PushState } from './push'

export const REMINDER_ROWS: { kind: ReminderKind; title: string; info: string }[] = [
  { kind: 'thaw', title: 'Tø op', info: `Fisk fra frost og det, I tager fra fryseren, aftenen før kl. ${THAW_AT / 60}.` },
  { kind: 'prep', title: 'Forberedelse', info: 'Når en ret skal i blød, marinere eller laves i forvejen.' },
  { kind: 'cook', title: 'Start madlavningen', info: 'Ud fra rettens tid og Vi spiser kl.' },
  { kind: 'start', title: 'Madplanen starter', info: `Dagen før kl. ${START_AT / 60}, hvis intet er købt.` },
  { kind: 'plan', title: 'Ændret madplan', info: 'Når en anden gør en madplan klar.' },
  { kind: 'rating', title: 'Bedøm aftensmad', info: 'To timer efter spisetid.' },
  { kind: 'list', title: 'Nye varer', info: 'Når andre tilføjer til fælles lister.' },
  { kind: 'recipe', title: 'Egne opskrifter', info: 'Svar på jeres ønsker.' },
]

/** Only the owner hears about families' requests. */
const OWNER_ROW = { kind: 'owner' as const, title: 'Ønsker fra familier', info: 'Ingredienser, ændringer og gennemgang.' }

export const PUSH_NOTES: Partial<Record<PushState, string>> = {
  install: 'Føj til hjemmeskærm for at få påmindelser.',
  unsupported: 'Browseren kan ikke vise påmindelser.',
  blocked: 'Påmindelser er slået fra i browseren.',
}

export const unblockHint = () => (isIphone() ? 'Åbn Indstillinger › Notifikationer › Madkabalen, og slå dem til.' : 'Tryk på ikonet ved adressen, og tillad notifikationer.')

export function Reminders() {
  const [state, setState] = useState<PushState | null>(null)
  const [muted, setMuted] = useState<ReminderKind[]>(DEFAULT_OFF)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    api.isAdmin().then(setAdmin, () => setAdmin(false))
  }, [])
  const [how, setHow] = useState(false)

  useEffect(() => {
    pushState().then(setState).catch(() => setState('off'))
    mutedReminders().then(setMuted).catch(() => {})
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

  const toggle = async (kind: ReminderKind, on: boolean) => {
    const before = muted
    const next = on ? muted.filter((k) => k !== kind) : [...muted, kind]
    setMuted(next)
    try {
      await saveMutedReminders(next)
      setFailed(false)
    } catch {
      setMuted(before)
      setFailed(true)
    }
  }

  if (state === null) return null
  const on = state === 'on'
  const note = PUSH_NOTES[state]
  return (
    <>
      <div className="group">
        {note ? (
          <div className="row reminder-note">
            <span>
              {note}
              {state === 'blocked' && <button type="button" className="link-btn reminder-how" aria-expanded={how} onClick={() => setHow(!how)}>Sådan slår du dem til</button>}
              {state === 'blocked' && <Collapse open={how}><p className="reminder-help">{unblockHint()}</p></Collapse>}
            </span>
          </div>
        ) : (
          <div className="row switch-line">
            <span className="row-title" id="push-master-title">Påmindelser på denne enhed</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-labelledby="push-master-title"
              checked={on}
              disabled={busy}
              onChange={(e) => act(e.target.checked ? enablePush : async () => (await disablePush(), 'off'))}
            />
          </div>
        )}
        {[...REMINDER_ROWS, ...(admin ? [OWNER_ROW] : [])].map((r) => (
          <div key={r.kind} className="row switch-line">
            <span className="reminder-text">
              <span className="row-title" id={`push-${r.kind}-title`}>{r.title}</span>
              <span className="row-hint" id={`push-${r.kind}-when`}>{r.info}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-labelledby={`push-${r.kind}-title`}
              aria-describedby={`push-${r.kind}-when`}
              checked={on && !muted.includes(r.kind)}
              disabled={!on}
              onChange={(e) => toggle(r.kind, e.target.checked)}
            />
          </div>
        ))}
      </div>
      {failed && <SaveError />}
    </>
  )
}
