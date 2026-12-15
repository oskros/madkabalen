import type { FamilyStats, UserStats } from './api'

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s.]+$/
const EMAIL_MAX = 254
export const NEVER = '–'

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** Why an email cannot go on the allowlist, or null when it can. */
export function emailProblem(email: string, listed: string[]): string | null {
  const e = normalizeEmail(email)
  if (e.length > EMAIL_MAX || !EMAIL_SHAPE.test(e)) return 'Ugyldig e-mail.'
  if (listed.includes(e)) return 'Står allerede på listen.'
  return null
}

export function compactDate(iso: string | null, now = new Date()): string {
  if (!iso) return NEVER
  const d = new Date(iso)
  const year = d.getFullYear() === now.getFullYear() ? '' : `/${String(d.getFullYear()).slice(2)}`
  return `${d.getDate()}/${d.getMonth() + 1}${year}`
}

export const localPart = (email: string) => email.slice(0, email.indexOf('@'))

type Value = string | number

export type Column<T> = { label: string; title: string; value: (row: T) => Value; total: (rows: T[]) => Value; wide?: boolean; text?: boolean }

type NumKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T]

const sum = <T>(rows: T[], key: NumKey<T>) => rows.reduce((n, r) => n + (r[key] as number), 0)
const count = <T>(label: string, title: string, key: NumKey<T>, wide?: boolean): Column<T> =>
  ({ label, title, value: (r) => r[key] as number, total: (rows) => sum(rows, key), wide })
const latest = (dates: (string | null)[]) => dates.reduce<string | null>((a, b) => (b && (!a || b > a) ? b : a), null)
const date = <T>(label: string, title: string, pick: (row: T) => string | null, wide?: boolean): Column<T> =>
  ({ label, title, value: (r) => compactDate(pick(r)), total: (rows) => compactDate(latest(rows.map(pick))), wide })

const onboarded: Column<UserStats> = { label: 'Op', title: 'Sat op', value: (r) => (r.onboarded ? '✓' : NEVER), total: (rows) => `${rows.filter((r) => r.onboarded).length}/${rows.length}` }

export const USER_COLUMNS: Column<UserStats>[] = [
  { label: 'Familie', title: 'Familie', value: (r) => r.family ?? NEVER, total: (rows) => new Set(rows.map((r) => r.family_id).filter(Boolean)).size, wide: true, text: true },
  date('Start', 'Tilmeldt', (r) => r.joined_at),
  date('Ind', 'Logget ind', (r) => r.last_sign_in_at),
  date('Aktiv', 'Sidst aktiv', (r) => r.last_active_at),
  onboarded,
  count('Bed', 'Bedømmelser', 'ratings'),
  count('Anm', 'Anmeldelser', 'comments'),
  count('Lis', 'Lister', 'lists'),
  count('Sous', 'Sous-beskeder', 'chat_messages'),
  count('Varer', 'Varer tilføjet', 'items_added'),
  count('Af', 'Varer krydset af', 'items_checked'),
  count('Push', 'Push-enheder', 'push_devices', true),
]

export const FAMILY_COLUMNS: Column<FamilyStats>[] = [
  date('Start', 'Oprettet', (r) => r.created_at),
  count('Medl', 'Medlemmer', 'members'),
  count('Op', 'Sat op', 'onboarded'),
  count('Plan', 'Madplaner', 'plans'),
  count('Gemt', 'Gemte madplaner', 'saved_plans'),
  count('Slet', 'Slettede madplaner', 'trashed_plans'),
  count('Midd', 'Middage', 'dinners'),
  count('Skjul', 'Skjulte retter', 'hidden_recipes'),
]
