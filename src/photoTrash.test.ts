import { describe, expect, it, vi } from 'vitest'
import { clearPhotoTrash } from '../supabase/functions/send-reminders/photoTrash'
import type { Db } from '../supabase/functions/send-reminders/send'

function db(queued: string[] | null) {
  const calls: [string, unknown][] = []
  const fake: Db = {
    rpc: async (fn, args) => {
      calls.push([fn, args])
      return fn === 'photo_trash_take' ? queued : null
    },
  }
  return { fake, calls }
}

describe('clearPhotoTrash', () => {
  it('removes the queued photos through Storage, then clears them', async () => {
    const { fake, calls } = db(['h1/u-a', 'h1/u-b'])
    const remove = vi.fn(async () => {})
    expect(await clearPhotoTrash(fake, remove)).toEqual({ photos: 2 })
    expect(remove).toHaveBeenCalledWith(['h1/u-a', 'h1/u-b'])
    expect(calls).toEqual([['photo_trash_take', { p_limit: 100 }], ['photo_trash_done', { p_paths: ['h1/u-a', 'h1/u-b'] }]])
  })

  it('does nothing when the queue is empty', async () => {
    const { fake, calls } = db([])
    const remove = vi.fn(async () => {})
    expect(await clearPhotoTrash(fake, remove)).toEqual({ photos: 0 })
    expect(remove).not.toHaveBeenCalled()
    expect(calls).toHaveLength(1)
  })

  it('keeps the queue when Storage fails, and never throws into the reminders run', async () => {
    const { fake, calls } = db(['h1/u-a'])
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await clearPhotoTrash(fake, async () => { throw new Error('storage down') })).toEqual({ photos: 0 })
    expect(calls.map(([fn]) => fn)).toEqual(['photo_trash_take'])
    expect(error).toHaveBeenCalledWith('photo trash failed', 'storage down')
    error.mockRestore()
  })
})
