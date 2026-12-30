import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'

const SHOTS = process.env.MENU_SHOTS

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const width = page.viewportSize()?.width
  await page.screenshot({ path: join(SHOTS, `${width}-${info.project.use.colorScheme}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

const burger = (page: Page) => page.locator('nav.tabs').getByRole('button', { name: 'Menu', exact: true })
const menu = (page: Page) => page.getByRole('dialog', { name: 'Menu' })
const phone = (page: Page) => (page.viewportSize()?.width ?? 0) < 760

test('☰ opens the menu above the bar and closes it again', async ({ page }, info) => {
  const { errors, unknown } = await boot(page, { hash: '#madplan' }, !phone(page))
  await expect(page.locator('.dish').first()).toBeVisible()
  await shot(page, info, 'menu-closed')

  await burger(page).click()
  await expect(menu(page).getByRole('link', { name: 'Indstillinger' })).toBeVisible()
  await expect(burger(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(menu(page).getByRole('button', { name: 'Luk' })).toBeVisible()
  if (phone(page)) {
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
    const sheet = await page.locator('.sheet.nav-menu').boundingBox()
    const bar = await page.locator('.bar').boundingBox()
    expect(sheet!.y + sheet!.height).toBeLessThanOrEqual(bar!.y + 1)
  }
  await shot(page, info, 'menu-open')

  await burger(page).click()
  await expect(menu(page)).toHaveCount(0)
  await expect(burger(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(page).toHaveURL(/#madplan/)

  await burger(page).click()
  await expect(menu(page)).toBeVisible()
  await page.goBack()
  await expect(menu(page)).toHaveCount(0)
  await expect(page).toHaveURL(/#madplan/)

  expect(errors).toEqual([])
  expect([...unknown]).toEqual([])
})

test('another tab closes the menu, and back does not reopen it', async ({ page }) => {
  const { errors } = await boot(page, { hash: '#madplan' }, !phone(page))
  await burger(page).click()
  await expect(menu(page)).toBeVisible()
  await page.locator('nav.tabs').getByRole('link', { name: 'Lister' }).click()
  await expect(menu(page)).toHaveCount(0)
  await expect(page).toHaveURL(/#lister/)
  await page.goBack()
  await expect(page).toHaveURL(/#madplan/)
  await expect(menu(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Sous from the bar closes the menu and stays open', async ({ page }) => {
  test.skip(!phone(page), 'Sous is a tab below 1024px only')
  const { errors } = await boot(page, { hash: '#madplan' }, false)
  await burger(page).click()
  await expect(menu(page)).toBeVisible()
  await page.getByRole('button', { name: 'Spørg Sous' }).click()
  await expect(menu(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Spørg Sous' })).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(300)
  await expect(page.getByRole('button', { name: 'Spørg Sous' })).toHaveAttribute('aria-expanded', 'true')
  expect(errors).toEqual([])
})
