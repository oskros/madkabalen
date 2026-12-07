import { describe, expect, it } from 'vitest'
import { pullDirection, pullMax, pullOffset, pullReady, pullThreshold, retryDelay, syncLabel, syncState } from './syncStatus'

describe('sync status', () => {
  it('is silent when online, saved and connected', () => {
    expect(syncState({ online: true, savingLate: false, reconnectingLate: false })).toBe('ok')
    expect(syncLabel('ok', 0)).toBeNull()
  })

  it('puts offline before slow saves and reconnecting', () => {
    expect(syncState({ online: false, savingLate: true, reconnectingLate: true })).toBe('offline')
    expect(syncState({ online: true, savingLate: true, reconnectingLate: true })).toBe('saving')
    expect(syncState({ online: true, savingLate: false, reconnectingLate: true })).toBe('reconnecting')
  })

  it('counts waiting changes in Danish, singular and plural', () => {
    expect(syncLabel('offline', 0)).toBe('Offline')
    expect(syncLabel('offline', 1)).toBe('Offline, 1 ændring venter')
    expect(syncLabel('offline', 2)).toBe('Offline, 2 ændringer venter')
    expect(syncLabel('saving', 3)).toBe('Gemmer…')
    expect(syncLabel('reconnecting', 0)).toBe('Forbinder igen…')
  })

  it('backs off resubscribing, then holds at 10 s', () => {
    expect([0, 1, 2, 3, 9].map(retryDelay)).toEqual([1000, 2000, 5000, 10000, 10000])
  })
})

describe('pull to refresh', () => {
  it('follows the finger at half speed up to a cap', () => {
    expect(pullOffset(-20)).toBe(0)
    expect(pullOffset(40)).toBe(20)
    expect(pullOffset(1000)).toBe(pullMax)
  })

  it('fires only past the threshold', () => {
    expect(pullReady(pullOffset(pullThreshold * 2 - 2))).toBe(false)
    expect(pullReady(pullOffset(pullThreshold * 2))).toBe(true)
  })

  it('waits for a clear direction and only pulls straight down', () => {
    expect(pullDirection(3, 5)).toBeNull()
    expect(pullDirection(2, 30)).toBe('pull')
    expect(pullDirection(30, 20)).toBe('other')
    expect(pullDirection(0, -30)).toBe('other')
  })
})
