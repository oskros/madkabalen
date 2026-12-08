import { isNetworkError } from './listSync'

export class DbError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message)
  }
}

export const TIMEOUT_MESSAGE = 'Det tog for lang tid. Prøv igen.'
export const OFFLINE_MESSAGE = 'Ingen forbindelse. Prøv igen.'
export const FAILED_MESSAGE = 'Det gik ikke. Prøv igen.'

export function isTimeout(e: unknown): boolean {
  return e instanceof DbError && (e.code === '57014' || /statement timeout/i.test(e.message))
}

/** What to show for an error: raw database and network messages become Danish, while the app's own messages pass through. */
export function userMessage(e: unknown, online = typeof navigator === 'undefined' || navigator.onLine): string {
  if (isTimeout(e)) return TIMEOUT_MESSAGE
  const message = e instanceof Error ? e.message : String(e)
  if (e instanceof DbError || e instanceof TypeError) return isNetworkError(message, online) ? OFFLINE_MESSAGE : FAILED_MESSAGE
  return message
}
