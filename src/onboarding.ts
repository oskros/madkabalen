import type { Member } from './api'
import type { PushState } from './push'
import { KINDS, type ReminderKind } from '../supabase/functions/send-reminders/reminders'

/** Reminders switched on during setup start with help for cooking; the rest stay off until turned on in Indstillinger. */
export const SETUP_REMINDERS: readonly ReminderKind[] = ['thaw', 'prep', 'cook']
export const SETUP_MUTED: ReminderKind[] = KINDS.filter((k) => !SETUP_REMINDERS.includes(k))

/** `pending` means the device is subscribed but the setup choice of kinds is not stored yet. */
export async function enableSetupReminders(
  enable: () => Promise<PushState>,
  saveMuted: (off: ReminderKind[]) => Promise<void>,
): Promise<{ state: PushState; pending: boolean }> {
  const state = await enable()
  if (state !== 'on') return { state, pending: false }
  try {
    await saveMuted(SETUP_MUTED)
    return { state, pending: false }
  } catch {
    return { state, pending: true }
  }
}

/** Who is being set up: the person who just made the family, or someone who just joined one. */
export type SetupRole = 'creator' | 'joiner'
export type SetupStep = 'kost' | 'allergier' | 'middagstid' | 'oversigt' | 'paamindelser'

/** Creators set the family's food rules. Joiners only look at what the family set. */
export function setupSteps(role: SetupRole, push: boolean): SetupStep[] {
  const own: SetupStep[] = role === 'joiner' ? ['oversigt'] : ['kost', 'allergier', 'middagstid']
  return [...own, ...(push ? ['paamindelser' as const] : [])]
}

/**
 * Whether the signed-in person still has setup ahead, and which. Everyone who was in a family before setup existed is
 * marked as done. The household has no creator column: its creator is its earliest member, as `household_people` says.
 */
export function pendingSetup(done: boolean, people: readonly Pick<Member, 'is_me' | 'is_creator'>[]): SetupRole | null {
  if (done) return null
  return people.some((p) => p.is_me && p.is_creator) ? 'creator' : 'joiner'
}
