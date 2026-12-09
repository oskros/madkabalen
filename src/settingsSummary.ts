import type { PushState } from './push'
import { presetOf, presets, type FoodGroup } from './diet'
import { count } from './text'
import type { SettingsSection } from './route'
import type { Setting } from '../supabase/functions/chat/context'

export function familySummary(adults: number, childAges: number[], members: number | null): string {
  const people = childAges.length ? `${count(adults, 'voksen', 'voksne')}, ${count(childAges.length, 'barn', 'børn')}` : count(adults, 'voksen', 'voksne')
  return members ? `${people} · ${count(members, 'medlem', 'medlemmer')}` : people
}

export function madplanSummary(groups: readonly FoodGroup[], allergies: readonly string[], dinnerTime: string): string {
  const preset = presetOf(groups)
  const diet = preset ? presets.find((p) => p.value === preset)?.label ?? '' : 'Egen kost'
  return [diet, allergies.length ? count(allergies.length, 'allergi', 'allergier') : null, `kl. ${dinnerTime.slice(0, 5).replace(':', '.')}`]
    .filter(Boolean)
    .join(' · ')
}

const PUSH_SUMMARY: Record<PushState, string> = {
  on: 'Til',
  off: 'Fra',
  blocked: 'Blokeret i browseren',
  install: 'Kræver hjemmeskærm',
  unsupported: 'Virker ikke i browseren',
}

export function remindersSummary(state: PushState | null): string {
  return state ? PUSH_SUMMARY[state] : ''
}


export const settingSection = (field: Setting): SettingsSection => (field === 'adults' || field === 'child_ages' ? 'familie' : 'madplan')
