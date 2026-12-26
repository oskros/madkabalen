import { expect, test } from '@playwright/test'
import { boot, dialog, recipesTab } from './harness'
import { USER, type World } from './world'

const heart = (recipe_id: string, created_at: string) => ({ household_id: 'h-visual', recipe_id, created_at, created_by: 'u2', recipes: { meal_type: 'main' } })

function withHearts(w: World) {
  w.tables.household_favourites = [heart('frikadeller', '2026-12-04T18:00:00Z'), heart('chili-sin-carne', '2026-12-01T19:00:00Z')]
}

const PLANS_TOPIC = `user:${USER.id}:plans`
const FAVOURITES_CHANGE = { table: 'household_favourites' }

test('a heart set or cleared on another phone shows without a reload', async ({ page }) => {
  const { tables, broadcast, errors } = await boot(page, { tweak: withHearts, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Favoritter')
  const cards = page.locator('.fav-list .recipe-card')
  await expect(cards).toHaveCount(2)

  tables.household_favourites.unshift(heart('laks-citron', '2026-12-20T18:00:00Z'))
  await expect.poll(() => broadcast(PLANS_TOPIC, 'change', FAVOURITES_CHANGE)).toBe(true)
  await expect(cards).toHaveCount(3)
  await expect(cards.first()).toContainText('Ovnbagt laks')

  await cards.first().click()
  const toggle = dialog(page).getByRole('button', { name: 'Favorit' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  tables.household_favourites = tables.household_favourites.filter((f) => f.recipe_id !== 'laks-citron')
  broadcast(PLANS_TOPIC, 'change', FAVOURITES_CHANGE)
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Escape')
  await expect(cards).toHaveCount(2)
  expect(errors).toEqual([])
})

test('hearts set on another phone while this one slept show when the app is opened again', async ({ page }) => {
  const { tables } = await boot(page, { tweak: withHearts, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Favoritter')
  const cards = page.locator('.fav-list .recipe-card')
  await expect(cards).toHaveCount(2)
  tables.household_favourites.unshift(heart('laks-citron', '2026-12-20T18:00:00Z'))
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(cards).toHaveCount(3)
})

test('hearts survive a reload', async ({ page }) => {
  const { tables, settled } = await boot(page, { tweak: withHearts, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Alle')
  await page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()
  await dialog(page).getByRole('button', { name: 'Favorit' }).click()
  await expect.poll(() => tables.household_favourites.some((f) => f.recipe_id === 'laks-citron')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await page.waitForLoadState()
  await page.reload()
  await settled()
  await recipesTab(page, 'Favoritter')
  await expect(page.locator('.fav-list .recipe-card')).toHaveCount(3)
})
