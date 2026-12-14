import type { Browser, Page, TestInfo } from '@playwright/test'
import { wipe } from './accounts'
import { BASE_URL } from './env'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { farExpirySession, goTab, grid, makeReadyPlan, afterDinner, OBSCURE, openRecipe, planDishes, recipeCard, REVIEW_TEXT, search, settingsSection, sheet } from './recipeFlow'
import { shooter } from './shots'

test.describe.configure({ mode: 'serial' })
test.beforeAll(wipe)
test.use({ storageState: async ({}, use) => use(await farExpirySession('e2e-1')) })

let dinnerDate = ''

const bell = (page: Page) => page.getByRole('button', { name: /^Notifikationer/ })
const notifs = (page: Page) => page.getByRole('dialog', { name: 'Notifikationer' })
const rateSheet = (page: Page) => page.getByRole('dialog', { name: 'Bedøm aftensmaden' })
const ratingEntry = (page: Page) => notifs(page).locator('li.rate-day')
const openDish = (page: Page) => ratingEntry(page).getByRole('button', { name: OBSCURE, exact: true })

async function openAt(page: Page, openApp: () => Promise<void>, at: Date) {
  await page.clock.setFixedTime(at)
  await openApp()
  await expect(page.getByText('Henter madplanerne…')).toHaveCount(0, { timeout: 15_000 })
}

async function secondUser(browser: Browser, info: TestInfo, at: Date) {
  const p = info.project.use
  const context = await browser.newContext({
    baseURL: p.baseURL, viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.hasTouch, deviceScaleFactor: p.deviceScaleFactor,
    colorScheme: p.colorScheme, locale: p.locale, timezoneId: p.timezoneId, storageState: await farExpirySession('e2e-2'),
  })
  const page = await context.newPage()
  await page.clock.setFixedTime(at)
  await page.goto(BASE_URL)
  await expect(page.locator('nav.tabs')).toBeVisible()
  return { page, shot: shooter(page, info, 'e2e-2'), close: () => context.close() }
}

test('a ready plan with tonight\'s dinner asks for a rating once the evening is over', async ({ page, openApp, shot }) => {
  test.setTimeout(120_000)
  await openApp()
  const dates = await makeReadyPlan(page, [OBSCURE])
  dinnerDate = dates[0]
  observe('plan for rating', await planDishes(page))
  await expect(page.getByRole('button', { name: 'Bedøm', exact: true })).toHaveCount(0)
  await shot('plan klar')

  await openAt(page, openApp, afterDinner(dinnerDate))
  await expect(page.getByRole('button', { name: 'Bedøm', exact: true })).toBeVisible({ timeout: 15_000 })
  await shot('bedøm på kortet')

  await expect(bell(page)).toHaveAccessibleName(/Notifikationer, [12] nye/)
  await bell(page).click()
  await expect(notifs(page)).toBeVisible()
  await expect(ratingEntry(page)).toHaveCount(1)
  await expect(notifs(page).locator('.rate-card')).toContainText('1 ret at bedømme')
  await expect(ratingEntry(page)).toContainText('I aften')
  await expect(ratingEntry(page).getByRole('radiogroup', { name: `Bedøm ${OBSCURE}` }).getByRole('radio')).toHaveCount(5)
  await shot('klokken med bedømmelse')
  await openDish(page).click()
  await expect(rateSheet(page)).toBeVisible()
  await expect(rateSheet(page).getByRole('radiogroup', { name: `Bedøm ${OBSCURE}` })).toBeVisible()
  await expect(rateSheet(page).getByRole('button', { name: 'Spring over' })).toBeVisible()
  await expect(rateSheet(page).getByRole('button', { name: 'Send' })).toBeDisabled()
  await shot('bedøm aftensmaden')
  await page.keyboard.press('Escape')
  await expect(rateSheet(page)).toBeHidden()

  await page.waitForTimeout(500)
  await openAt(page, openApp, new Date(afterDinner(dinnerDate).getTime() + 13 * 3600_000))
  await page.getByRole('button', { name: 'Tidligere madplaner' }).click()
  const past = page.locator('#past-plans-list').getByRole('link').first()
  await expect(past).toContainText('0 af 1 bedømt')
  await shot('tidligere madplan venter på bedømmelse')
  await past.click()
  await expect(page.locator('.past-days-head')).toContainText('1 at bedømme')
  await expect(page.getByRole('button', { name: 'Bedøm', exact: true })).toBeVisible()
  await shot('tidligere madplan')
})

test('the other member skips the prompt only for themselves', async ({ browser, page, openApp, shot }, info) => {
  test.skip(info.project.name.endsWith('-dark'), 'two-user flow runs in light only')
  const at = afterDinner(dinnerDate)
  const other = await secondUser(browser, info, at)
  try {
    await other.shot('anden bruger')
    await expect(bell(other.page)).toHaveAccessibleName('Notifikationer, 2 nye', { timeout: 15_000 })
    await bell(other.page).click()
    await other.shot('anden brugers klokke')
    await expect(ratingEntry(other.page)).toHaveCount(1)
    await openDish(other.page).click()
    await rateSheet(other.page).getByRole('button', { name: 'Spring over' }).click()
    await expect(rateSheet(other.page)).toBeHidden()
    await bell(other.page).click()
    await expect(ratingEntry(other.page)).toHaveCount(0)
    await other.shot('sprunget over')
  } finally {
    await other.close()
  }

  await openAt(page, openApp, at)
  await bell(page).click()
  await shot('klokken for den første')
  await expect(ratingEntry(page)).toHaveCount(1)
})

test('a draft is remembered, then stars and comment are sent and shown on the card', async ({ page, openApp, shot }) => {
  test.setTimeout(90_000)
  await openAt(page, openApp, afterDinner(dinnerDate))
  await page.getByRole('button', { name: OBSCURE, exact: true }).click()
  const s = sheet(page)
  await expect(s.getByRole('radiogroup', { name: 'Bedøm opskrift' })).toBeVisible({ timeout: 15_000 })
  await s.getByRole('radiogroup', { name: 'Bedøm opskrift' }).getByRole('radio', { name: '3 stjerner' }).click()
  await s.getByRole('textbox', { name: 'Anmeldelse af opskrift' }).fill(REVIEW_TEXT)
  await shot('kladde')
  await page.keyboard.press('Escape')
  await expect(s).toBeHidden()
  await page.getByRole('button', { name: OBSCURE, exact: true }).click()
  await expect(s.getByRole('radio', { name: '3 stjerner' })).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 })
  await expect(s.getByRole('textbox', { name: 'Anmeldelse af opskrift' })).toHaveValue(REVIEW_TEXT)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Bedøm', exact: true }).click()
  const rate = rateSheet(page)
  await expect(rate).toBeVisible()
  const stars = rate.getByRole('radiogroup', { name: `Bedøm ${OBSCURE}` })
  await stars.getByRole('radio', { name: '4 stjerner' }).click()
  await rate.getByRole('textbox', { name: `Anmeldelse af ${OBSCURE}` }).fill(REVIEW_TEXT)
  await expect(rate.getByRole('button', { name: 'Send' })).toBeEnabled()
  await shot('klar til at sende')
  await rate.getByRole('button', { name: 'Send' }).click()
  await expect(rate.locator('.my-review')).toContainText(REVIEW_TEXT, { timeout: 15_000 })
  await expect(rate.locator('.my-review').getByRole('img', { name: '4 af 5 stjerner' })).toBeVisible()
  await expect(rate.getByRole('button', { name: 'Færdig' })).toBeVisible()
  await shot('sendt')
  await rate.getByRole('button', { name: 'Færdig' }).click()
  await expect(rate).toBeHidden()

  await expect(page.getByRole('button', { name: 'Bedøm', exact: true })).toHaveCount(0)
  await expect(page.getByText(/\d+ af \d+ bedømt/)).toHaveCount(0)
  await expect(page.locator('li.day .dish-rating').getByRole('img', { name: '4 af 5 stjerner' })).toBeVisible()
  await shot('stjerner på kortet')

  await bell(page).click()
  await expect(ratingEntry(page)).toHaveCount(0)
  await shot('klokken efter bedømmelse')
  await page.keyboard.press('Escape')

  await goTab(page, 'Opskrifter')
  await search(page, OBSCURE)
  const card = (await grid(page).locator('.recipe-card').first().textContent()) ?? ''
  observe('rated card in Opskrifter', [card])
  await expect(recipeCard(grid(page), OBSCURE).getByRole('img', { name: '4 af 5 stjerner' })).toBeVisible()

  await openAt(page, openApp, new Date(afterDinner(dinnerDate).getTime() + 13 * 3600_000))
  const toggle = page.getByRole('button', { name: 'Tidligere madplaner' })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  const pastCard = page.locator('#past-plans-list .ov-card').first()
  await expect(pastCard).toContainText('Alle bedømt')
  await expect(pastCard.locator('.plan-strip').getByRole('img', { name: '4 af 5 stjerner' })).toBeVisible()
  await shot('stjerner i tidligere madplaner')
})

test('the other member sees the review on the board', async ({ browser }, info) => {
  test.skip(info.project.name.endsWith('-dark'), 'two-user flow runs in light only')
  const other = await secondUser(browser, info, afterDinner(dinnerDate))
  try {
    await goTab(other.page, 'Opskrifter')
    await search(other.page, OBSCURE)
    await openRecipe(other.page, recipeCard(grid(other.page), OBSCURE))
    const board = sheet(other.page).locator('.recipe-reviews')
    await expect(board.getByText('Anmeldelser')).toBeVisible()
    await expect(board.locator('.reviews-avg')).toHaveText('4,0 (1)')
    const post = board.locator('ul.reviews:not(.my-review) li.post').filter({ hasText: REVIEW_TEXT })
    await expect(post).toHaveCount(1)
    await expect(post.getByRole('img', { name: '4 af 5 stjerner' })).toBeVisible()
    await expect(post.locator('.post-name')).not.toHaveText('Dig')
    await board.scrollIntoViewIfNeeded()
    await other.shot('anmeldelser')
  } finally {
    await other.close()
  }
})

test('edit to two stars, hide the dish, show it again from Indstillinger, then delete the review', async ({ page, openApp, shot }) => {
  test.setTimeout(90_000)
  await openAt(page, openApp, afterDinner(dinnerDate))
  await goTab(page, 'Opskrifter')
  await search(page, OBSCURE)
  await openRecipe(page, recipeCard(grid(page), OBSCURE))
  const s = sheet(page)
  const mine = s.locator('.my-review')
  await expect(mine).toContainText(REVIEW_TEXT)
  await mine.getByRole('button', { name: 'Rediger' }).click()
  await s.getByRole('radio', { name: '2 stjerner' }).click()
  await s.getByRole('button', { name: 'Gem' }).click()
  await expect(mine.getByRole('img', { name: '2 af 5 stjerner' })).toBeVisible({ timeout: 15_000 })
  await expect(mine).not.toContainText('(redigeret)')
  await shot('redigeret til to stjerner')

  await s.getByRole('button', { name: 'Skjul retten' }).click()
  await expect(s.getByText('Skjult for familien.')).toBeVisible()
  await shot('skjult')
  await page.keyboard.press('Escape')

  await settingsSection(page, 'Madplan')
  const hiddenRow = page.locator('li.row').filter({ hasText: OBSCURE })
  await expect(page.getByRole('heading', { name: 'Skjulte retter' })).toBeVisible({ timeout: 15_000 })
  await hiddenRow.scrollIntoViewIfNeeded()
  await shot('skjulte retter')
  await hiddenRow.getByRole('button', { name: 'Vis igen' }).click()
  await expect(page.getByRole('heading', { name: 'Skjulte retter' })).toHaveCount(0)

  await goTab(page, 'Opskrifter')
  await search(page, OBSCURE)
  await openRecipe(page, recipeCard(grid(page), OBSCURE))
  await expect(s.getByText('Skjult for familien.')).toHaveCount(0)
  await mine.getByRole('button', { name: 'Slet' }).click()
  const asks = page.getByRole('dialog', { name: 'Slet anmeldelse?' })
  await expect(asks).toBeVisible()
  await shot('slet anmeldelse')
  await asks.getByRole('button', { name: 'Slet', exact: true }).click()
  await expect(mine).toHaveCount(0, { timeout: 15_000 })
  await expect(s.getByText('Anmeldelse slettet')).toHaveCount(0)
  await expect(s.getByText(REVIEW_TEXT)).toHaveCount(0)
  await shot('anmeldelse slettet')
})

test('a rating push lands on the dinner\'s rating without passing through the day link', async ({ page, openApp, shot }) => {
  await openAt(page, openApp, afterDinner(dinnerDate))
  await page.evaluate((hash) => { location.hash = hash }, `#madplan/dag/${dinnerDate}/bedoem`)
  await expect(rateSheet(page)).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveURL(/#madplan\/[\w-]+$/)
  await expect(page).not.toHaveURL(/\/dag\//)
  await shot('push åbner bedømmelsen')
  await page.keyboard.press('Escape')
  await expect(rateSheet(page)).toBeHidden()
  await expect(page.locator('main .day').first()).toBeVisible()
})

test('stars in the bell stay, can be changed, undone, failed and retried, and take a note', async ({ page, openApp, shot }) => {
  test.setTimeout(90_000)
  await openAt(page, openApp, afterDinner(dinnerDate))
  await bell(page).click()
  const row = ratingEntry(page).locator('.rate-row').filter({ hasText: OBSCURE })
  const stars = row.getByRole('radiogroup', { name: `Bedøm ${OBSCURE}` })
  const star = (n: number) => stars.getByRole('radio', { name: n === 1 ? '1 stjerne' : `${n} stjerner` })

  await page.route('**/rest/v1/rpc/post_review', (r) => r.abort('internetdisconnected'))
  await star(3).click()
  await expect(row.getByText('Kunne ikke gemme.')).toBeVisible({ timeout: 15_000 })
  await expect(star(3)).toHaveAttribute('aria-checked', 'true')
  await shot('klokken kunne ikke gemme')
  await page.unroute('**/rest/v1/rpc/post_review')
  await row.getByRole('button', { name: 'Prøv igen' }).click()
  await expect(row.getByText('Gemt')).toBeVisible({ timeout: 15_000 })

  await star(4).click()
  await expect(star(4)).toHaveAttribute('aria-checked', 'true')
  await expect(row.getByText('Gemt')).toBeVisible({ timeout: 15_000 })
  await shot('klokken gemt')
  await row.getByRole('button', { name: 'Fortryd' }).click()
  await expect(row.getByText('Gemt')).toHaveCount(0, { timeout: 15_000 })
  await expect(stars.getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(row).toBeVisible()

  await star(2).click()
  await expect(row.getByText('Gemt')).toBeVisible({ timeout: 15_000 })
  await row.getByRole('button', { name: 'Tilføj note' }).click()
  await row.getByRole('textbox', { name: 'Note' }).fill(REVIEW_TEXT)
  await shot('klokken note')
  await row.getByRole('button', { name: 'Gem' }).click()
  await expect(row.getByText(REVIEW_TEXT)).toBeVisible({ timeout: 15_000 })
  await expect(row.getByRole('button', { name: 'Ret note' })).toBeVisible()
  await page.keyboard.press('Escape')

  await bell(page).click()
  await expect(ratingEntry(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await goTab(page, 'Opskrifter')
  await search(page, OBSCURE)
  await openRecipe(page, recipeCard(grid(page), OBSCURE))
  const mine = sheet(page).locator('.my-review')
  await expect(mine).toContainText(REVIEW_TEXT, { timeout: 15_000 })
  await expect(mine.getByRole('img', { name: '2 af 5 stjerner' })).toBeVisible()
  await mine.getByRole('button', { name: 'Slet' }).click()
  await page.getByRole('dialog', { name: 'Slet anmeldelse?' }).getByRole('button', { name: 'Slet', exact: true }).click()
  await expect(mine).toHaveCount(0, { timeout: 15_000 })
})
