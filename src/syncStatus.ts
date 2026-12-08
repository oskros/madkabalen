import { count } from './text'

export type SyncState = 'ok' | 'offline' | 'saving' | 'reconnecting'

export const LATE_MS = 1500

export function syncState({ online, savingLate, reconnectingLate }: { online: boolean; savingLate: boolean; reconnectingLate: boolean }): SyncState {
  if (!online) return 'offline'
  if (savingLate) return 'saving'
  if (reconnectingLate) return 'reconnecting'
  return 'ok'
}

export function syncLabel(state: SyncState, unsent: number): string | null {
  if (state === 'offline') return unsent === 0 ? 'Offline' : `Offline, ${count(unsent, 'ændring venter', 'ændringer venter')}`
  if (state === 'saving') return 'Gemmer…'
  if (state === 'reconnecting') return 'Forbinder igen…'
  return null
}

const RETRIES = [1000, 2000, 5000]
export function retryDelay(attempt: number): number {
  return RETRIES[attempt] ?? 10000
}
