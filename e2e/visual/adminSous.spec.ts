import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'

const SHOTS = process.env.ADMIN_SOUS_SHOTS

const FAMILIES = [
  { id: 'h-visual', name: 'Familien Visuel', llm_enabled: true, month_usd: 1.9025 },
  { id: 'h-2', name: 'Testesen', llm_enabled: true, month_usd: 0.0412 },
  { id: 'h-3', name: 'Hansen-Eksempel og børn', llm_enabled: false, month_usd: 0 },
  { id: 'h-4', name: 'Demo', llm_enabled: false, month_usd: 0 },
]

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `412-${dark ? 'dark' : 'light'}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

test('Admin turns Sous on and off per family and shows its month of cost', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const calls: { p_household: unknown; p_on: unknown }[] = []
  const { errors, unknown } = await boot(page, {
    tweak: (w) => {
      w.rpc.is_admin = true
      for (const fn of ['admin_allowlist', 'admin_user_stats', 'admin_family_stats', 'admin_llm_spend']) w.rpc[fn] = []
      w.rpc.admin_family_sous = FAMILIES
      w.rpc.admin_set_llm_enabled = (args) => {
        calls.push({ p_household: args.p_household, p_on: args.p_on })
        return args.p_on as boolean
      }
    },
    hash: '#indstillinger/admin',
  }, false)
  const section = page.locator('section[aria-labelledby="admin-sous"]')
  await section.scrollIntoViewIfNeeded()
  await expect(section.locator('.row-sub')).toHaveText('2 af 4')
  const visuel = section.getByRole('switch', { name: 'Sous for Familien Visuel' })
  const demo = section.getByRole('switch', { name: 'Sous for Demo' })
  await expect(visuel).toBeChecked()
  await expect(demo).not.toBeChecked()
  await expect(section.getByRole('row', { name: /^Familien Visuel/ }).getByRole('cell').first()).toHaveAttribute('title', '$1,90')

  const box = (await demo.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  await demo.click()
  await expect(demo).toBeChecked()
  await expect(section.locator('.row-sub')).toHaveText('3 af 4')
  await visuel.click()
  await expect(visuel).not.toBeChecked()
  expect(calls).toEqual([{ p_household: 'h-4', p_on: true }, { p_household: 'h-visual', p_on: false }])
  await shot(page, 'admin-sous', dark)

  await page.route('**/rest/v1/rpc/admin_set_llm_enabled', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'XX000', message: 'boom', details: null, hint: null }) }))
  await demo.click()
  await expect(section.getByRole('alert')).toBeVisible()
  await expect(demo).toBeChecked()
  await expect(section.locator('.row-sub')).toHaveText('2 af 4')
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors.filter((e) => !e.includes('500'))).toEqual([])
})
