import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { OUTPUT_DIR } from '../env'
import { mockBackend } from './mockBackend'
import { makeWorld, NOW, SESSION, STORAGE_KEY, type WorldKind } from './world'

/** Where this run's screenshots go; the compare script diffs two such folders. */
const SHOTS = process.env.VISUAL_DIR ?? join(OUTPUT_DIR, 'visual', 'current')

const LOCAL_ONLY = /violates the following Content Security Policy directive: "img-src data: https:"/

type Ctx = { page: Page; wide: boolean }
type Screen = { name: string; world?: WorldKind; hash: string; ready?: (c: Ctx) => Promise<void>; act?: (c: Ctx) => Promise<void> }

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const dialog = (page: Page) => page.getByRole('dialog').last()

const SCREENS: Screen[] = [
  { name: 'madplan-current', hash: '#madplan', ready: ({ page }) => expect(page.locator('.dish').first()).toBeVisible() },
  { name: 'madplan-overview', hash: '#madplan/planer', ready: ({ page }) => expect(heading(page, 'Madplaner')).toBeVisible() },
  { name: 'madplan-draft', hash: '#madplan/p-uge51', ready: ({ page }) => expect(page.locator('.draft-actions')).toBeVisible() },
  { name: 'madplan-past', hash: '#madplan/p-uge49', ready: ({ page }) => expect(heading(page, /30\. nov/)).toBeVisible() },
  { name: 'madplan-missing', hash: '#madplan/findes-ikke', ready: ({ page }) => expect(heading(page, 'Madplan')).toBeVisible() },
  { name: 'madplan-empty', world: 'empty', hash: '#madplan', ready: ({ page }) => expect(page.getByRole('button', { name: /Ny madplan/ })).toBeVisible() },
  {
    name: 'madplan-day-menu', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-picker', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await dialog(page).getByRole('button', { name: /Søg/ }).click()
      await expect(page.locator('.picker-layer .recipe-card').first()).toBeVisible()
    },
  },
  {
    name: 'madplan-recipe-sheet', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.dish', { hasText: 'Torsk i fad' }).click()
      await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
    },
  },
  {
    name: 'madplan-create-configure', hash: '#madplan/planer',
    act: async ({ page }) => {
      await page.getByRole('button', { name: /Ny madplan/ }).click()
      await page.getByText('Konfigurér madplan').first().click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-notifications', hash: '#madplan/p-uge50',
    act: async ({ page }) => {
      await page.locator('.bell').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  { name: 'lister-overview', hash: '#lister/alle', ready: ({ page }) => expect(heading(page, 'Lister')).toBeVisible() },
  { name: 'lister-grouped', hash: '#lister/l-indkob', ready: ({ page }) => expect(heading(page, 'Indkøb')).toBeVisible() },
  { name: 'lister-plain', hash: '#lister/l-byg', ready: ({ page }) => expect(heading(page, 'Byggemarked')).toBeVisible() },
  { name: 'lister-empty', hash: '#lister/l-jul', ready: ({ page }) => expect(heading(page, 'Juleaften')).toBeVisible() },
  { name: 'lister-missing', hash: '#lister/findes-ikke', ready: ({ page }) => expect(heading(page, 'Lister')).toBeVisible() },
  {
    name: 'lister-add', hash: '#lister/l-indkob',
    act: async ({ page, wide }) => {
      if (wide) await page.locator('.add-input').first().click()
      else {
        await page.getByRole('button', { name: 'Tilføj', exact: true }).click()
        await expect(dialog(page)).toBeVisible()
      }
    },
  },
  {
    name: 'lister-notifications', hash: '#lister/alle',
    act: async ({ page }) => {
      await page.locator('.bell').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  { name: 'opskrifter', hash: '#opskrifter', ready: ({ page }) => expect(page.locator('.recipe-card').first()).toBeVisible() },
  {
    name: 'opskrifter-filters', hash: '#opskrifter',
    act: async ({ page, wide }) => {
      if (wide) return
      await page.locator('.filter-btn').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'opskrifter-recipe-sheet', hash: '#opskrifter',
    act: async ({ page }) => {
      await page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()
      await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
    },
  },
  {
    name: 'opskrifter-no-results', hash: '#opskrifter',
    act: async ({ page }) => {
      await page.getByRole('searchbox').first().fill('xyzzy')
      await expect(page.locator('.recipe-card', { hasText: 'Ovnbagt laks' })).toHaveCount(0)
    },
  },
  { name: 'indstillinger', hash: '#indstillinger', ready: ({ page }) => expect(heading(page, 'Indstillinger')).toBeVisible() },
  ...(['familie', 'madplan', 'lister', 'paamindelser', 'appen'] as const).map((section): Screen => ({
    name: `indstillinger-${section}`, hash: `#indstillinger/${section}`, ready: ({ page }) => expect(page.locator('h1')).toBeVisible(),
  })),
  {
    name: 'indstillinger-news', hash: '#indstillinger',
    act: async ({ page }) => {
      await page.locator('.news-pill').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'explainer', hash: '#indstillinger/appen',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Sådan virker Madkabalen' }).click()
      await expect(page.frameLocator('.explainer-frame').locator('body')).toBeVisible()
    },
  },
  { name: 'setup', world: 'setup', hash: '', ready: ({ page }) => expect(page.locator('.setup-card, main').first()).toBeVisible() },
  { name: 'login', world: 'signedOut', hash: '', ready: ({ page }) => expect(page.getByRole('button').first()).toBeVisible() },
]

/** Waits until the app has made no request for a while, its fonts are in and a frame has painted. */
async function settle(page: Page, pending: () => number) {
  await expect.poll(async () => {
    if (pending() > 0) return false
    await page.waitForTimeout(400)
    return pending() === 0
  }, { timeout: 15_000, intervals: [100] }).toBe(true)
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  const scrolls = () => page.evaluate(() => [...document.querySelectorAll('*')].map((e) => `${e.scrollTop},${e.scrollLeft}`).join('|'))
  let last = ''
  await expect.poll(async () => {
    const now = await scrolls()
    const still = now === last
    last = now
    return still
  }, { timeout: 10_000, intervals: [250] }).toBe(true)
}

const SCROLLS_MAX = 4

/** One shot per viewport of page height, scrolled in place, so fixed bars sit where people see them. */
async function shoot(page: Page, info: TestInfo, name: string) {
  const height = page.viewportSize()!.height
  const total = await page.evaluate(() => document.scrollingElement!.scrollHeight)
  const layered = await page.locator('[role="dialog"], [aria-modal="true"]').count() > 0
  const steps = layered ? 1 : Math.min(SCROLLS_MAX, Math.ceil(total / height))
  for (let i = 0; i < steps; i++) {
    await page.evaluate((y) => {
      document.scrollingElement!.scrollTo({ top: y, behavior: 'instant' })
    }, i * height)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const file = join(SHOTS, info.project.name, `${name}${i ? `@${i + 1}` : ''}.png`)
    mkdirSync(dirname(file), { recursive: true })
    await page.screenshot({ path: file, animations: 'disabled', caret: 'hide', scale: 'device' })
  }
}

for (const screen of SCREENS) {
  test(screen.name, async ({ page }, info) => {
    const world = makeWorld(screen.world)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error' && !LOCAL_ONLY.test(m.text())) errors.push(`console: ${m.text()}`)
    })
    let inFlight = 0
    page.on('request', () => inFlight++)
    page.on('requestfinished', () => inFlight--)
    page.on('requestfailed', () => inFlight--)

    await page.clock.setFixedTime(NOW)
    if (world.signedIn) {
      await page.addInitScript(([key, session]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, session)
      }, [STORAGE_KEY, JSON.stringify(SESSION)] as const)
    }
    const { unknown } = await mockBackend(page, world)

    await page.goto(`./${screen.hash}`)
    const c = { page, wide: (info.project.use.viewport?.width ?? 0) >= 900 }
    if (world.signedIn && screen.world !== 'setup') await expect(page.locator('nav.tabs')).toBeVisible()
    await settle(page, () => inFlight)
    await screen.ready?.(c)
    if (screen.act) {
      await screen.act(c)
      await settle(page, () => inFlight)
    }
    await shoot(page, info, screen.name)

    expect([...unknown], 'calls the mock does not answer').toEqual([])
    expect(errors, 'page errors').toEqual([])
  })
}
