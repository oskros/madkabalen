import type { Member } from './api'

/** Who is being set up: the person who just made the family, or someone who just joined one. */
export type SetupRole = 'creator' | 'joiner'
export type SetupStep = 'familie' | 'kost' | 'allergier' | 'middagstid' | 'oversigt' | 'paamindelser'

/** The creator's flow counts the family step so progress shows it as done. Joiners only look at what the family set. */
export function setupSteps(role: SetupRole, push: boolean): SetupStep[] {
  const own: SetupStep[] = role === 'joiner' ? ['oversigt'] : ['familie', 'kost', 'allergier', 'middagstid']
  return [...own, ...(push ? ['paamindelser' as const] : [])]
}

/** The family step is done when the creator's flow opens; it is only there to go back to. */
export const firstSetupStep = (role: SetupRole): number => (role === 'creator' ? 1 : 0)

/**
 * Whether the signed-in person still has setup ahead, and which. Everyone who was in a family before setup existed is
 * marked as done. The household has no creator column: its creator is its earliest member, as `household_people` says.
 */
export function pendingSetup(done: boolean, people: readonly Pick<Member, 'is_me' | 'is_creator'>[]): SetupRole | null {
  if (done) return null
  return people.some((p) => p.is_me && p.is_creator) ? 'creator' : 'joiner'
}

type Field = 'name' | 'avoid_groups' | 'allergies' | 'avoid' | 'dinner_time'

const STEP_FIELDS: Record<SetupStep, Field[]> = {
  familie: ['name'],
  kost: ['avoid_groups'],
  allergier: ['allergies', 'avoid'],
  middagstid: ['dinner_time'],
  oversigt: [],
  paamindelser: [],
}

export function stepChanged(step: SetupStep, before: Record<Field, unknown>, now: Record<Field, unknown>): boolean {
  return STEP_FIELDS[step].some((k) => JSON.stringify(before[k]) !== JSON.stringify(now[k]))
}

/** Settings save on every tap, so moving on without a change is skipping. Steps with nothing to set just go on. */
export function nextAction(step: SetupStep, changed: boolean, last: boolean): { label: string; skip: boolean } {
  if (last) return { label: 'Færdig', skip: false }
  const skip = !changed && step !== 'familie' && STEP_FIELDS[step].length > 0
  return { label: skip ? 'Spring over' : 'Næste', skip }
}
