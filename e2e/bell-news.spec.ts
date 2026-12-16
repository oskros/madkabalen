import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { wipe } from './accounts'
import { headlines, parseChangelog } from '../src/changelog'
import { ROOT } from './env'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { goTab, settingsSection } from './recipeFlow'

test.beforeAll(wipe)

const CHANGELOG = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')
const RELEASE = /^## (\d+\.\d+\.\d+) - \d{4}-\d{2}-\d{2}$/m.exec(CHANGELOG)!
const [LATEST] = parseChangelog(CHANGELOG)
const VERSION = LATEST.version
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
  const entry = notifs(page).locator('.notif.news')
  await expect(entry).toContainText(`Nyt i version ${VERSION}`)
  await expect(entry).toContainText(headlines(LATEST))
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
  await expect(notifs(page).locator('.notif')).toHaveCount(0)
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
  await expect(sheet.locator('.news-latest .news-highlights strong')).toHaveText(LATEST.highlights.map((h) => h.title))
  expect(await sheet.locator('.news-latest .news-highlights li').count()).toBeGreaterThan(0)
  await expect(sheet.locator('.news-latest .news-section').first()).toBeHidden()
  await shot('nyheder')
  await sheet.locator('.news-latest').getByRole('button', { name: /^Se alle \d+ ændringer$/ }).click()
  const kinds = await sheet.locator('.news-latest .news-section h4').allTextContents()
  observe('latest release sections', kinds)
  expect(kinds.length).toBeGreaterThan(0)
  for (const k of kinds) expect(['Nyt', 'Ændret', 'Rettet']).toContain(k)
  await expect(sheet.locator('.news-latest .news-section').first()).toBeVisible()
  await shot('nyheder alle')
  await expect(sheet.getByRole('heading', { name: 'Tidligere versioner' })).toBeVisible()
  const older = sheet.locator('.news-release-head')
  expect(await older.count()).toBeGreaterThan(0)
  await expect(older.first()).toHaveAttribute('aria-expanded', 'false')
  await older.first().click()
  await sheet.locator('.news-release').first().getByRole('button', { name: /^Se / }).click()
  await expect(sheet.locator('.news-release').first().locator('.news-section').first()).toBeVisible()
  await expect(sheet.getByText('Appen er i test og kan ændre sig.')).toBeAttached()
  const text = (await sheet.textContent()) ?? ''
  for (const line of UNRELEASED) expect.soft(text, `unreleased: ${line}`).not.toContain(plain(line))
  await sheet.getByText('Appen er i test og kan ændre sig.').scrollIntoViewIfNeeded()
  await shot('nyheder bund')
  await page.keyboard.press('Escape')

  await settingsSection(page, 'Appen')
  const row = page.getByRole('button', { name: /^Nyheder/ })
  await expect(row).toContainText(`Version ${VERSION}, testversion`)
  await row.click()
  await expect(news(page)).toBeVisible()
})

test('Påmindelser: blocked notifications list the reminders turned off, with how to turn them on', async ({ page, openApp, shot }) => {
  await openApp()
  await settingsSection(page, 'Påmindelser')
  await expect(page.getByText('Påmindelser er slået fra i browseren.')).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Påmindelser på denne enhed' })).toHaveCount(0)
  const kinds = ['Tø op', 'Forberedelse', 'Start madlavningen', 'Madplanen starter', 'Ændret madplan', 'Bedøm aftensmad', 'Nye varer']
  await expect(page.getByRole('switch', { name: 'Tø op', exact: true })).toBeDisabled()
  for (const k of kinds) {
    const sw = page.getByRole('switch', { name: k, exact: true })
    if (await sw.count()) await expect(sw).toBeDisabled()
  }
  await shot('påmindelser slået fra')
  const how = page.getByRole('button', { name: 'Sådan slår du dem til' })
  await how.click()
  await expect(how).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.reminder-help')).toContainText('tillad')
  await shot('sådan slår du dem til')
})
