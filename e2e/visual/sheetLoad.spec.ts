import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SHEET_LOAD_SHOTS

const STEP = 'Tænd ovnen på 200 grader.'

async function phone(page: Page, info: TestInfo) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
}

async function shot(page: Page, info: TestInfo, name: string, element?: Locator) {
  if (!SHOTS || !info.project.name.startsWith('phone')) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-phone-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

/** A service worker whose update finds a newer version that takes over at once. */
const newerVersionOnServer = (page: Page) => page.addInitScript(() => {
  const worker = Object.assign(new EventTarget(), { state: 'installing', scriptURL: `${location.origin}/madkabalen/sw.js` })
  const registration = Object.assign(new EventTarget(), {
    installing: null as unknown, waiting: null, active: null, scope: `${location.origin}/madkabalen/`,
    update: async () => {
      registration.installing = worker
      setTimeout(() => {
        worker.state = 'activated'
        worker.dispatchEvent(new Event('statechange'))
      }, 50)
    },
  })
  const container = Object.assign(new EventTarget(), {
    controller: null,
    register: async () => registration,
    getRegistration: async () => registration,
    ready: new Promise(() => {}),
  })
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true })
})

const fail = (page: Page, rpc: string, status: number, code: string) =>
  page.route(`**/rest/v1/rpc/${rpc}`, (r) =>
    r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code, message: 'boom', details: null, hint: null }) }))

const open = (page: Page) => page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()

test('a recipe that fails to load shows Prøv igen instead of skeletons, and retrying loads it', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors } = await boot(page, { hash: '#opskrifter' }, false)
  await fail(page, 'recipe_detail', 404, 'PGRST202')
  await open(page)
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { name: 'Ovnbagt laks' })).toBeVisible()
  await expect(sheet.getByRole('alert')).toHaveText(/Kunne ikke hente opskriften\./)
  await expect(sheet.locator('.recipe-skel')).toHaveCount(0)
  await expect(sheet.getByRole('button', { name: 'Prøv igen' })).toBeVisible()
  await shot(page, info, 'retry')

  await page.unroute('**/rest/v1/rpc/recipe_detail')
  await sheet.getByRole('button', { name: 'Prøv igen' }).click()
  await expect(sheet.getByText(STEP)).toBeVisible()
  await expect(sheet.getByText('Til 4 personer')).toBeVisible()
  await expect(sheet.getByRole('alert')).toHaveCount(0)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors.filter((e) => !e.includes('404'))).toEqual([])
})

test('a recipe whose substitutes fail still shows its ingredients and steps', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors } = await boot(page, { hash: '#opskrifter' }, false)
  await fail(page, 'recipe_substitutes', 500, 'XX000')
  await open(page)
  const sheet = dialog(page)
  await expect(sheet.getByText(STEP)).toBeVisible()
  await expect(sheet.locator('section.ing')).toBeVisible()
  await expect(sheet.getByRole('alert')).toHaveCount(0)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors.filter((e) => !e.includes('500'))).toEqual([])
})

test('a recipe that fails because the app is older than the database offers Opdatér once a newer version is out', async ({ page }, info) => {
  await phone(page, info)
  await newerVersionOnServer(page)
  const { unknown, errors } = await boot(page, { hash: '#opskrifter' }, false)
  await fail(page, 'recipe_detail', 404, 'PGRST202')
  await open(page)
  const sheet = dialog(page)
  await expect(sheet.getByRole('alert')).toHaveText(/Ny version klar\./)
  await expect(sheet.getByRole('button', { name: 'Opdatér' })).toBeVisible()
  await expect(sheet.locator('.recipe-skel')).toHaveCount(0)
  await shot(page, info, 'update')
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors.filter((e) => !e.includes('404'))).toEqual([])
})
