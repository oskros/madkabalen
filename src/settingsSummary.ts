import type { PushState } from './push'
import { FOOD_GROUPS, presetOf, presets, type FoodGroup } from './diet'
import { umbrellaLabel } from './allergies'
import { count, listText } from './text'
import { daysBetween, weekdayName } from './dates'
import type { SettingsSection } from './route'
import type { Setting } from '../supabase/functions/chat/context'

export function familySummary(adults: number, childAges: number[], members: number | null): string {
  const people = childAges.length ? `${count(adults, 'voksen', 'voksne')}, ${count(childAges.length, 'barn', 'børn')}` : count(adults, 'voksen', 'voksne')
  return members ? `${people} · ${count(members, 'medlem', 'medlemmer')}` : people
}

export function madplanSummary(groups: readonly FoodGroup[], allergies: readonly string[], dinnerTime: string): string {
  const preset = presetOf(groups)
  const diet = preset === 'all' ? 'Spiser alt' : preset ? presets.find((p) => p.value === preset)?.label ?? '' : 'Egen kost'
  return [diet, allergies.length ? count(allergies.length, 'allergi', 'allergier') : null, `kl. ${dinnerTime.slice(0, 5).replace(':', '.')}`]
    .filter(Boolean)
    .join(' · ')
}

/** What Spiser ikke holds: the preset's name when one fits, else the groups, then the ingredients. */
export function eatsNotText(groups: readonly FoodGroup[], avoid: readonly string[]): string {
  const preset = presetOf(groups)
  const diet = preset === 'all' ? [] : preset ? [presets.find((p) => p.value === preset)!.label] : FOOD_GROUPS.filter((g) => groups.includes(g.value)).map((g) => g.label)
  const parts = [...diet, ...avoid.map(umbrellaLabel)]
  return parts.length ? parts.map((p, i) => (i ? p.toLowerCase() : p)).join(', ') : 'Intet'
}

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

const PUSH_SUMMARY: Record<PushState, string> = {
  on: 'Slået til',
  off: 'Slået fra',
  blocked: 'Slået fra i browseren',
  install: 'Kræver hjemmeskærm',
  unsupported: 'Virker ikke i browseren',
}

export function remindersSummary(state: PushState | null): string {
  return state ? PUSH_SUMMARY[state] : ''
}


export const settingSection = (field: Setting): SettingsSection => (field === 'adults' || field === 'child_ages' ? 'familie' : 'madplan')
