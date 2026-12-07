import { count } from './text'

export type SyncState = 'ok' | 'offline' | 'saving' | 'reconnecting'

export const lateMs = 1500

export function syncState({ online, savingLate, reconnectingLate }: { online: boolean; savingLate: boolean; reconnectingLate: boolean }): SyncState {
  if (!online) return 'offline'
  if (savingLate) return 'saving'
  if (reconnectingLate) return 'reconnecting'
  return 'ok'
}

export function syncLabel(state: SyncState, waiting: number): string | null {
  if (state === 'offline') return waiting === 0 ? 'Offline' : `Offline, ${count(waiting, 'ændring venter', 'ændringer venter')}`
  if (state === 'saving') return 'Gemmer…'
  if (state === 'reconnecting') return 'Forbinder igen…'
  return null
}

const retries = [1000, 2000, 5000]
export function retryDelay(attempt: number): number {
  return retries[attempt] ?? 10000
}

export const pullMax = 110
export const pullThreshold = 64
export const pullSlop = 10

export function pullOffset(dy: number): number {
  return dy <= 0 ? 0 : Math.min(pullMax, dy * 0.5)
}

export function pullReady(offset: number): boolean {
  return offset >= pullThreshold
}

export function pullDirection(dx: number, dy: number): 'pull' | 'other' | null {
  if (Math.abs(dx) < pullSlop && Math.abs(dy) < pullSlop) return null
  return dy > Math.abs(dx) ? 'pull' : 'other'
}
