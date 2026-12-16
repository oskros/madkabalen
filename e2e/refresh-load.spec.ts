import type { BrowserContext, CDPSession, Page } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { authFile, OUTPUT_DIR } from './env'
import { expect, test } from './fixtures'

const RUNS = Number(process.env.REFRESH_RUNS ?? 3)
const NETWORKS = {
  '4g': { offline: false, latency: 165, downloadThroughput: (9_000_000 * 0.9) / 8, uploadThroughput: (1_500_000 * 0.9) / 8 },
  '3g': { offline: false, latency: 562.5, downloadThroughput: (1_600_000 * 0.9) / 8, uploadThroughput: (750_000 * 0.9) / 8 },
} as const
type Net = keyof typeof NETWORKS

type Req = { id: string; url: string; method: string; type: string; start: number; end?: number; bytes?: number; fromSW?: boolean; fromCache?: boolean; status?: number; initiator?: string }

declare global {
  interface Window { __marks: Record<string, number> }
}

function recorder(cdp: CDPSession) {
  const reqs = new Map<string, Req>()
  cdp.on('Network.requestWillBeSent', (e) => {
    if (e.request.url.startsWith('data:')) return
    reqs.set(e.requestId, { id: e.requestId, url: e.request.url, method: e.request.method, type: e.type ?? '', start: e.timestamp, initiator: e.initiator?.type })
  })
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId)
    if (!r) return
    r.status = e.response.status
    r.fromSW = e.response.fromServiceWorker
    r.fromCache = e.response.fromDiskCache || e.response.fromPrefetchCache
  })
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId)
    if (!r) return
    r.end = e.timestamp
    r.bytes = e.encodedDataLength
  })
  cdp.on('Network.loadingFailed', (e) => {
    const r = reqs.get(e.requestId)
    if (r) r.end = e.timestamp
  })
  return {
    clear: () => reqs.clear(),
    list: () => [...reqs.values()],
  }
}

const MARKS = () => {
  window.__marks = {}
  const seen = (key: string, hit: boolean) => { if (hit && !(key in window.__marks)) window.__marks[key] = performance.now() }
  new MutationObserver(() => {
    seen('root', Boolean(document.querySelector('#root > *')))
    seen('tabs', Boolean(document.querySelector('nav.tabs')))
    seen('firstCard', Boolean(document.querySelector('.recipe-card')))
    seen('shelves', Boolean(document.querySelector('.shelves .recipe-card')))
    seen('grid', Boolean(document.querySelector('.recipe-grid .recipe-card')))
    seen('settled', Boolean(document.querySelector('.recipe-grid .recipe-card')) && !document.querySelector('.shelf-skel, .skel-card'))
  }).observe(document, { childList: true, subtree: true })
}

async function settle(page: Page) {
  const done = page.locator('.recipe-grid .recipe-card, .explore-results > .error').first()
  await expect(done).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('.shelf-skel, .skel-card')).toHaveCount(0, { timeout: 60_000 }).catch(() => {})
  await page.waitForTimeout(1500)
  return page.locator('.explore-results > .error').textContent({ timeout: 100 }).catch(() => null)
}

function waterfall(reqs: Req[], t0: number) {
  return reqs
    .filter((r) => !r.url.includes('/realtime/'))
    .sort((a, b) => a.start - b.start)
    .map((r) => {
      const u = new URL(r.url)
      const path = u.hostname.endsWith('supabase.co') ? `${u.pathname.replace('/rest/v1/', 'rest:')}${u.search ? `?${decodeURIComponent(u.search).slice(1, 90)}` : ''}` : u.pathname
      return {
        path,
        method: r.method,
        start: Math.round((r.start - t0) * 1000),
        end: r.end ? Math.round((r.end - t0) * 1000) : null,
        ms: r.end ? Math.round((r.end - r.start) * 1000) : null,
        kb: r.bytes !== undefined ? Math.round(r.bytes / 102.4) / 10 : null,
        sw: r.fromSW || undefined,
        cache: r.fromCache || undefined,
        status: r.status,
      }
    })
}

async function newPhone(browser: import('@playwright/test').Browser, use: import('@playwright/test').TestInfo['project']['use']) {
  return browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    deviceScaleFactor: use.deviceScaleFactor,
    colorScheme: use.colorScheme,
    locale: use.locale,
    timezoneId: use.timezoneId,
    storageState: authFile('e2e-1'),
    serviceWorkers: 'allow',
  })
}

async function throttle(cdp: CDPSession, net: Net) {
  await cdp.send('Network.emulateNetworkConditions', NETWORKS[net])
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
}

async function scriptMs(cdp: CDPSession) {
  const { metrics } = await cdp.send('Performance.getMetrics')
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]))
  return { script: Math.round(m.ScriptDuration * 1000), task: Math.round(m.TaskDuration * 1000), layout: Math.round(m.LayoutDuration * 1000) }
}

async function open(context: BrowserContext) {
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Performance.enable')
  await page.addInitScript(MARKS)
  await page.addInitScript(() => {
    if (!location.hash) history.replaceState(null, '', `${location.pathname}#opskrifter`)
  })
  return { page, cdp, rec: recorder(cdp) }
}

async function expireToken(page: Page) {
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) {
      if (!/^sb-.*-auth-token$/.test(k)) continue
      const s = JSON.parse(localStorage.getItem(k)!)
      s.expires_at = Math.floor(Date.now() / 1000) - 60
      localStorage.setItem(k, JSON.stringify(s))
    }
  })
}

async function measure(page: Page, cdp: CDPSession, rec: ReturnType<typeof recorder>, act: () => Promise<unknown>, since: () => Promise<number>) {
  rec.clear()
  const before = await scriptMs(cdp)
  const wall = Date.now()
  await act()
  const t = await since()
  const error = await settle(page)
  const after = await scriptMs(cdp)
  const marks = await page.evaluate(() => window.__marks)
  const reqs = rec.list()
  const t0 = Math.min(...reqs.map((r) => r.start))
  return {
    error,
    marks: Object.fromEntries(Object.entries(marks).filter(([, v]) => v >= t).map(([k, v]) => [k, Math.round(v - t)])),
    cpu: { script: after.script - before.script, task: after.task - before.task, layout: after.layout - before.layout },
    wallStart: wall,
    waterfall: waterfall(reqs, t0),
  }
}

type Scenario = 'reload' | 'reload-expired' | 'switch' | 'switch-first' | 'pull'
const SCENARIOS = (process.env.REFRESH_SCENARIOS ?? 'switch-first,switch,reload,reload-expired,pull').split(',') as Scenario[]

async function drag(cdp: CDPSession) {
  const x = 195
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 200 }] })
  for (let y = 210; y <= 420; y += 15) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function measurePull(page: Page, cdp: CDPSession, rec: ReturnType<typeof recorder>) {
  rec.clear()
  const t = await page.evaluate(() => performance.now())
  await drag(cdp)
  await expect(page.locator('.pull-ind.busy')).toBeVisible({ timeout: 5000 })
  await expect(page.locator('.pull-ind')).toHaveCount(0, { timeout: 60_000 })
  const done = await page.evaluate(() => performance.now())
  const reqs = rec.list()
  const t0 = Math.min(...reqs.map((r) => r.start))
  const error = await page.locator('.toast').textContent({ timeout: 100 }).catch(() => null)
  const marks: Record<string, number> = { settled: Math.round(done - t) }
  return { error, marks, cpu: { script: 0, task: 0, layout: 0 }, wallStart: Date.now(), waterfall: waterfall(reqs, t0) }
}

async function run(browser: import('@playwright/test').Browser, use: import('@playwright/test').TestInfo['project']['use'], net: Net, scenario: Scenario) {
  const context = await newPhone(browser, use)
  const { page, cdp, rec } = await open(context)
  await page.goto('./')
  await settle(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  if (scenario === 'switch-first') await page.evaluate(() => Object.keys(localStorage).filter((k) => /^madplan-(shelves|browse):/.test(k)).forEach((k) => localStorage.removeItem(k)))
  if (scenario.startsWith('switch')) {
    await page.locator('nav.tabs a[href="#madplan"]').click()
    await page.reload()
    await expect(page.locator('nav.tabs')).toBeVisible()
    await page.waitForTimeout(4000)
    await page.evaluate(() => { window.__marks = {} })
  } else {
    await page.reload()
    await settle(page)
  }
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await throttle(cdp, net)
  if (scenario === 'reload-expired') await expireToken(page)
  const result = scenario === 'pull'
    ? await measurePull(page, cdp, rec)
    : scenario.startsWith('switch')
    ? await measure(page, cdp, rec, () => page.locator('nav.tabs a[href="#opskrifter"]').click(), () => page.evaluate(() => performance.now()))
    : await measure(page, cdp, rec, () => page.reload(), async () => 0)
  await context.close()
  return result
}

test('load of Opskrifter on a throttled phone', async ({ browser }, info) => {
  test.skip(!process.env.REFRESH_LOAD || info.project.name !== 'phone-light', 'Opt-in with REFRESH_LOAD=1, phone only')
  test.setTimeout(1_800_000)
  const out = join(OUTPUT_DIR, 'refresh-load', process.env.REFRESH_LABEL ?? 'run')
  mkdirSync(out, { recursive: true })
  const nets = (process.env.REFRESH_NETS ?? '4g').split(',') as Net[]
  const summary: Record<string, unknown> = {}
  for (const net of nets) {
    for (const scenario of SCENARIOS) {
      const runs: Awaited<ReturnType<typeof run>>[] = []
      for (let i = 0; i < RUNS; i++) runs.push(await run(browser, info.project.use, net, scenario))
      const key = `${net}-${scenario}`
      writeFileSync(join(out, `${key}.json`), JSON.stringify(runs, null, 2))
      const marks = [...new Set(runs.flatMap((r) => Object.keys(r.marks)))]
      summary[key] = {
        ...Object.fromEntries(marks.map((m) => [m, runs.map((r) => r.marks[m] ?? null)])),
        errors: runs.map((r) => r.error).filter(Boolean),
        script: runs.map((r) => r.cpu.script),
        api: runs.map((r) => r.waterfall.filter((w) => w.path.startsWith('rest:') || w.path.startsWith('/auth') || w.path.startsWith('/functions')).length),
      }
    }
  }
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
})
