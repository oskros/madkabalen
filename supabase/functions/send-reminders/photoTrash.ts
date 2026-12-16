import type { Db } from './send.ts'

export const PHOTO_BUCKET = 'recipe-photos'
const PHOTO_BATCH = 100

/** Removes the photos of deleted own recipes through the Storage API. A failure leaves them queued for the next run. */
export async function clearPhotoTrash(db: Db, remove: (paths: string[]) => Promise<void>): Promise<{ photos: number }> {
  try {
    const paths = ((await db.rpc('photo_trash_take', { p_limit: PHOTO_BATCH })) as string[] | null) ?? []
    if (!paths.length) return { photos: 0 }
    await remove(paths)
    await db.rpc('photo_trash_done', { p_paths: paths })
    return { photos: paths.length }
  } catch (e) {
    console.error('photo trash failed', e instanceof Error ? e.message : typeof e)
    return { photos: 0 }
  }
}
