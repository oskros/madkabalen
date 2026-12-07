export type RatingRow = {
  rating: number
  comment: string | null
  updated_at: string
  name: string
  is_me: boolean
  same_household: boolean
}

export const COMMENT_MAX = 280

export function cleanComment(text: string): string | null {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, COMMENT_MAX)
  return t || null
}

export function othersOf(rows: RatingRow[]): RatingRow[] {
  return rows
    .filter((r) => !r.is_me)
    .sort((a, b) => Number(b.same_household) - Number(a.same_household) || b.updated_at.localeCompare(a.updated_at))
}

export function averageText(rows: RatingRow[]): string | null {
  if (!rows.length) return null
  const avg = rows.reduce((s, r) => s + r.rating, 0) / rows.length
  return `${avg.toFixed(1).replace('.', ',')} (${rows.length})`
}

export function shownOthers(rows: RatingRow[]): RatingRow[] {
  return othersOf(rows).filter((r) => r.same_household || r.comment)
}
