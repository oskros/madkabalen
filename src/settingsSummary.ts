import type { PushState } from './push'
import { presetOf, presets, type FoodGroup } from './diet'
import { count, listText } from './text'
import { daysBetween, weekdayName } from './dates'
import { ALLERGY_LABELS, orderedAllergies } from '../supabase/functions/chat/allergies'
import type { PlanSettings } from './types'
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

const ALLERGIES_NAMED = 3

const dayShort = (date: string) => `${weekdayName(date)}.`

/** "tir.-ons." for evenings in a row, "man. og tor." for evenings apart. */
function dayRuns(dates: string[]): string {
  const runs: string[][] = []
  for (const d of dates) {
    const run = runs[runs.length - 1]
    if (run && daysBetween(run[run.length - 1], d) === 1) run.push(d)
    else runs.push([d])
  }
  return listText(runs.map((r) => (r.length === 1 ? dayShort(r[0]) : `${dayShort(r[0])}-${dayShort(r[r.length - 1])}`)))
}

/** The time limits on a plan's evenings: just the minutes when every evening has the same limit, else the minutes per evening. */
export function limitsText(limits: Record<string, number>, dates: readonly string[]): string | null {
  const all = [...dates].sort()
  const limited = all.filter((d) => limits[d] > 0)
  if (!limited.length) return null
  const minutes = [...new Set(limited.map((d) => limits[d]))].sort((a, b) => a - b)
  if (minutes.length === 1 && limited.length === all.length) return `højst ${minutes[0]} min`
  return `højst ${minutes.map((m) => `${m} min ${dayRuns(limited.filter((d) => limits[d] === m))}`).join(', ')}`
}

export function allergiesText(allergies: readonly unknown[]): string | null {
  const named = orderedAllergies(allergies)
  if (!named.length) return null
  return named.length > ALLERGIES_NAMED ? `uden ${named.length} allergener` : `uden ${listText(named.map((a) => ALLERGY_LABELS[a].toLowerCase()))}`
}

/** The household rules a plan follows besides its own settings: time limits and allergies. */
export function planRules(settings: Pick<PlanSettings, 'limits'>, dates: readonly string[], allergies: readonly unknown[]): string {
  return [limitsText(settings.limits ?? {}, dates), allergiesText(allergies)].filter(Boolean).join(' · ')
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
