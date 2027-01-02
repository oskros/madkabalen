import { test as base, expect, type Page } from '@playwright/test'
import { authFile, BASE_URL } from './env'
import { shooter, type Shot } from './shots'

type Fixtures = {
  shot: Shot
  openApp: (page?: Page) => Promise<void>
  second: Page
  shotSecond: Shot
}

function rootOnly(page: Page) {
  const goto = page.goto.bind(page)
  page.goto = (url, options) => {
    if (url !== './' && url !== BASE_URL) throw new Error(`Specs open only the app root; reach ${url} by clicking.`)
    return goto(url, options)
  }
}

const LOCAL_ONLY = /^Loading the image 'http:\/\/localhost:\d+\/.*violates the following Content Security Policy directive: "img-src data: https:[^"]*"/

function collectErrors(page: Page, errors: string[], who: string) {
  page.on('pageerror', (e) => errors.push(`${who} pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !LOCAL_ONLY.test(m.text())) errors.push(`${who} console: ${m.text()}`)
  })
}

export const test = base.extend<Fixtures>({
  page: async ({ page }, use, info) => {
    const errors: string[] = []
    rootOnly(page)
    collectErrors(page, errors, 'e2e-1')
    await use(page)
    if (errors.length) await info.attach('page-errors', { body: errors.join('\n'), contentType: 'text/plain' })
  },
  shot: async ({ page }, use, info) => {
    await use(shooter(page, info))
  },
  openApp: async ({ page }, use) => {
    await use(async (target = page) => {
      await target.goto('./')
      await expect(target.locator('nav.tabs')).toBeVisible()
    })
  },
  second: async ({ browser }, use, info) => {
    const p = info.project.use
    const context = await browser.newContext({
      baseURL: p.baseURL,
      viewport: p.viewport,
      isMobile: p.isMobile,
      hasTouch: p.hasTouch,
      deviceScaleFactor: p.deviceScaleFactor,
      colorScheme: p.colorScheme,
      locale: p.locale,
      timezoneId: p.timezoneId,
      storageState: authFile('e2e-2'),
    })
    const page = await context.newPage()
    const errors: string[] = []
    rootOnly(page)
    collectErrors(page, errors, 'e2e-2')
    await use(page)
    if (errors.length) await info.attach('page-errors-e2e-2', { body: errors.join('\n'), contentType: 'text/plain' })
    await context.close()
  },
  shotSecond: async ({ second }, use, info) => {
    await use(shooter(second, info, 'e2e-2'))
  },
})

export { expect }
