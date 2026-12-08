import type { Browser, TestInfo } from '@playwright/test'
import { authFile, BASE_URL } from './env'
import { expect, test } from './fixtures'
import { observe } from './observe'

const RUNS = 3

type Marks = Record<string, number>

declare global {
  interface Window { __marks: Marks }
}

async function coldLoad(browser: Browser, use: TestInfo['project']['use']) {
  const context = await browser.newContext({
    baseURL: use.baseURL,
    viewport: use.viewport,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    deviceScaleFactor: use.deviceScaleFactor,
    colorScheme: use.colorScheme,
    locale: use.locale,
    timezoneId: use.timezoneId,
    storageState: authFile('e2e-1'),
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.clearBrowserCache')
  await page.addInitScript(() => {
    if (!location.hash) history.replaceState(null, '', `${location.pathname}#opskrifter`)
    window.__marks = {}
    const seen = (key: string, hit: boolean) => { if (hit && !(key in window.__marks)) window.__marks[key] = performance.now() }
    new MutationObserver(() => {
      seen('tabs', Boolean(document.querySelector('nav.tabs')))
      seen('firstCard', Boolean(document.querySelector('.recipe-card')))
      seen('shelves', Boolean(document.querySelector('.shelves .recipe-card')))
      seen('grid', Boolean(document.querySelector('.recipe-grid .recipe-card')))
      seen('settled', Boolean(document.querySelector('.recipe-grid .recipe-card')) && !document.querySelector('.shelf-skel, .skel-card'))
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto(BASE_URL)
  await expect(page.locator('.recipe-grid .recipe-card').first()).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.shelf-skel')).toHaveCount(0, { timeout: 30_000 })
  const result = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
    const api = resources.filter((r) => r.name.includes('supabase.co'))
    return {
      marks: window.__marks,
      domContentLoaded: nav.domContentLoadedEventEnd,
      load: nav.loadEventEnd,
      requests: resources.length,
      transferKB: Math.round(resources.reduce((n, r) => n + r.transferSize, 0) / 1024),
      apiCalls: api.map((r) => ({ path: new URL(r.name).pathname, start: Math.round(r.startTime), ms: Math.round(r.duration) })),
    }
  })
  await context.close()
  return result
}

test('cold load of Opskrifter', async ({ browser }, info) => {
  test.skip(info.project.use.colorScheme === 'dark', 'Load time does not depend on theme')
  test.setTimeout(180_000)
  const runs: Awaited<ReturnType<typeof coldLoad>>[] = []
  for (let i = 0; i < RUNS; i++) runs.push(await coldLoad(browser, info.project.use))
  const median = (key: string) => {
    const xs = runs.map((r) => r.marks[key]).filter((x): x is number => typeof x === 'number').sort((a, b) => a - b)
    return xs.length ? Math.round(xs[Math.floor(xs.length / 2)]) : null
  }
  observe('cold load ms (median of 3)', [{
    tabs: median('tabs'), firstCard: median('firstCard'), shelves: median('shelves'), grid: median('grid'), settled: median('settled'),
  }])
  observe('cold load runs', runs)
})
