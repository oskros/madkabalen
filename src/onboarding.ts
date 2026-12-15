import type { Member } from './api'
import type { PushState } from './push'
import { KINDS, type ReminderKind } from '../supabase/functions/send-reminders/reminders'

/** Reminders switched on during setup start with help for cooking; the rest stay off until turned on in Indstillinger. */
export const SETUP_REMINDERS: readonly ReminderKind[] = ['thaw', 'prep', 'cook']
/** Answers to what the family or the owner asked about own recipes; setup leaves them on. */
const ANSWERS: readonly ReminderKind[] = ['owner', 'recipe']
export const SETUP_MUTED: ReminderKind[] = KINDS.filter((k) => !SETUP_REMINDERS.includes(k) && !ANSWERS.includes(k))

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
export type SetupStep = 'navn' | 'kost' | 'allergier' | 'middagstid' | 'butik' | 'oversigt' | 'paamindelser'

/** Creators name the family and set its food rules. Joiners only look at what the family set. */
export function setupSteps(role: SetupRole, push: boolean): SetupStep[] {
  const own: SetupStep[] = role === 'joiner' ? ['oversigt'] : ['navn', 'kost', 'allergier', 'middagstid', 'butik']
  return [...own, ...(push ? ['paamindelser' as const] : [])]
}

/** A family that exists already starts past its name: the name step is for making one, or for going back to rename it. */
export function firstStep(steps: readonly SetupStep[], created: boolean): number {
  return created ? Math.max(0, steps.findIndex((s) => s !== 'navn')) : 0
}

/** Næste on the name step makes a family only while there is none; once there is one, it is renamed instead. */
export async function saveFamilyName(
  name: string,
  household: { id: string; name: string } | null,
  create: (name: string) => Promise<void>,
  rename: (id: string, name: string) => Promise<void>,
): Promise<void> {
  if (!household) return create(name)
  if (name !== household.name) await rename(household.id, name)
}

/**
 * Whether the signed-in person still has setup ahead, and which. Everyone who was in a family before setup existed is
 * marked as done. The household has no creator column: its creator is its earliest member, as `household_people` says.
 */
export function pendingSetup(done: boolean, people: readonly Pick<Member, 'is_me' | 'is_creator'>[]): SetupRole | null {
  if (done) return null
  return people.some((p) => p.is_me && p.is_creator) ? 'creator' : 'joiner'
}
