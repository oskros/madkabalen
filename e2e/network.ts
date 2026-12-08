import type { Page, Request } from '@playwright/test'
import { expect } from './fixtures'

/** Starts counting the page's writes to Supabase; the returned function waits until none is in flight. */
export function trackWrites(page: Page) {
  const pending = new Set<Request>()
  const isWrite = (r: Request) => r.method() !== 'GET' && r.url().includes('.supabase.co/rest/')
  page.on('request', (r) => { if (isWrite(r)) pending.add(r) })
  page.on('requestfinished', (r) => pending.delete(r))
  page.on('requestfailed', (r) => pending.delete(r))
  return () => expect.poll(() => pending.size, { message: 'writes still in flight' }).toBe(0)
}

/** Reloads, trying once more when another navigation aborts the first one. */
export async function reload(page: Page) {
  try {
    await page.reload()
  } catch (e) {
    if (!String(e).includes('ERR_ABORTED')) throw e
    await page.waitForLoadState()
    await page.reload()
  }
}
