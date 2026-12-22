import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'

const SHOTS = process.env.ADMIN_MENU_SHOTS

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `412-${dark ? 'dark' : 'light'}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

const openMenu = async (page: Page) => {
  await page.locator('.menu-tab').click()
  await expect(dialog(page).getByRole('heading', { name: 'Menu' })).toBeVisible()
}

test.use({ viewport: { width: 412, height: 915 } })

test('☰ shows Admin to an admin, and its back button returns to the tab it was opened from', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors, unknown } = await boot(page, {
    tweak: (w) => {
      w.rpc.is_admin = true
      for (const fn of ['admin_allowlist', 'admin_user_stats', 'admin_family_stats', 'admin_llm_spend', 'admin_family_sous']) w.rpc[fn] = []
    },
    hash: '#lister',
  }, false)
  await openMenu(page)
  const rows = dialog(page).locator('.nav-row')
  await expect(rows.last()).toHaveText('Admin')
  await expect(rows.last()).toHaveAttribute('href', '#indstillinger/admin')
  await shot(page, 'menu-admin', dark)

  await rows.last().click()
  await expect(page).toHaveURL(/#indstillinger\/admin$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()
  await expect(page.getByText('Ingen adgang.')).toHaveCount(0)
  await page.getByRole('button', { name: 'Tilbage til Lister' }).click()
  await expect(page).toHaveURL(/#lister$/)

  expect(errors).toEqual([])
  expect([...unknown]).toEqual([])
})

test('☰ hides Admin from everyone else, and Indstillinger has no Admin row', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors, unknown } = await boot(page, { hash: '#lister' }, false)
  await openMenu(page)
  await expect(dialog(page).locator('.nav-row')).toHaveText(['Indstillinger', 'Sæsonvarer', 'Sådan virker Madkabalen'])
  await expect(dialog(page).getByRole('link', { name: 'Admin' })).toHaveCount(0)
  await shot(page, 'menu-no-admin', dark)

  await dialog(page).getByRole('link', { name: 'Indstillinger' }).click()
  await page.getByRole('link', { name: /^Appen/ }).click()
  await expect(page.getByRole('button', { name: 'Log ud' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0)

  expect(errors).toEqual([])
  expect([...unknown]).toEqual([])
})
