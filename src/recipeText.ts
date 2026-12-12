import type { Recipe } from './types'
import { MINUTES_PER_DAY } from './dates'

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

export function ahead(m: number) {
  if (m === 720) return 'Natten over'
  if (m >= MINUTES_PER_DAY) {
    const d = Math.round(m / MINUTES_PER_DAY)
    return d === 1 ? 'Dagen før' : `${d} dage før`
  }
  return `${duration(m)} før`
}

export function startWhen(m: number) {
  const a = ahead(m)
  return a.charAt(0).toLowerCase() + a.slice(1)
}

export function prePrepText(m: number | null | undefined) {
  return m && m > 0 ? `Start ${startWhen(m)}` : null
}
