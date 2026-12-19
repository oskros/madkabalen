import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { changeCount, headlines, parseChangelog, plainText, richParts, type Release } from '../../src/changelog'
import { ROOT } from '../env'
import { boot, dialog } from './harness'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.NEWS_SHOTS

const PHONE = { width: 412, height: 915 }
const RELEASES = parseChangelog(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'))
const [LATEST, PREVIOUS] = RELEASES
const shown = (r: Release) => r.highlights.map((h) => `${h.title}${plainText(h.text)}`)

const wideOf = (info: TestInfo) => !info.project.use.hasTouch

async function shot(page: Page, name: string, info: TestInfo) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = wideOf(info) ? '1280' : '412'
  const theme = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${size}-${theme}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

async function start(page: Page, info: TestInfo) {
  if (!wideOf(info)) await page.setViewportSize(PHONE)
  return boot(page, { hash: '#indstillinger' }, wideOf(info))
}

test('Nyheder leads with the highlights and folds the other changes behind one line', async ({ page }, info) => {
  await start(page, info)
  await page.locator('.news-pill').click()
  const sheet = dialog(page)
  const latest = sheet.locator('.news-latest')
  await expect(latest.locator('.news-highlights li')).toHaveText(shown(LATEST))
  const more = latest.getByRole('button', { name: `Se alle ${changeCount(LATEST)} ændringer` })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await expect(latest.locator('.news-section').first()).toBeHidden()
  await shot(page, 'nyheder', info)

  await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  await expect(latest.locator('.news-section li')).toHaveCount(changeCount(LATEST))
  await expect(latest.locator('.news-section').first()).toBeVisible()
  await shot(page, 'nyheder-alle', info)

  await more.click()
  await expect(latest.locator('.news-section').first()).toBeHidden()
  const older = sheet.locator('.news-release').first()
  await expect(older.locator('.news-gist')).toHaveText(headlines(PREVIOUS))
  await older.locator('.news-release-head').click()
  await expect(older.locator('.news-highlights li')).toHaveText(shown(PREVIOUS))
  await expect(older.locator('.news-section').first()).toBeHidden()
  await older.scrollIntoViewIfNeeded()
  await shot(page, 'nyheder-tidligere', info)
  await older.getByRole('button', { name: `Se alle ${changeCount(PREVIOUS)} ændringer` }).click()
  await expect(older.locator('.news-section').first()).toBeVisible()
})

const labelsIn = (r: Release) => [...r.highlights.map((h) => h.text), ...r.sections.flatMap((s) => s.items)].flatMap((t) => richParts(t).flatMap((p) => p.ui ?? []))

test('on-screen labels in the notes stand out, without their brackets, and a path reads with › between its steps', async ({ page }, info) => {
  const MARKED = RELEASES.find((r) => r.highlights.some((h) => richParts(h.text).some((p) => (p.ui?.length ?? 0) > 1)))!
  await start(page, info)
  await page.locator('.news-pill').click()
  const sheet = dialog(page)
  const body = MARKED === LATEST ? sheet.locator('.news-latest') : sheet.locator('.news-release').filter({ has: page.locator('.news-version').getByText(MARKED.version, { exact: true }) })
  if (MARKED !== LATEST) await body.locator('.news-release-head').click()
  await body.getByRole('button', { name: /^Se (alle \d+ ændringer|1 ændring)$/ }).click()
  await expect(body.locator('.news-ui-label')).toHaveText(labelsIn(MARKED))
  await expect(body.locator('.news-ui-sep').first()).toHaveAttribute('aria-hidden', 'true')
  const label = body.locator('.news-highlights .news-ui-label').first()
  const [labelWeight, textWeight] = await label.evaluate((el) => [el, el.closest('li')!.querySelector('span')!].map((x) => Number(getComputedStyle(x).fontWeight)))
  expect(labelWeight).toBeGreaterThan(textWeight)
  expect(await sheet.innerText()).not.toMatch(/[[\]]/)
  await shot(page, 'nyheder-etiketter', info)
})

test('a release without changes listed shows its highlights and no line to them', async ({ page }, info) => {
  const EMPTY = RELEASES.find((r) => !changeCount(r))!
  await start(page, info)
  await page.locator('.news-pill').click()
  const empty = dialog(page).locator('.news-release').filter({ has: page.locator('.news-version').getByText(EMPTY.version, { exact: true }) })
  await empty.locator('.news-release-head').click()
  await expect(empty.locator('.news-highlights li')).toHaveText(shown(EMPTY))
  await expect(empty.locator('.news-more')).toHaveCount(0)
})

test('the bell shows the release as one entry with its highlight headlines', async ({ page }, info) => {
  await start(page, info)
  await page.getByRole('button', { name: /^Notifikationer/ }).click()
  const entry = page.getByRole('dialog', { name: 'Notifikationer' }).locator('.notif.news')
  await expect(entry).toHaveCount(1)
  await expect(entry.locator('.notif-open')).toHaveText(`Nyt i version ${LATEST.version}${headlines(LATEST)}`)
  await expect(entry).not.toContainText('[')
  await shot(page, 'klokke', info)
})

test('the dot on the news pill shows until the news has been read', async ({ page }, info) => {
  await start(page, info)
  const pill = page.locator('.news-pill')
  await expect(pill).toHaveClass(/\bunread\b/)
  await pill.click()
  await dialog(page).getByRole('button', { name: /Luk/ }).first().click()
  await expect(pill).not.toHaveClass(/\bunread\b/)
  await page.reload()
  await expect(page.locator('.news-pill')).not.toHaveClass(/\bunread\b/)
})
