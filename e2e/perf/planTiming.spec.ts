/**
 * Times Ny madplan in the real app, from tapping Lav madplan to the finished proposal, with every Supabase request in
 * between. One run = one fresh browser context. Results: one JSON per run in PERF_OUT. Run a round with e2e/perf/round.sh.
 */
import { devices, expect, test, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { accounts, signIn } from '../accounts'
import { addDays, copenhagenToday, fillSettings, openCreate, openSettings, pickDates, setLimit, type NewPlan } from '../plans'
import { analyse, type Marks, type Run, type Wire } from './analyse'
import { apiUrl, appUrl, localSession, origin, storageKey, target } from './target'

const THINK_MS = Number(process.env.PERF_THINK_MS ?? 0)
const FIXED_DRAW = Boolean(process.env.PERF_FIXED_DRAW)
/** PERF_VARY=1: run N fills the sheet with VARIANTS[(N - 1) % length] instead of the defaults. */
const VARY = process.env.PERF_VARY === '1'
const VARIANTS: Omit<NewPlan, 'dates' | 'shot'>[] = [
  {},
  { vegDays: 2, pescDays: 1 },
  { include: ['squash'] },
  { include: ['kikærter'], maxMinutes: 30 },
  { veganDays: 1, include: ['spinat'] },
]
const TARGET = target()
const RUNS = Number(process.env.PERF_RUNS ?? 5)
const DAYS = Number(process.env.PERF_DAYS ?? 7)
const PROFILES = (process.env.PERF_PROFILES ?? 'none,fast4g').split(',') as Profile[]
const OUT = process.env.PERF_OUT ?? '/home/oar/madplan-handoff/perf/runs'
const ROUND = process.env.PERF_ROUND ?? new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')
const LIVE_GAP_MS = 60_000
const LIVE_MAX_RUNS = 10
const CPU_SLOWDOWN = Number(process.env.PERF_CPU_SLOWDOWN ?? 1)

type Profile = 'none' | 'fast4g'

/** Chrome DevTools' "Fast 4G" preset (front_end/core/sdk/NetworkManager.ts): 9 Mbit/s down, 1.5 up, 60 ms x 2.75 latency. */
const FAST_4G = { offline: false, latency: 60 * 2.75, downloadThroughput: (9 * 1000 * 1000 / 8) * 0.9, uploadThroughput: (1.5 * 1000 * 1000 / 8) * 0.9 }

const PIXEL = devices['Pixel 7']

declare global {
  interface Window { __perf: { marks: Marks; longtasks: { start: number; duration: number }[] } }
}

async function sessionState() {
  const user = accounts().users.find((u) => u.key === 'e2e-1')!
  if (TARGET === 'local') return JSON.stringify(await localSession(user.id, user.email))
  const { storage } = await signIn('e2e-1')
  const value = storage.get(storageKey('live'))
  if (!value) throw new Error('signIn left no session')
  return value
}

async function freshContext(browser: Browser, session: string): Promise<BrowserContext> {
  return browser.newContext({
    ...PIXEL,
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    serviceWorkers: 'block',
    storageState: { cookies: [], origins: [{ origin: origin(TARGET), localStorage: [{ name: storageKey(TARGET), value: session }] }] },
  })
}

/** Page-side marks on performance.now(): taps, every progress text, the end of the making screen, and long tasks. */
function instrument() {
  const perf = { marks: { stages: [] as { text: string; t: number }[] } as Marks, longtasks: [] as { start: number; duration: number }[] }
  window.__perf = perf
  performance.setResourceTimingBufferSize(5000)
  document.addEventListener('click', (e) => {
    const label = (e.target as Element | null)?.closest('button')?.textContent?.trim() ?? ''
    if (/^Ny madplan/.test(label)) perf.marks.tapNew ??= performance.now()
    if (label === 'Lav madplan') perf.marks.tapMake ??= performance.now()
  }, true)
  let last = ''
  let making = false
  const check = () => {
    const now = performance.now()
    if (perf.marks.tabs === undefined && document.querySelector('nav.tabs')) perf.marks.tabs = now
    const stage = document.querySelector('.making-stage')?.textContent?.trim() ?? ''
    if (stage && stage !== last) perf.marks.stages.push({ text: stage, t: now })
    last = stage
    const isMaking = Boolean(document.querySelector('.making'))
    if (isMaking && !making) perf.marks.makingShown ??= now
    if (!isMaking && making) perf.marks.makingGone = now
    making = isMaking
    const want = Number(document.documentElement.dataset.perfDays || 0)
    if (perf.marks.makingGone !== undefined && perf.marks.dishes === undefined && want
      && document.querySelectorAll('section.plan-group .days > li[data-date] button.dish').length >= want) perf.marks.dishes = now
  }
  new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) perf.longtasks.push({ start: e.startTime, duration: e.duration })
    }).observe({ type: 'longtask', buffered: true })
  } catch {
    // Long tasks are Chromium-only; without them client time is not split further.
  }
}

/** Playwright sees every request with its status and size; its event times can lag the page, so times come from the page. */
function recordWire(page: Page, api: string) {
  const wire: (Wire & { url: string; open: boolean })[] = []
  const pending = new Map<Request, Wire & { url: string; open: boolean }>()
  page.on('request', (r) => {
    if (!r.url().startsWith(api)) return
    const u = new URL(r.url())
    const w = {
      url: r.url(),
      open: true,
      method: r.method(),
      path: u.pathname.replace(/^\/(rest|auth|functions)\/v1/, ''),
      query: u.search.length > 300 ? `${u.search.slice(0, 300)}…` : u.search,
      body: r.postData()?.length ?? 0,
      start: 0,
      end: 0,
      clock: 'playwright' as const,
      waitMs: null,
      protocol: null,
      status: 0,
      bytes: 0,
      decoded: 0,
      failed: null,
      error: null,
    }
    pending.set(r, w)
    wire.push(w)
  })
  page.on('requestfinished', async (r) => {
    const w = pending.get(r)
    if (!w) return
    pending.delete(r)
    const t = r.timing()
    w.start = t.startTime
    w.end = t.startTime + t.responseEnd
    const res = await r.response()
    w.status = res?.status() ?? 0
    const sizes = await r.sizes().catch(() => null)
    w.bytes = sizes ? sizes.responseBodySize + sizes.responseHeadersSize : 0
    const body = await res?.body().catch(() => null)
    w.decoded = body?.length ?? 0
    if (w.status >= 400 && body) w.error = new TextDecoder().decode(body).slice(0, 300)
    w.open = false
  })
  page.on('requestfailed', (r) => {
    const w = pending.get(r)
    if (!w) return
    pending.delete(r)
    const t = r.timing()
    w.start = t.startTime
    w.end = t.responseEnd > 0 ? t.startTime + t.responseEnd : Date.now()
    w.failed = r.failure()?.errorText ?? 'failed'
    w.open = false
  })
  return { wire, idle: () => expect.poll(() => pending.size, { timeout: 60_000 }).toBe(0) }
}

type Entry = { name: string; startTime: number; responseEnd: number; requestStart: number; responseStart: number; nextHopProtocol: string }

/** Puts the page's own Resource Timing on each request, matched by URL in order. */
function pageTimes(wire: (Wire & { url: string; open: boolean })[], entries: Entry[], timeOrigin: number): Wire[] {
  const byUrl = new Map<string, Entry[]>()
  for (const e of [...entries].sort((a, b) => a.startTime - b.startTime)) byUrl.set(e.name, [...(byUrl.get(e.name) ?? []), e])
  return [...wire].sort((a, b) => a.start - b.start).map(({ url, open: _open, ...w }) => {
    const e = w.failed ? undefined : byUrl.get(url)?.shift()
    if (!e) return w
    return {
      ...w,
      start: timeOrigin + e.startTime,
      end: timeOrigin + e.responseEnd,
      clock: 'page' as const,
      waitMs: e.requestStart > 0 && e.responseStart > 0 ? e.responseStart - e.requestStart : null,
      protocol: e.nextHopProtocol || null,
    }
  })
}

/** Waits until no Supabase request has been in flight for `ms`. */
async function quiet(inFlight: () => number, ms = 750) {
  let since = Date.now()
  await expect.poll(() => {
    if (inFlight() > 0) since = Date.now()
    return Date.now() - since >= ms
  }, { timeout: 60_000, intervals: [100] }).toBe(true)
}

/** Deletes the proposal the run made, through Kassér forslaget, so nothing is kept. */
async function discard(page: Page, inFlight: () => number) {
  const button = page.getByRole('button', { name: 'Kassér forslaget' })
  await expect(page.locator('.making')).toHaveCount(0, { timeout: 120_000 }).catch(() => {})
  await quiet(inFlight).catch(() => {})
  if (!(await button.isVisible())) return
  await button.click()
  await page.getByRole('dialog', { name: 'Kassér forslaget?' }).getByRole('button', { name: 'Kassér', exact: true }).click()
  await expect(page.locator('.plan-status')).toHaveCount(0, { timeout: 30_000 })
  await quiet(inFlight)
}

async function oneRun(browser: Browser, session: string, profile: Profile, n: number, cold: boolean): Promise<Run> {
  const context = await freshContext(browser, session)
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.clearBrowserCache')
  if (profile === 'fast4g') await cdp.send('Network.emulateNetworkConditions', FAST_4G)
  if (CPU_SLOWDOWN > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN })
  await page.addInitScript(instrument)
  if (FIXED_DRAW) {
    await fetch(`${apiUrl(TARGET)}/perf/draw/${n}`, { method: 'POST' })
    await page.addInitScript((seed) => {
      crypto.randomUUID = () => seed as `${string}-${string}-${string}-${string}-${string}`
    }, `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`)
  }
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const { wire, idle } = recordWire(page, apiUrl(TARGET))
  const inFlight = () => wire.filter((w) => w.open).length

  const today = copenhagenToday()
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(today, i + 1))
  const openedAt = Date.now()
  await page.goto(appUrl(TARGET))
  await expect(page.locator('nav.tabs')).toBeVisible({ timeout: 60_000 })
  const newPlan = page.getByRole('button', { name: /^Ny madplan( fra .+)?$/ })
  await expect(newPlan.first()).toBeVisible({ timeout: 60_000 })
  await quiet(inFlight)
  const appReadyAt = Date.now()

  await page.evaluate((d) => { document.documentElement.dataset.perfDays = String(d) }, DAYS)
  let measured
  try {
    const sheet = await openCreate(page)
    await pickDates(sheet, dates)
    const variant = VARY ? VARIANTS[(n - 1) % VARIANTS.length] : {}
    const { maxMinutes, ...settings } = variant
    if (maxMinutes !== undefined) for (const d of dates) await setLimit(sheet, d, maxMinutes)
    if (Object.keys(settings).length) {
      await openSettings(sheet)
      await fillSettings(sheet, settings)
    }
    if (THINK_MS) await page.waitForTimeout(THINK_MS)
    await sheet.getByRole('button', { name: 'Lav madplan' }).click()
    await expect(page.locator('.making')).toBeVisible({ timeout: 10_000 }).catch(() => {})
    await expect(page.locator('.making')).toHaveCount(0, { timeout: 120_000 })
    const error = page.locator('p.error')
    await expect(page.locator('.plan-status').or(error).first()).toBeVisible({ timeout: 30_000 })
    const failure = (await error.isVisible()) ? ((await error.textContent()) ?? '').trim() : null
    if (!failure) {
      await expect(page.locator('.plan-status')).toHaveText('Forslag', { timeout: 30_000 })
      await expect(page.locator('section.plan-group .days > li[data-date] button.dish')).toHaveCount(DAYS, { timeout: 30_000 })
    }
    await quiet(inFlight)
    await idle()
    measured = {
      ...(await page.evaluate((api) => ({
        ...window.__perf,
        timeOrigin: performance.timeOrigin,
        entries: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) => e.name.startsWith(api))
          .map((e) => ({ name: e.name, startTime: e.startTime, responseEnd: e.responseEnd, requestStart: e.requestStart, responseStart: e.responseStart, nextHopProtocol: e.nextHopProtocol })),
      }), apiUrl(TARGET))),
      dishes: (await page.locator('section.plan-group .days > li[data-date] button.dish').allTextContents()).map((d) => d.trim()),
      dinnerText: (await page.locator('section.plan-group .days > li[data-date]').allInnerTexts()).map((d) => d.replace(/\s+/g, ' ').trim()),
      toast: await page.locator('.toast').allTextContents(),
      failure,
    }
  } finally {
    await discard(page, inFlight)
    await context.close()
  }

  return analyse({
    target: TARGET,
    profile,
    run: n,
    cold,
    round: ROUND,
    at: new Date(openedAt).toISOString(),
    days: DAYS,
    cpuSlowdown: CPU_SLOWDOWN,
    note: process.env.PERF_NOTE ?? '',
    app: appUrl(TARGET),
    openedAt,
    appReadyAt,
    ...measured,
    wire: pageTimes(wire, measured.entries, measured.timeOrigin),
    errors,
  })
}

test.describe.configure({ mode: 'serial' })

test(`plan timing on ${TARGET}`, async ({ browser }) => {
  const total = RUNS * PROFILES.length
  if (TARGET === 'live' && total > LIVE_MAX_RUNS) throw new Error(`${total} live runs asked for; at most ${LIVE_MAX_RUNS} per round`)
  test.setTimeout(total * (TARGET === 'live' ? LIVE_GAP_MS + 120_000 : 180_000) + 120_000)
  mkdirSync(OUT, { recursive: true })
  const session = await sessionState()
  let lastStart = 0
  for (const profile of PROFILES) {
    for (let n = 1; n <= RUNS; n++) {
      const cold = n === 1 && (TARGET === 'local' || profile === PROFILES[0])
      if (TARGET === 'local' && cold && process.env.PERF_NO_COLD !== '1') execFileSync(fileURLToPath(new URL('local-db.sh', import.meta.url)), ['cold'], { stdio: 'inherit' })
      if (TARGET === 'live' && lastStart) {
        const wait = lastStart + LIVE_GAP_MS - Date.now()
        if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      }
      lastStart = Date.now()
      const run = await oneRun(browser, session, profile, n, cold)
      const file = join(OUT, `${ROUND}-${TARGET}-${profile}-${n}.json`)
      writeFileSync(file, JSON.stringify(run, null, 2))
      console.log(`${TARGET} ${profile} #${n}${cold ? ' (cold)' : ''}: ${run.failure ? `FAILED "${run.failure}" after ` : ''}${run.derived.totalMs} ms, network ${run.derived.networkMs} ms, ${run.derived.requests} requests`)
    }
  }
})
