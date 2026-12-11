import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { expect, test } from './fixtures'
import { wipe } from './accounts'
import { trackWrites } from './network'
import { observe } from './observe'
import { shooter } from './shots'
import { settingsSection, type SettingsSection } from './recipeFlow'

test.beforeAll(wipe)
test.afterAll(wipe)

const FAMILY = 'E2E'

const openSettings = (page: Page, section: SettingsSection = 'Familie') => settingsSection(page, section)

const familySection = (page: Page) => page.locator('#s-familie')
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Familienavn' })
const memberRows = (page: Page) => familySection(page).locator('.group').filter({ has: page.locator('.row.invite') }).locator('.row:not(.invite):not(.row-buttons):not(.row-confirm)')
const inviteCode = (page: Page) => familySection(page).locator('.row.invite .code')

async function members(page: Page) {
  return (await memberRows(page).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
}

test('login screen shows the Google button when signed out', async ({ browser }, info) => {
  const p = info.project.use
  const context = await browser.newContext({ baseURL: p.baseURL, viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.hasTouch, deviceScaleFactor: p.deviceScaleFactor, colorScheme: p.colorScheme, locale: p.locale, timezoneId: p.timezoneId, storageState: undefined })
  const page = await context.newPage()
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Madkabalen' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Fortsæt med Google' })).toBeVisible()
  await expect(page.locator('nav.tabs')).toHaveCount(0)
  await shooter(page, info, 'signed-out')('login screen')
  await context.close()
})

test('Log ud returns to the login screen and clears the local list data', async ({ browser }, info) => {
  const p = info.project.use
  const context = await browser.newContext({ baseURL: p.baseURL, viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.hasTouch, deviceScaleFactor: p.deviceScaleFactor, colorScheme: p.colorScheme, locale: p.locale, timezoneId: p.timezoneId, storageState: p.storageState as string })
  let revoked = 0
  await context.route('**/auth/v1/logout**', (route) => {
    revoked += 1
    return route.fulfill({ status: 204, body: '' })
  })
  const page = await context.newPage()
  const shot = shooter(page, info)
  await page.goto('./')
  await expect(page.locator('nav.tabs')).toBeVisible()
  await page.locator('nav.tabs').getByRole('link', { name: 'Lister', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Lister' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => /^madplan-(lists|people|list-queue|review-draft):/.test(k)).length)).toBeGreaterThan(0)
  await openSettings(page, 'Appen')
  await page.getByRole('button', { name: 'Log ud' }).click()
  await expect(page.getByRole('button', { name: 'Fortsæt med Google' })).toBeVisible()
  await shot('signed out')
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => /^madplan-(lists|people|list-queue|review-draft):|^sb-.*-auth-token/.test(k)))
  observe('local keys after Log ud', left)
  expect(left).toEqual([])
  expect(revoked).toBe(1)
  await context.close()
})

test('a member of a family with nothing set gets setup once, and every step can be skipped', async ({ browser }, info) => {
  const p = info.project.use
  const state = JSON.parse(readFileSync(p.storageState as string, 'utf8')) as { cookies: []; origins: { origin: string; localStorage: { name: string; value: string }[] }[] }
  for (const o of state.origins) o.localStorage = o.localStorage.filter((e) => !e.name.startsWith('madplan-onboarded:'))
  const context = await browser.newContext({ baseURL: p.baseURL, viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.hasTouch, deviceScaleFactor: p.deviceScaleFactor, colorScheme: p.colorScheme, locale: p.locale, timezoneId: p.timezoneId, storageState: state })
  const page = await context.newPage()
  const shot = shooter(page, info)
  const title = (name: string) => page.getByRole('heading', { level: 1, name })
  const back = page.getByRole('button', { name: 'Tilbage til forrige trin' })
  await page.goto('./')
  await expect(title('Kost')).toBeFocused()
  await expect(page.getByText('1 af 4')).toBeVisible()
  await expect(back).toHaveCount(0)
  await shot('setup diet')
  await page.getByRole('button', { name: 'Spring over' }).click()
  await expect(title('Allergier')).toBeFocused()
  await expect(back).toBeVisible()
  await back.click()
  await expect(title('Kost')).toBeFocused()
  await page.getByRole('button', { name: 'Spring over' }).click()
  await page.getByRole('button', { name: 'Spring over' }).click()
  await expect(title('Middagstid')).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Vi spiser kl.' })).toHaveValue('18:00')
  await page.getByRole('button', { name: 'Spring over' }).click()
  await expect(title('Påmindelser')).toBeFocused()
  await shot('setup reminders')
  await page.getByRole('button', { name: 'Ikke nu' }).click()
  await expect(page.locator('nav.tabs')).toBeVisible()
  await page.reload()
  await expect(page.locator('nav.tabs')).toBeVisible()
  await expect(title('Kost')).toHaveCount(0)
  await context.close()
})

test('both members see the family, its members and the invite code', async ({ page, second, openApp, shot, shotSecond }, info) => {
  test.skip(info.project.name.endsWith('-dark'), 'two-user flow runs in light only')
  await openApp()
  await openSettings(page)
  await expect(nameField(page)).toHaveValue(FAMILY)
  await expect(memberRows(page)).toHaveCount(2)
  const mine = await members(page)
  observe('members as e2e-1', mine)
  expect(mine.filter((m) => /dig$/.test(m))).toHaveLength(1)
  await expect(inviteCode(page)).toHaveText(/\S{4,}/)
  await expect(familySection(page).getByText(/^Gælder til \d+\. \w+/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Del link' })).toBeEnabled()
  await shot('family as e2e-1', { fullPage: true })

  await openApp(second)
  await openSettings(second)
  await expect(nameField(second)).toHaveValue(FAMILY)
  await expect(memberRows(second)).toHaveCount(2)
  const theirs = await members(second)
  observe('members as e2e-2', theirs)
  expect(theirs.filter((m) => /dig$/.test(m))).toHaveLength(1)
  expect(theirs).not.toEqual(mine)
  await expect(inviteCode(second)).toHaveText(await inviteCode(page).innerText())
  await shotSecond('family as e2e-2', { fullPage: true })
})

test('renaming the family shows to the other member, and Gem only shows when changed', async ({ page, second, openApp, shot, shotSecond }, info) => {
  test.skip(info.project.name.endsWith('-dark'), 'two-user flow runs in light only')
  await openApp()
  await openSettings(page)
  const save = familySection(page).getByRole('button', { name: 'Gem' })
  await expect(save).toHaveCount(0)
  await nameField(page).fill('E2E Prøve')
  await expect(save).toBeVisible()
  await shot('name edited')
  await save.click()
  await expect(page.getByRole('status').filter({ hasText: 'Navn gemt.' })).toBeVisible()
  await expect(save).toHaveCount(0)
  await shot('name saved')

  await openApp(second)
  await openSettings(second)
  await expect(nameField(second)).toHaveValue('E2E Prøve')
  await shotSecond('new name seen by e2e-2')

  await nameField(page).fill(FAMILY)
  await save.click()
  await expect(save).toHaveCount(0)
  await expect(nameField(page)).toHaveValue(FAMILY)
})

test('Hvem spiser med changes the portions', async ({ page, openApp, shot }) => {
  const writesDone = trackWrites(page)
  await openApp()
  await openSettings(page)
  const portions = familySection(page).locator('.portions')
  await expect(portions).toHaveText('2 portioner')
  await page.getByRole('button', { name: 'Flere voksne' }).click()
  await expect(portions).toHaveText('3 portioner')
  await page.getByRole('button', { name: '+ Tilføj barn' }).click()
  const age = page.getByRole('combobox', { name: 'Alder på barn 1' })
  await expect(age).toHaveValue('5')
  const withChild = await portions.innerText()
  await age.selectOption('12')
  await expect(portions).not.toHaveText(withChild)
  observe('portions', [{ adults: 3, childAt5: withChild, childAt12: await portions.innerText() }])
  await shot('three adults and a child')

  await page.getByRole('button', { name: 'Fjern barn 1' }).click()
  await page.getByRole('button', { name: 'Færre voksne' }).click()
  await expect(portions).toHaveText('2 portioner')
  await writesDone()
  await page.reload()
  await openSettings(page)
  await expect(familySection(page).locator('.portions')).toHaveText('2 portioner')
})

test('e2e-2 leaves, the old code is refused and the new code typed in joins again', async ({ page, second, openApp, shot, shotSecond }, info) => {
  test.skip(info.project.name.endsWith('-dark'), 'two-user flow runs in light only')
  await openApp()
  await openSettings(page)
  const oldCode = (await inviteCode(page).innerText()).trim()

  const remove = familySection(page).getByRole('button', { name: 'Fjern' })
  if (await remove.count()) {
    await remove.first().click()
    await expect(familySection(page).getByText(/^Fjern .+\? Invitationskoden skiftes også\.$/)).toBeVisible()
    await shot('remove member asks')
    await familySection(page).getByRole('button', { name: 'Annuller' }).click()
    await expect(familySection(page).getByText(/Invitationskoden skiftes også/)).toHaveCount(0)
  }

  await openApp(second)
  await openSettings(second, 'Appen')
  await second.getByRole('button', { name: 'Forlad familien' }).click()
  await expect(second.getByText('Du kan ikke se familiens madplaner, før nogen inviterer dig igen.')).toBeVisible()
  const confirm = second.locator('form.row-confirm').getByRole('button', { name: 'Forlad familien' })
  await expect(confirm).toBeDisabled()
  await second.getByRole('textbox', { name: `Skriv ${FAMILY} for at bekræfte` }).fill(FAMILY)
  await expect(confirm).toBeEnabled()
  await shotSecond('leave confirm')
  await confirm.click()

  const start = second.getByRole('group', { name: 'Kom i gang' })
  await expect(start.getByRole('button', { name: 'Har en kode' })).toHaveAttribute('aria-pressed', 'false')
  await expect(start.getByRole('button', { name: 'Ny familie' })).toHaveAttribute('aria-pressed', 'true')
  await expect(second.locator('nav.tabs')).toHaveCount(0)
  await shotSecond('onboarding')

  await page.reload()
  await openSettings(page)
  await expect(memberRows(page)).toHaveCount(1)
  observe('members after e2e-2 left', await members(page))
  await page.getByRole('button', { name: 'Ny kode' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Den gamle kode virker ikke mere.' })).toBeVisible()
  await expect(inviteCode(page)).not.toHaveText(oldCode)
  const newCode = (await inviteCode(page).innerText()).trim()
  observe('invite codes', [{ oldCode, newCode }])
  await shot('new code')

  await second.getByRole('group', { name: 'Kom i gang' }).getByRole('button', { name: 'Har en kode' }).click()
  const codeField = second.getByRole('textbox', { name: 'Invitationskode' })
  const join = second.getByRole('button', { name: 'Kom med' })
  await join.click()
  await expect(second.getByText('Skriv koden.')).toBeVisible()
  await codeField.fill(oldCode)
  await join.click()
  await expect(second.getByText('Koden virker ikke. Bed om en ny.')).toBeVisible()
  await shotSecond('old code refused')

  await codeField.fill(`  ${newCode.toLowerCase()} `)
  await join.click()
  const summary = second.getByRole('heading', { level: 1, name: 'Familiens indstillinger' })
  await expect(summary).toBeVisible()
  await expect(summary).toBeFocused()
  await expect(second.getByRole('group', { name: 'Allergier' })).toBeVisible()
  await shotSecond('joiner summary')
  await second.getByRole('button', { name: 'Spring over' }).click()
  await expect(second.getByRole('heading', { level: 1, name: 'Påmindelser' })).toBeVisible()
  await second.getByRole('button', { name: 'Ikke nu' }).click()
  await expect(second.locator('nav.tabs')).toBeVisible()
  await shotSecond('joined')
  await openSettings(second)
  await expect(nameField(second)).toHaveValue(FAMILY)
  await expect(memberRows(second)).toHaveCount(2)

  await page.reload()
  await openSettings(page)
  await expect(memberRows(page)).toHaveCount(2)
  observe('members after rejoin', await members(page))
  await shot('both members again')
})
