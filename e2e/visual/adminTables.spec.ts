import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { MOCK } from '../adminMock'
import { boot } from './harness'

const SHOTS = process.env.ADMIN_TABLES_SHOTS

async function shot(page: Page, width: number, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  const height = await page.evaluate(() => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) + 80)
  await page.setViewportSize({ width, height })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${width}-${dark ? 'dark' : 'light'}-admin-tables.png`), animations: 'disabled', caret: 'hide' })
}

const headers = (page: Page, table: string) => page.getByRole('table', { name: table }).locator('thead th').evaluateAll((ths) => ths.filter((th) => th.checkVisibility()).map((th) => (th as HTMLElement).innerText))

test('Admin reads users and families with full column names on a wide screen and short ones on a phone', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const phone = info.project.name.startsWith('phone')
  if (phone) await page.setViewportSize({ width: 412, height: 915 })
  const { errors, unknown } = await boot(page, {
    tweak: (w) => {
      w.rpc.is_admin = true
      w.rpc.admin_allowlist = MOCK.emails
      w.rpc.admin_user_stats = MOCK.users
      w.rpc.admin_family_stats = MOCK.families
      w.rpc.admin_llm_spend = []
      w.rpc.admin_family_sous = MOCK.families.slice(0, 2).map((f, i) => ({ id: f.id, name: f.name, llm_enabled: i === 0, month_usd: i === 0 ? 1.9 : 0 }))
    },
    hash: '#indstillinger/admin',
  }, !phone)

  const users = page.getByRole('table', { name: 'Brugere' })
  await expect(users.getByRole('row')).toHaveCount(MOCK.users.length + 2)
  expect(await headers(page, 'Brugere')).toEqual(phone
    ? ['Bruger', 'Start', 'Aktiv', 'Bed', 'Lis', 'Sous', 'Varer', 'Af']
    : ['Bruger', 'Familie', 'Tilmeldt', 'Sidst aktiv', 'Bedømmelser', 'Lister', 'Sous-beskeder', 'Varer tilføjet', 'Varer krydset af', 'Push-enheder'])
  expect(await headers(page, 'Familier')).toEqual(phone
    ? ['Familie', 'Start', 'Medl', 'Plan', 'Midd']
    : ['Familie', 'Oprettet', 'Medlemmer', 'Madplaner', 'Middage'])
  await expect(users.getByRole('columnheader', { name: 'Bedømmelser' })).toHaveCount(1)

  const bo = users.getByRole('row', { name: /^bo / })
  await expect(bo.locator('td').nth(2)).toHaveText('16/12')
  const anna = users.getByRole('row', { name: /^anna\.proeve/ })
  await expect(anna.locator('td').nth(2)).toHaveText('15/12')
  await expect(anna.locator('td').nth(3)).toHaveText('12')
  await expect(anna.locator('td').nth(3)).toHaveAttribute('title', '3 anmeldelser')
  await expect(users.getByRole('row', { name: /^I alt/ }).locator('td').nth(3)).toHaveAttribute('title', '4 anmeldelser')

  const allow = page.getByRole('table', { name: 'Tilladte e-mails' })
  expect((await allow.boundingBox())!.width).toBeCloseTo((await users.boundingBox())!.width, 0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await page.locator('.admin-sheet').evaluateAll((ts) => ts.every((t) => t.scrollWidth <= t.parentElement!.clientWidth))).toBe(true)
  await shot(page, phone ? 412 : 1280, dark)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors).toEqual([])
})
