import type { ImportReview } from './fromPhoto'
import type { PageShot } from './photo'

/**
 * What the check screen needs about a recipe just read from a page, held in memory only until the form for that draft
 * opens. The page photo is never stored: closing the app forgets it, and the draft stays as an ordinary Kladde.
 */
export type ImportSession = { review: ImportReview; page: PageShot; crops: { url: string; blob: Blob }[]; pick: number | null }

const sessions = new Map<string, ImportSession>()

export const keepImport = (id: string, s: ImportSession) => sessions.set(id, s)

export function takeImport(id: string | null | undefined): ImportSession | null {
  if (!id) return null
  const s = sessions.get(id) ?? null
  sessions.delete(id)
  return s
}
