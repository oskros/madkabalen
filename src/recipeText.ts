import type { Recipe } from './types'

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

export function minutes(r: Recipe) {
  return r.active_minutes ? `${r.active_minutes} min` : null
}

export function timeText(r: Recipe) {
  if (!r.active_minutes) return null
  return r.passive_minutes ? `${r.active_minutes} min arbejdstid, ${r.active_minutes + r.passive_minutes} min i alt` : `${r.active_minutes} min arbejdstid`
}

function duration(m: number) {
  if (m < 60) return `${m} min`
  const h = Math.round(m / 30) / 2
  return `${String(h).replace('.', ',')} ${h === 1 ? 'time' : 'timer'}`
}

export const thawText = 'Tø fisken op natten over'

export function ahead(m: number) {
  if (m === 720) return 'Natten over'
  if (m >= 1440) {
    const d = Math.round(m / 1440)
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
