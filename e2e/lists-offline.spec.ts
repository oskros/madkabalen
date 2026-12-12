import type { Page } from '@playwright/test'
import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { goTab, listLines, queued, row, synced, rowLine } from './listFlow'
import { observe } from './observe'

test.describe.configure({ mode: 'serial' })
test.beforeAll(wipe)
test.afterEach(async ({ page }) => {
  if (page.url().startsWith('http')) await synced(page)
})

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const status = (page: Page) => page.locator('.lists-head').getByRole('status')
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 900

async function add(page: Page, lines: string[]) {
  if (wide(page)) {
    const field = page.getByRole('combobox', { name: 'Tilføj til Indkøb' })
    await field.click()
    for (const line of lines) {
      await field.fill(line)
      await field.press('Enter')
      await expect(field).toHaveValue('')
    }
    await field.press('Escape')
    return
  }
  await page.getByRole('button', { name: 'Tilføj vare', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Tilføj til Indkøb' })
  for (const line of lines) {
    await sheet.getByRole('searchbox', { name: 'Tilføj' }).fill(line)
    await sheet.getByRole('searchbox', { name: 'Tilføj' }).press('Enter')
    await expect(sheet.getByRole('searchbox', { name: 'Tilføj' })).toHaveValue('')
  }
  await sheet.getByRole('button', { name: 'Færdig' }).click()
  await expect(sheet).toBeHidden()
}


test('E17: offline edits wait with a count in the header and are sent when back online', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Lister')
  await expect(title(page)).toHaveText('Indkøb')
  await add(page, ['rugbrød', 'smør'])
  await expect(row(page, 'smør')).toBeVisible()
  await expect.poll(() => queued(page)).toBe(0)

  await page.context().setOffline(true)
  await expect(status(page)).toHaveText('Offline')
  await shot('offline')
  await add(page, ['kaffe', '1 l mælk'])
  await expect(row(page, 'kaffe')).toBeVisible()
  await expect(status(page)).toHaveText('Offline, 2 ændringer venter')
  await row(page, 'rugbrød').click()
  await expect(page.getByRole('button', { name: 'Købt (1)' })).toBeVisible()
  await expect(status(page)).toHaveText('Offline, 3 ændringer venter')
  await shot('offline med ændringer', { fullPage: true })
  // Tapping the status tries again; still offline, nothing is lost.
  await status(page).getByRole('button', { name: /Prøv igen\.$/ }).click()
  await expect(status(page)).toHaveText('Offline, 3 ændringer venter')

  await page.context().setOffline(false)
  await expect(status(page)).toHaveCount(0, { timeout: 15_000 })
  await expect.poll(() => queued(page), { timeout: 15_000 }).toBe(0)
  await shot('online igen')

  await openApp()
  await goTab(page, 'Lister')
  await expect(row(page, 'kaffe')).toBeVisible()
  await expect(rowLine(page, 'mælk')).toContainText('1 l')
  await expect(page.getByRole('button', { name: 'Købt (1)' })).toBeVisible()
  observe('Indkøb after offline edits', await listLines(page))
})

test('E19: changes made by the other member while offline arrive after reconnecting', async ({ page, second, openApp, shot, shotSecond }) => {
  test.skip(test.info().project.use.colorScheme === 'dark', 'Sync does not depend on theme.')
  await openApp()
  await openApp(second)
  await goTab(page, 'Lister')
  await goTab(second, 'Lister')
  await expect(row(page, 'kaffe')).toBeVisible()

  await page.context().setOffline(true)
  await expect(status(page)).toHaveText('Offline')
  await add(second, ['havregryn'])
  await row(second, 'kaffe').click()
  await expect(second.getByRole('button', { name: 'Købt (2)' })).toBeVisible()
  await shotSecond('ændret mens den anden er offline')
  await synced(second)
  await page.waitForTimeout(2_000)
  await expect(row(page, 'havregryn')).toHaveCount(0)

  await page.context().setOffline(false)
  await expect(row(page, 'havregryn')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Købt (2)' })).toBeVisible({ timeout: 15_000 })
  await shot('hentet efter offline')
})

test('E18: pulling the list down on a phone refreshes it', async ({ page, openApp, shot }) => {
  test.skip(wide(page), 'Pull to refresh is a phone gesture.')
  await openApp()
  await goTab(page, 'Lister')
  await expect(title(page)).toHaveText('Indkøb')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 195, y }] })
  await touch('touchStart', 200)
  for (let y = 210; y <= 520; y += 15) await touch('touchMove', y)
  await shot('trækker ned')
  await touch('touchEnd')
  await expect(page.locator('.lists-head').getByText('Opdateret')).toBeVisible()
  await shot('opdateret')
})
