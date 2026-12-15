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
  date('Ind', 'Logget ind', (r) => r.last_sign_in_at, true),
  date('Aktiv', 'Sidst aktiv', (r) => r.last_active_at),
  onboarded,
  count('Bed', 'Bedømmelser', 'ratings'),
  count('Anm', 'Anmeldelser', 'comments', true),
  count('Sous', 'Sous-beskeder', 'chat_messages'),
  count('Lis', 'Lister', 'lists', true),
  count('Varer', 'Varer tilføjet', 'items_added'),
  count('Af', 'Varer krydset af', 'items_checked'),
  count('Push', 'Push-enheder', 'push_devices', true),
]

export const FAMILY_COLUMNS: Column<FamilyStats>[] = [
  date('Start', 'Oprettet', (r) => r.created_at),
  count('Medl', 'Medlemmer', 'members'),
  count('Op', 'Sat op', 'onboarded'),
  count('Plan', 'Madplaner', 'plans'),
  count('Gemt', 'Gemte madplaner', 'saved_plans', true),
  count('Slet', 'Slettede madplaner', 'trashed_plans', true),
  count('Midd', 'Middage', 'dinners'),
  count('Skjul', 'Skjulte retter', 'hidden_recipes'),
]

/** One family with its members; users without a family share a group with no family row of its own. */
export type Household = { family: FamilyStats | null; members: UserStats[] }

export function households(users: UserStats[], families: FamilyStats[]): Household[] {
  const groups: Household[] = families.map((family) => ({ family, members: users.filter((u) => u.family_id === family.id) }))
  const known = new Set(families.map((f) => f.id))
  const loose = users.filter((u) => !u.family_id || !known.has(u.family_id))
  return loose.length ? [...groups, { family: null, members: loose }] : groups
}

export type GroupColumn = { label: string; title: string; text?: boolean; user: (u: UserStats) => Value; family: (h: Household) => Value; total: (hs: Household[]) => Value; wide?: boolean }

const fromUsers = (c: Column<UserStats>): GroupColumn => ({
  label: c.label, title: c.title, wide: c.wide, text: c.text, user: c.value, family: (h) => c.total(h.members), total: (hs) => c.total(hs.flatMap((h) => h.members)),
})
const familyOnly = (label: string, title: string, key: NumKey<FamilyStats>, wide?: boolean): GroupColumn => ({
  label, title, wide, user: () => '', family: (h) => (h.family ? h.family[key] : ''), total: (hs) => hs.reduce((n, h) => n + (h.family?.[key] ?? 0), 0),
})
const userCol = (label: string, wide?: boolean) => ({ ...USER_COLUMNS.find((c) => c.label === label)!, wide })

export const GROUP_NAME_SPAN = 2

export const GROUP_COLUMNS: GroupColumn[] = [
  fromUsers(userCol('Start')),
  fromUsers(userCol('Aktiv')),
  { ...fromUsers(onboarded), family: (h) => (h.family ? `${h.family.onboarded}/${h.family.members}` : onboarded.total(h.members)) },
  fromUsers(userCol('Bed')),
  fromUsers(userCol('Sous')),
  fromUsers(userCol('Af')),
  familyOnly('Plan', 'Madplaner', 'plans'),
  familyOnly('Midd', 'Middage', 'dinners'),
  fromUsers(userCol('Ind', true)),
  fromUsers(userCol('Anm', true)),
  fromUsers(userCol('Lis', true)),
  fromUsers(userCol('Varer', true)),
  fromUsers(userCol('Push', true)),
  familyOnly('Gemt', 'Gemte madplaner', 'saved_plans', true),
  familyOnly('Slet', 'Slettede madplaner', 'trashed_plans', true),
  familyOnly('Skjul', 'Skjulte retter', 'hidden_recipes', true),
]
