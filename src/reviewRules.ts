import { copenhagenNow, daysBetween } from './dates'
import { HOUR_MS } from './dates'

export type ReviewRow = {
  rating: number | null
  comment: string | null
  created_at: string
  edited_at: string | null
  deleted: boolean
  name: string
  is_me: boolean
  same_household: boolean
  hidden: boolean
  author: string | null
}

export const COMMENT_MAX = 280
export const PAGE = 5

/** For an hour after posting, a review can be changed without "(redigeret)" and deleted without a trace. */
export const GRACE_MS = HOUR_MS

export function cleanComment(text: string): string | null {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, COMMENT_MAX)
  return t || null
}

export const withinGrace = (createdAt: string, now: Date) => now.getTime() - new Date(createdAt).getTime() < GRACE_MS

export const myReview = (rows: ReviewRow[]) => rows.find((r) => r.is_me && !r.deleted)

/** Everyone's reviews and deletion placeholders except my live review, newest first. */
export function boardRows(rows: ReviewRow[]): ReviewRow[] {
  return rows.filter((r) => !(r.is_me && !r.deleted)).sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export function averageText(rows: ReviewRow[]): string | null {
  const stars = rows.flatMap((r) => (r.deleted || r.rating == null ? [] : [r.rating]))
  if (!stars.length) return null
  const avg = stars.reduce((s, n) => s + n, 0) / stars.length
  return `${avg.toFixed(1).replace('.', ',')} (${stars.length})`
}

const MONTHS_DOT = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']

/** "i dag", "i går", "3. dec." or "3. dec. 2025" */
export function reviewDate(iso: string, now: Date): string {
  const date = copenhagenNow(new Date(iso)).date
  const today = copenhagenNow(now).date
  const ago = daysBetween(date, today)
  if (ago <= 0) return 'i dag'
  if (ago === 1) return 'i går'
  const [y, m, d] = date.split('-').map(Number)
  return `${d}. ${MONTHS_DOT[m - 1]}${y === Number(today.slice(0, 4)) ? '' : ` ${y}`}`
}

export const editNote = (mine: ReviewRow, now: Date) => (withinGrace(mine.created_at, now) ? null : 'Vises som redigeret.')
export const deleteNote = (mine: ReviewRow, now: Date) => (withinGrace(mine.created_at, now) ? null : 'Andre ser “Anmeldelse slettet”.')
