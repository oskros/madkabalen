import type { Page } from '@playwright/test'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OUTPUT_DIR } from './env'
import { expect, test } from './fixtures'
import { filterSheet, goTab, openFilters } from './recipeFlow'

const NAMES = ['jordbær', 'jasminris', 'peanuts', 'jordskok', 'jalapenos', 'jomfruhummer', 'julesalat', 'jomfruolivenolie']
const KEYBOARD = 364
const ROW = 46
const SW = join(OUTPUT_DIR, 'dist', 'sw.js')

async function fakeKeyboard(page: Page) {
  await page.addInitScript(() => {
    const real = window.visualViewport!
    const target = new EventTarget()
    let kb = 0
    const fake = {
      get height() { return window.innerHeight - kb },
      get width() { return real.width },
      offsetTop: 0,
      offsetLeft: 0,
      get pageTop() { return window.scrollY },
      pageLeft: 0,
      scale: 1,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    }
    Object.defineProperty(window, 'visualViewport', { get: () => fake })
    Object.assign(window, {
      e2eKeyboard: (h: number) => {
        kb = h
        target.dispatchEvent(new Event('resize'))
      },
    })
  })
}
const keyboard = (page: Page, h: number) => page.evaluate((h) => (window as unknown as { e2eKeyboard: (h: number) => void }).e2eKeyboard(h), h)

async function searchJ(page: Page, openApp: () => Promise<void>) {
  await page.route('**/rest/v1/rpc/ingredient_search*', (route) => route.fulfill({ json: NAMES.map((name, i) => ({ name, recipes: 500 - i })) }))
  await openApp()
  await goTab(page, 'Opskrifter')
  const sheet = await openFilters(page)
  const input = sheet.getByRole('combobox', { name: 'Søg ingrediens, der skal være med' })
  return { sheet, input }
}

test('the ingredient dropdown fills the sheet down to the footer above the keyboard', async ({ page, openApp, shot }, info) => {
  test.skip(!info.project.name.startsWith('phone'), 'the on-screen keyboard is a phone thing')
  await fakeKeyboard(page)
  const { sheet, input } = await searchJ(page, openApp)
  await expect(input).toHaveAttribute('type', 'search')
  await expect(input).toHaveAttribute('autocapitalize', 'none')
  await input.tap()
  await keyboard(page, KEYBOARD - 60)
  await keyboard(page, KEYBOARD)
  await input.pressSequentially('J')
  await expect(sheet.getByRole('button', { name: 'Tilføj Jordbær' })).toBeVisible()

  const box = sheet.locator('.sheet-scroll')
  const field = sheet.locator('.add-field')
  const drop = sheet.locator('.add-drop')
  const foot = sheet.locator('.sheet-footer')
  const belowHead = () => box.evaluate((el) => {
    const head = el.firstElementChild
    const pinned = head instanceof HTMLElement && getComputedStyle(head).position === 'sticky'
    return Math.max(el.getBoundingClientRect().top, pinned ? head.getBoundingClientRect().bottom : 0)
  })
  await expect.poll(async () => Math.round((await field.boundingBox())!.y - (await belowHead())), { message: 'the field scrolls up to just under the sheet head' }).toBeLessThan(16)
  await page.waitForTimeout(300)
  await shot('dropdown med tastatur')

  const dropBox = (await drop.boundingBox())!
  const footBox = (await foot.boundingBox())!
  expect(footBox.y + footBox.height, 'the footer sits on the keyboard').toBeLessThanOrEqual(844 - KEYBOARD + 1)
  expect(dropBox.y + dropBox.height, 'the dropdown ends above the footer').toBeLessThanOrEqual(footBox.y)
  expect(dropBox.height, 'the dropdown uses the room down to the footer').toBeGreaterThan(footBox.y - dropBox.y - 24)
  expect(dropBox.height / ROW, 'rows shown').toBeGreaterThanOrEqual(3.5)
  await expect(foot.locator('.btn.primary')).toBeInViewport()

  await sheet.getByRole('button', { name: 'Tilføj Jordbær' }).tap()
  await expect(sheet.getByRole('list', { name: 'Skal indeholde' }).getByRole('listitem')).toHaveCount(1)
  await expect(input).toBeFocused()
})

test('a new version waits until the app is left instead of reloading mid-search', async ({ page, openApp }, info) => {
  test.skip(info.project.name !== 'phone-light', 'one project is enough to cover the service worker')
  const { sheet, input } = await searchJ(page, openApp)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await input.fill('J')
  await expect(sheet.getByRole('button', { name: 'Tilføj Jordbær' })).toBeVisible()

  let loads = 0
  page.on('load', () => { loads += 1 })
  const deployed = readFileSync(SW, 'utf8')
  try {
    appendFileSync(SW, '\n// next deploy\n')
    const takenOver = page.evaluate(() => new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true })))
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()))
    await takenOver
    await page.waitForTimeout(1500)
    expect(loads, 'no reload while the app is on screen').toBe(0)
    await expect(filterSheet(page)).toBeVisible()
    await expect(input).toHaveValue('J')

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(() => loads, { message: 'reloads once the app is out of sight' }).toBe(1)
    await expect(page.locator('nav.tabs')).toBeVisible()
  } finally {
    writeFileSync(SW, deployed)
  }
})
