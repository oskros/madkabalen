import type { Page } from '@playwright/test'
import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { goTab, listLines, makeReadyPlan, row, stageItems, synced } from './listFlow'
import { observe } from './observe'

test.describe.configure({ mode: 'serial' })
test.skip(({ colorScheme }) => colorScheme === 'dark', 'Sync does not depend on theme.')
test.beforeAll(wipe)
test.afterEach(async ({ page }) => {
  if (page.url().startsWith('http')) await synced(page)
})

const LIVE = { timeout: 8_000 }
const title = (page: Page) => page.getByRole('heading', { level: 1 })

async function addOne(page: Page, line: string, listName = 'Indkøb') {
  const wide = (page.viewportSize()?.width ?? 0) >= 900
  if (wide) {
    const field = page.getByRole('textbox', { name: `Tilføj til ${listName}` })
    await field.fill(line)
    await field.press('Enter')
    await field.press('Escape')
    return
  }
  await page.getByRole('button', { name: 'Tilføj', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: `Tilføj til ${listName}` })
  await sheet.getByRole('textbox', { name: 'Tilføj' }).fill(line)
  await sheet.getByRole('textbox', { name: 'Tilføj' }).press('Enter')
  await sheet.getByRole('button', { name: 'Færdig' }).click()
  await expect(sheet).toBeHidden()
}

async function openIndkob(page: Page) {
  await goTab(page, 'Lister')
  const card = page.getByRole('link', { name: /Indkøb/ })
  await expect(page.getByRole('heading', { level: 1, name: 'Indkøb' }).or(card)).toBeVisible()
  if (await card.isVisible()) await card.click()
  await expect(title(page)).toHaveText('Indkøb')
}

test('E14/E13: adds, checks and removals reach the other member within seconds, with who did it', async ({ page, second, openApp, shot, shotSecond }) => {
  await openApp()
  await openApp(second)
  await openIndkob(page)
  await openIndkob(second)

  await addOne(page, 'kaffe')
  await expect(row(page, 'kaffe')).toBeVisible()
  await expect(row(second, 'kaffe')).toBeVisible(LIVE)
  const arrived = second.locator('li.item-row.arrived', { has: row(second, 'kaffe') }).locator('.row-by')
  await expect(arrived, 'e2e-2 sees the line arrive with who added it').toHaveText(/\S/)
  const arrivedBy = (await arrived.textContent())?.trim()
  await expect(page.locator('.row-by')).toHaveCount(0)
  const avatar = second.locator('li.item-row', { has: row(second, 'kaffe') }).locator('.row-avatar')
  const addedBy = (await avatar.getAttribute('aria-label'))?.trim() ?? ''
  expect(addedBy, 'e2e-2 sees who added it').toMatch(/^Tilføjet af /)
  expect(addedBy).not.toMatch(/af (dig|en anden)$/)
  expect(addedBy).toBe(`Tilføjet af ${arrivedBy}`)
  await expect(avatar).toHaveText(/^\p{Lu}$/u)
  await expect(page.locator('li.item-row', { has: row(page, 'kaffe') }).locator('.row-avatar')).toHaveCount(0)
  await expect(page.locator('li.item-row', { has: row(page, 'kaffe') }).locator('.row-hint')).toHaveCount(0)
  await shot('kaffe tilføjet')
  await shotSecond('kaffe ses live')

  await addOne(second, '2 l mælk')
  await expect(row(page, 'mælk')).toBeVisible(LIVE)
  await expect(row(page, 'mælk')).toContainText('2 l')

  await row(second, 'kaffe').click()
  await expect(second.getByRole('button', { name: 'Købt (1)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Købt (1)' })).toBeVisible(LIVE)
  await page.getByRole('button', { name: 'Købt (1)' }).click()
  await expect(row(page.locator('.bought'), 'kaffe')).toHaveAttribute('aria-checked', 'true')
  await shot('kaffe købt af den anden')

  await row(page, 'mælk').click({ button: 'right' })
  await page.getByRole('dialog', { name: 'mælk' }).getByRole('button', { name: 'Fjern fra listen' }).click()
  await expect(row(page, 'mælk')).toHaveCount(0)
  await expect(row(second, 'mælk')).toHaveCount(0, LIVE)
  await synced(second)
  await shotSecond('mælk fjernet live')
})

test('E15: a private list never reaches the other member, not even live', async ({ page, second, openApp, shot, shotSecond }) => {
  await openApp()
  await openApp(second)
  await goTab(second, 'Lister')
  await openIndkob(page)
  await page.getByRole('button', { name: 'Tilbage til alle lister', exact: true }).click()
  await page.getByRole('button', { name: 'Ny liste' }).click()
  const sheet = page.getByRole('dialog', { name: 'Ny liste' })
  await sheet.getByRole('textbox', { name: 'Navn' }).fill('Gaveideer')
  await sheet.getByRole('button', { name: 'Gaver' }).click()
  await expect(sheet.getByRole('button', { name: 'Privat' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Opret' }).click()
  await expect(title(page)).toHaveText('Gaveideer')
  await addOne(page, 'strikkegarn', 'Gaveideer')
  await expect(row(page, 'strikkegarn')).toBeVisible()
  await shot('privat liste')

  await second.waitForTimeout(4_000)
  await expect(title(second)).toHaveText('Indkøb')
  await expect(second.getByText('Gaveideer')).toHaveCount(0)
  await second.getByRole('button', { name: 'Tilbage til alle lister', exact: true }).click()
  await expect(second.getByRole('button', { name: /^Ret / })).toHaveCount(1)
  await expect(second.getByText('Gaveideer')).toHaveCount(0)
  await shotSecond('oversigt uden privat liste')

  await openApp(second)
  await goTab(second, 'Lister')
  await expect(title(second)).toHaveText('Indkøb')
  await expect(second.getByText('Gaveideer')).toHaveCount(0)
})

test('E16: the other member deleting an open list shows "Listen findes ikke længere."', async ({ page, second, openApp, shot, shotSecond }) => {
  await openApp()
  await openApp(second)
  await goTab(page, 'Lister')
  await expect(title(page)).toHaveText('Lister')
  await page.getByRole('button', { name: 'Ny liste' }).click()
  const sheet = page.getByRole('dialog', { name: 'Ny liste' })
  await sheet.getByRole('textbox', { name: 'Navn' }).fill('Nytårsfest')
  await sheet.getByRole('button', { name: 'Fest' }).click()
  await sheet.getByRole('button', { name: 'Delt' }).click()
  await expect(sheet.getByText('For hele familien.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Opret' }).click()
  await expect(title(page)).toHaveText('Nytårsfest')
  await addOne(page, 'champagne', 'Nytårsfest')

  await goTab(second, 'Lister')
  await expect(second.getByRole('button', { name: 'Ret Nytårsfest' })).toBeVisible(LIVE)
  await expect(second.getByRole('button', { name: 'Ret Gaveideer' })).toHaveCount(0)
  const card = second.getByRole('link', { name: /Nytårsfest/ })
  await expect(card).toContainText('champagne')
  await shotSecond('delt liste i oversigt')
  await second.getByRole('button', { name: 'Ret Nytårsfest' }).click()
  const edit = second.getByRole('dialog', { name: 'Ret listen' })
  await expect(edit.getByText('kun ejeren kan ændre det')).toBeVisible()
  await expect(edit.getByRole('group', { name: 'Hvem kan se listen' })).toHaveCount(0)
  await edit.getByRole('button', { name: 'Slet listen' }).click()
  await edit.getByRole('button', { name: 'Slet Nytårsfest' }).click()
  await expect(second.getByRole('button', { name: 'Ret Nytårsfest' })).toHaveCount(0)
  await synced(second)

  await expect(page.getByText('Listen findes ikke længere.')).toBeVisible(LIVE)
  await shot('liste slettet af den anden')
})

test('B12 risk: both members open while the plan goes ready gives one line per ingredient', async ({ page, second, openApp, shot, shotSecond }) => {
  test.setTimeout(150_000)
  await openApp()
  await openApp(second)
  await openIndkob(second)
  await makeReadyPlan(page)
  await expect(second.getByText(/nye varer fra madplanen/)).toBeVisible({ timeout: 20_000 })
  await second.waitForTimeout(4_000)
  await shotSecond('nye varer hos den anden')
  await second.getByRole('button', { name: 'Se dem' }).click()
  const names: string[] = []
  for (;;) {
    const items = await stageItems(second)
    names.push(...items.map((i) => i.name))
    const next = second.getByRole('button', { name: /^Næste: / })
    if (!(await next.count())) break
    await next.click()
  }
  observe('review names seen by e2e-2', names)
  const dupes = names.filter((n, i) => names.indexOf(n) !== i)
  expect(dupes, 'no ingredient appears twice').toEqual([])
  await second.getByRole('button', { name: /^Tilføj \d+ til listen$|^Færdig$/ }).click()
  await second.getByRole('button', { name: 'Færdig' }).click()

  await openIndkob(page)
  const lines = await listLines(page)
  observe('list after both fed it', lines)
  const open = lines.filter((l) => !l.checked).map((l) => l.name)
  expect(open.filter((n, i) => open.indexOf(n) !== i)).toEqual([])
  await shot('indkøb efter to enheder')
})
