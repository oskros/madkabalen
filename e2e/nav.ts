import { expect, type Page } from '@playwright/test'

export const avatar = (page: Page) => page.getByRole('button', { name: /^Profil/ })
export const profileMenu = (page: Page) => page.getByRole('dialog', { name: 'Profil' })
export const burger = (page: Page) => page.locator('nav.tabs').getByRole('button', { name: 'Menu', exact: true })
export const burgerMenu = (page: Page) => page.getByRole('dialog', { name: 'Menu' })

/** Indstillinger is a page reached from the avatar, with a back button to the tab it was opened from. */
export async function openSettings(page: Page) {
  await avatar(page).click()
  await profileMenu(page).getByRole('link', { name: 'Indstillinger' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Indstillinger' })).toBeVisible()
}
