import type { FamilyStats, UserStats } from './api'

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

export type Column<T> = { label: string; value: (row: T) => string | number; total: (rows: T[]) => string | number; num?: boolean }

type NumKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T]

const sum = <T>(rows: T[], key: NumKey<T>) => rows.reduce((n, r) => n + (r[key] as number), 0)
const count = <T>(label: string, key: NumKey<T>): Column<T> => ({ label, value: (r) => r[key] as number, total: (rows) => sum(rows, key), num: true })
const date = <T>(label: string, pick: (row: T) => string | null): Column<T> => ({ label, value: (r) => numericDate(pick(r)), total: () => '' })

export function numericDate(iso: string | null, now = new Date()): string {
  if (!iso) return 'aldrig'
  const d = new Date(iso)
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear() === now.getFullYear() ? '' : d.getFullYear()}`
}

/** A family's numbers repeat on every member's row, so their total counts each family once. */
const perFamily = (label: string, key: 'plans' | 'dinners'): Column<UserStats> => ({
  label,
  value: (r) => (r.family_id ? r[key] : ''),
  total: (rows) => [...new Map(rows.filter((r) => r.family_id).map((r) => [r.family_id, r[key]])).values()].reduce((n, v) => n + v, 0),
  num: true,
})

export const USER_COLUMNS: Column<UserStats>[] = [
  date('Tilmeldt', (r) => r.joined_at),
  date('Logget ind', (r) => r.last_sign_in_at),
  date('Aktiv', (r) => r.last_active_at),
  { label: 'Sat op', value: (r) => (r.onboarded ? 'ja' : 'nej'), total: (rows) => `${rows.filter((r) => r.onboarded).length}/${rows.length}`, num: true },
  count('Bedøm\u00admelser', 'ratings'),
  count('Anmeld\u00adelser', 'comments'),
  count('Sous-beskeder', 'chat_messages'),
  count('Lister', 'lists'),
  count('Varer tilføjet', 'items_added'),
  count('Varer krydset af', 'items_checked'),
  count('Push', 'push_devices'),
]

export const USER_FAMILY_COLUMNS: Column<UserStats>[] = [perFamily('Mad\u00adplaner', 'plans'), perFamily('Middage', 'dinners')]

export const FAMILY_COLUMNS: Column<FamilyStats>[] = [
  date('Oprettet', (r) => r.created_at),
  count('Medlemmer', 'members'),
  { label: 'Sat op', value: (r) => `${r.onboarded}/${r.members}`, total: (rows) => `${sum(rows, 'onboarded')}/${sum(rows, 'members')}`, num: true },
  count('Madplaner', 'plans'),
  count('Gemte', 'saved_plans'),
  count('Slettede', 'trashed_plans'),
  count('Middage', 'dinners'),
  count('Skjulte retter', 'hidden_recipes'),
]
