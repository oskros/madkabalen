import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { wipe } from './accounts'
import { ROOT } from './env'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { goTab } from './recipeFlow'

test.beforeAll(wipe)

const CHANGELOG = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')
const RELEASE = /^## (\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})\n\n(.+)$/m.exec(CHANGELOG)!
const [, VERSION, , SUMMARY] = RELEASE
const UNRELEASED = CHANGELOG.slice(CHANGELOG.indexOf('## Næste version'), RELEASE.index).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2))
const plain = (s: string) => s.replace(/\*\*/g, '')

const bell = (page: Page) => page.getByRole('button', { name: /^Notifikationer/ })
const notifs = (page: Page) => page.getByRole('dialog', { name: 'Notifikationer' })
const news = (page: Page) => page.getByRole('dialog', { name: 'Nyheder' })

test('a new release shows under the bell, opens Nyheder and can be removed', async ({ page, openApp, shot }) => {
  await openApp()
  await expect(bell(page)).toHaveAccessibleName('Notifikationer, 1 nye')
  await shot('klokke med 1 ny')
  await bell(page).click()
  const entry = notifs(page).locator('li.notif.news')
  await expect(entry).toContainText(`Nyt i version ${VERSION}`)
  await expect(entry).toContainText(plain(SUMMARY))
  await expect(entry).toHaveClass(/\bnew\b/)
  await shot('notifikationer med nyhed')
  await page.keyboard.press('Escape')
  await expect(notifs(page)).toBeHidden()
  await expect(bell(page)).toHaveAccessibleName('Notifikationer')

  await bell(page).click()
  await expect(entry).toHaveClass(/\bread\b/)
  await entry.getByRole('button', { name: new RegExp(`^Nyt i version ${VERSION.replace(/\./g, '\\.')}`) }).click()
  await expect(notifs(page)).toBeHidden()
  await expect(news(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(news(page)).toBeHidden()

  await bell(page).click()
  await entry.getByRole('button', { name: 'Fjern' }).click()
  await expect(notifs(page).getByText('Intet nyt.')).toBeVisible()
  await expect(notifs(page).locator('li.notif')).toHaveCount(0)
  await shot('intet nyt')
  await page.keyboard.press('Escape')
  await expect(notifs(page)).toBeHidden()
  await page.waitForTimeout(500)

  await openApp()
  await bell(page).click()
  await expect(notifs(page).getByText('Intet nyt.')).toBeVisible()
})

test('Nyheder lists the latest release, older ones folded, never the unreleased notes', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  await page.getByRole('button', { name: `Nyt i version ${VERSION}` }).click()
  const sheet = news(page)
  await expect(sheet.getByRole('heading', { name: 'Nyheder' })).toBeVisible()
  await expect(sheet.locator('.news-meta')).toHaveText(new RegExp(`^Version ${VERSION.replace(/\./g, '\\.')}, \\d+\\. \\w+ \\d{4}$`))
  await expect(sheet.locator('.news-latest .news-summary')).toHaveText(plain(SUMMARY))
  const kinds = await sheet.locator('.news-latest .news-section h4').allTextContents()
  observe('latest release sections', kinds)
  expect(kinds.length).toBeGreaterThan(0)
  for (const k of kinds) expect(['Nyt', 'Ændret', 'Rettet']).toContain(k)
  await shot('nyheder')
  await expect(sheet.getByRole('heading', { name: 'Tidligere versioner' })).toBeVisible()
  const older = sheet.locator('details.news-release')
  expect(await older.count()).toBeGreaterThan(0)
  await expect(older.first()).not.toHaveAttribute('open', '')
  await older.first().locator('summary').click()
  await expect(older.first().locator('.news-section').first()).toBeVisible()
  await expect(sheet.getByText('Appen er i test og kan ændre sig.')).toBeAttached()
  const text = (await sheet.textContent()) ?? ''
  for (const line of UNRELEASED) expect.soft(text, `unreleased: ${line}`).not.toContain(plain(line))
  await sheet.getByText('Appen er i test og kan ændre sig.').scrollIntoViewIfNeeded()
  await shot('nyheder bund')
  await page.keyboard.press('Escape')

  const row = page.getByRole('button', { name: /^Nyheder/ })
  await expect(row).toContainText(`Version ${VERSION}, testversion`)
  await row.click()
  await expect(news(page)).toBeVisible()
})

test('Påmindelser: blocked notifications lock the device switch and the seven kinds', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  await page.getByRole('heading', { level: 2, name: 'Påmindelser' }).scrollIntoViewIfNeeded()
  const master = page.getByRole('switch', { name: 'Påmindelser på denne enhed' })
  await expect(master).toBeVisible()
  await expect(master).not.toBeChecked()
  await expect(page.getByText('Påmindelser er blokeret i browseren.')).toBeVisible()
  const kinds = ['Tø op', 'Forberedelse', 'Start madlavningen', 'Madplanen starter', 'Ændret madplan', 'Bedøm aftensmad', 'Nye varer']
  for (const k of kinds) await expect(page.getByRole('switch', { name: k, exact: true })).toBeDisabled()
  const states = await Promise.all(kinds.map(async (k) => ({ kind: k, on: await page.getByRole('switch', { name: k, exact: true }).isChecked() })))
  observe('reminder kinds while off', states)
  await shot('påmindelser slået fra')
  await page.getByRole('button', { name: 'Om tø op' }).click()
  await expect(page.getByRole('note')).toContainText('aftenen før')
  await shot('info tø op')
  await page.keyboard.press('Escape')
})
