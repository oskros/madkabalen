import type { Recipe } from './types'
import { MINUTES_PER_DAY } from './dates'
import { OVERNIGHT_FROM } from '../supabase/functions/send-reminders/reminders'

export function displayName(name: string) {
  return name.replace(/\s*\(\d+(?:\s*-\s*\d+)?\s*pers\.?\)\s*$/i, '')
}

export function safeUrl(url: string | null) {
  try {
    const u = new URL(url ?? '')
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null
  } catch {
    return null
  }
}

export function host(url: string | null) {
  return safeUrl(url)?.hostname.replace(/^www\./, '') ?? null
}

export const roundMinutes = (m: number) => Math.ceil(m / 5) * 5

export const minutesText = (m: number | null | undefined) => (m ? `${roundMinutes(m)} min` : null)

/** Time from starting to cook until dinner is on the table; pre-prep the day before is not part of it. */
export const totalMinutes = (r: Pick<Recipe, 'active_minutes' | 'passive_minutes'>) => r.active_minutes + (r.passive_minutes ?? 0)

/** Marinating or curing for half a day or more is not time spent on the evening, so cards show the work plus that it must rest. */
export const STEEP_MINUTES = 720

export function cardTime(active: number | null | undefined, total: number | null | undefined) {
  if (!active) return minutesText(total)
  return total && total - active >= STEEP_MINUTES ? `${minutesText(active)}, skal trække` : minutesText(total ?? active)
}

export function minutes(r: Pick<Recipe, 'active_minutes' | 'passive_minutes'>) {
  return r.active_minutes ? cardTime(r.active_minutes, totalMinutes(r)) : null
}

export function timeText(r: Recipe) {
  if (!r.active_minutes) return null
  return r.passive_minutes ? `${minutesText(r.active_minutes)} arbejdstid, ${minutesText(r.active_minutes + r.passive_minutes)} i alt` : `${minutesText(r.active_minutes)} arbejdstid`
}

function duration(m: number) {
  if (m < 60) return `${m} min`
  const h = Math.round(m / 30) / 2
  return `${String(h).replace('.', ',')} ${h === 1 ? 'time' : 'timer'}`
}

/**
 * How long before dinner to start: the wait plus the cooking it comes before or after. A wait of 8 hours or more is named by
 * the day, as the reminder then goes out the evening before; a dish made ahead is made the day before, not left overnight.
 */
export function ahead(wait: number, cook = 0, made = false) {
  if (wait >= MINUTES_PER_DAY) {
    const d = Math.round(wait / MINUTES_PER_DAY)
    return d === 1 ? 'Dagen før' : `${d} dage før`
  }
  if (wait >= OVERNIGHT_FROM) return made ? 'Dagen før' : 'Natten over'
  return `${duration(Math.ceil((wait + cook) / 30) * 30)} før`
}

export function startWhen(wait: number, cook = 0, made = false) {
  const a = ahead(wait, cook, made)
  return a.charAt(0).toLowerCase() + a.slice(1)
}

/** A recipe's waits before and after its cooking, and the cooking itself, as one lead time for its card. */
export function leadOf(r: { pre_prep_minutes?: number | null; post_prep_minutes?: number | null; cook: number }) {
  const pre = r.pre_prep_minutes ?? 0
  const post = r.post_prep_minutes ?? 0
  if (pre <= 0 && post <= 0) return null
  return { wait: pre + post, cook: r.cook, made: post > 0 }
}

export function prePrepText(lead: { wait: number; cook: number; made: boolean } | null) {
  return lead ? `Start ${startWhen(lead.wait, lead.cook, lead.made)}` : null
}
