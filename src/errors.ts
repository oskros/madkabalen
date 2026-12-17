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

/** PostgREST and Postgres codes for a function, column or table that is missing, changed or no longer granted. */
const SCHEMA_MISMATCH_CODES = new Set(['PGRST200', 'PGRST202', 'PGRST203', 'PGRST204', 'PGRST205', '42883', '42703', '42P01', '42501'])

/** The error an app older than the database gets. */
export const isSchemaMismatch = (e: unknown) => e instanceof DbError && SCHEMA_MISMATCH_CODES.has(e.code ?? '')

export class TimeLimitError extends Error {}

/** Rejects once `ms` pass, so a request that never answers still ends. */
export function timeLimit<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeLimitError(TIMEOUT_MESSAGE)), ms)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}
