import { expect, type Page } from '@playwright/test'

export const burger = (page: Page) => page.locator('nav.tabs').getByRole('button', { name: 'Menu', exact: true })
export const burgerMenu = (page: Page) => page.getByRole('dialog', { name: 'Menu' })

/** Indstillinger is a page reached from ☰, with a back button to the tab it was opened from. */
export async function openSettings(page: Page) {
  await burger(page).click()
  await burgerMenu(page).getByRole('link', { name: 'Indstillinger' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Indstillinger' })).toBeVisible()
}
