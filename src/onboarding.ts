import type { Household } from './api'
import { DINNER_DEFAULT } from '../supabase/functions/chat/context'

/** Who is being set up: the person who just made the family, someone who just joined one, or a member of a family from before setup existed. */
export type SetupRole = 'creator' | 'joiner' | 'existing'
export type SetupStep = 'familie' | 'kost' | 'allergier' | 'middagstid' | 'oversigt' | 'paamindelser'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

/** The whole flow, family step included, so progress counts it. Joiners only look at what the family set; the family's settings stay with whoever made them. */
export function setupSteps(role: SetupRole, push: boolean): SetupStep[] {
  const own: SetupStep[] = role === 'joiner' ? ['oversigt'] : ['kost', 'allergier', 'middagstid']
  return [...(role === 'existing' ? [] : ['familie' as const]), ...own, ...(push ? ['paamindelser' as const] : [])]
}

/** The family step is already done when the flow opens, except for existing families, who never see it. */
export const firstSetupStep = (role: SetupRole): number => (role === 'existing' ? 0 : 1)

type MadplanSettings = Pick<Household, 'avoid_groups' | 'avoid' | 'allergies' | 'dinner_time' | 'max_minutes' | 'frozen_fish' | 'source_weights'>

/** Every Madplan setting still holds the value a new family starts with. Who eats and the shop order do not count. */
export function settingsEmpty(h: MadplanSettings): boolean {
  return !h.avoid_groups.length && !h.avoid.length && !h.allergies.length && h.dinner_time === DINNER_DEFAULT
    && h.max_minutes === null && !h.frozen_fish && !Object.keys(h.source_weights).length
}

export const onboardedKey = (userId: string) => `madplan-onboarded:${userId}`

export function setupSeen(storage: Pick<Storage, 'getItem'>, userId: string): boolean {
  try {
    return storage.getItem(onboardedKey(userId)) !== null
  } catch {
    return true
  }
}

export function markSetupSeen(storage: Pick<Storage, 'setItem'>, userId: string) {
  try {
    storage.setItem(onboardedKey(userId), new Date().toISOString())
  } catch {
    return
  }
}

/** Members of families from before setup existed get it once, and only while the family has set nothing. */
export const existingSetup = (h: MadplanSettings, seen: boolean): SetupRole | null => (!seen && settingsEmpty(h) ? 'existing' : null)

const STEP_FIELDS: Record<SetupStep, (keyof Household)[]> = {
  familie: ['name'],
  kost: ['avoid_groups'],
  allergier: ['allergies', 'avoid'],
  middagstid: ['dinner_time', 'max_minutes'],
  oversigt: ['allergies'],
  paamindelser: [],
}

export function stepChanged(step: SetupStep, before: Household, now: Household): boolean {
  return STEP_FIELDS[step].some((k) => JSON.stringify(before[k]) !== JSON.stringify(now[k]))
}

/** Settings save on every tap, so moving on without a change is skipping. */
export const nextLabel = (changed: boolean, last: boolean): string => (last ? 'Færdig' : changed ? 'Næste' : 'Spring over')
