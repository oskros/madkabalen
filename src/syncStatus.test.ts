import { describe, expect, it } from 'vitest'
import { retryDelay, syncLabel, syncState } from './syncStatus'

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
