import type { AppTotals, UserStats } from './api'

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s.]+$/
const EMAIL_MAX = 254

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** Why an email cannot go on the allowlist, or null when it can. */
export function emailProblem(email: string, listed: string[]): string | null {
  const e = normalizeEmail(email)
  if (e.length > EMAIL_MAX || !EMAIL_SHAPE.test(e)) return 'Ugyldig e-mail.'
  if (listed.includes(e)) return 'Står allerede på listen.'
  return null
}

export function shortDate(iso: string | null, now = new Date()): string {
  if (!iso) return 'aldrig'
  const d = new Date(iso)
  return d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

export const TOTALS: [keyof AppTotals, string][] = [
  ['users', 'Brugere'],
  ['onboarded', 'Sat op'],
  ['households', 'Familier'],
  ['allowlist', 'Tilladte'],
  ['plans', 'Madplaner'],
  ['saved_plans', 'Gemte'],
  ['trashed_plans', 'Slettede'],
  ['dinners', 'Middage'],
  ['ratings', 'Bedømmelser'],
  ['comments', 'Anmeldelser'],
  ['chat_messages', 'Beskeder'],
  ['sous_requests', 'Sous-kald'],
  ['lists', 'Lister'],
  ['items', 'Varer'],
  ['push_devices', 'Push'],
  ['hidden_recipes', 'Skjulte retter'],
]

export const PERSONAL: [keyof UserStats, string][] = [
  ['ratings', 'Bedømmelser'],
  ['comments', 'Anmeldelser'],
  ['chat_messages', 'Beskeder'],
  ['sous_requests', 'Sous-kald'],
  ['lists', 'Lister'],
  ['items_added', 'Varer tilføjet'],
  ['items_checked', 'Varer krydset af'],
  ['push_devices', 'Push'],
]

export const FAMILY: [keyof UserStats, string][] = [
  ['family_members', 'Medlemmer'],
  ['plans', 'Madplaner'],
  ['saved_plans', 'Gemte'],
  ['dinners', 'Middage'],
  ['hidden_recipes', 'Skjulte retter'],
]
