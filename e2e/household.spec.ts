import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { accounts, signIn, wipe } from './accounts'
import type { TestUser } from './env'
import { trackWrites } from './network'
import { observe } from './observe'
import { shooter } from './shots'
import { settingsSection, type SettingsSection } from './recipeFlow'

test.beforeAll(wipe)
test.afterAll(wipe)

const FAMILY = 'E2E'

/** Wipe marks both test users as done with setup; this makes one of them new to it again. */
async function clearOnboarded(user: TestUser) {
  const { client } = await signIn(user)
  const id = accounts().users.find((u) => u.key === user)!.id
  const { error } = await client.from('person_prefs').update({ onboarded_at: null }).eq('user_id', id)
  if (error) throw new Error(error.message)
}

const reminderDone = (page: Page) => page.getByRole('button', { name: /^(Spring over|Færdig)$/ })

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
    const asks = page.getByRole('dialog', { name: /^Fjern .+\?$/ })
    await expect(asks.getByText('Invitationskoden skiftes også.')).toBeVisible()
    await shot('remove member asks')
    await asks.getByRole('button', { name: 'Annuller' }).click()
    await expect(asks).toHaveCount(0)
  }

  await openApp(second)
  await openSettings(second, 'Appen')
  await second.getByRole('button', { name: 'Forlad familien' }).click()
  await expect(second.getByText('Du kan ikke se familiens madplaner, før nogen inviterer dig igen.')).toBeVisible()
  const confirm = second.getByRole('dialog', { name: 'Forlad familien?' }).getByRole('button', { name: 'Forlad familien' })
  await expect(confirm).toBeDisabled()
  await second.getByRole('textbox', { name: `Skriv ${FAMILY} for at bekræfte` }).fill(FAMILY)
  await expect(confirm).toBeEnabled()
  await shotSecond('leave confirm')
  await confirm.click()

  const start = second.getByRole('group', { name: 'Kom i gang' })
  await expect(start.getByRole('button', { name: 'Opret familie' })).toBeVisible()
  await expect(start.getByRole('button', { name: 'Har en kode' })).toBeVisible()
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

  await clearOnboarded('e2e-2')
  await codeField.fill(`  ${newCode.toLowerCase()} `)
  await join.click()
  const summary = second.getByRole('heading', { level: 1, name: 'Familiens indstillinger' })
  await expect(summary).toBeFocused()
  await expect(second.getByRole('button', { name: 'Tilbage til forrige trin' })).toHaveCount(0)
  await expect(second.getByText(/^1 af [12]$/)).toBeVisible()
  await shotSecond('joiner summary')
  await second.getByRole('button', { name: 'Næste' }).click()
  await expect(second.getByRole('heading', { level: 1, name: 'Påmindelser' })).toBeFocused()
  await expect(second.locator('.setup-kinds li strong')).toHaveText(['Tø op', 'Forberedelse', 'Start madlavningen'])
  await expect(second.getByText('Flere påmindelser under Indstillinger.')).toBeVisible()
  await reminderDone(second).click()
  await expect(second.locator('nav.tabs')).toBeVisible()
  await second.reload()
  await expect(second.locator('nav.tabs')).toBeVisible()
  await expect(summary).toHaveCount(0)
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

test('a new family gets setup once, right after it is made, and every step can be skipped', async ({ second, openApp, shotSecond }, info) => {
  test.skip(info.project.name.endsWith('-dark'), 'two-user flow runs in light only')
  await openApp(second)
  await openSettings(second, 'Appen')
  await second.getByRole('button', { name: 'Forlad familien' }).click()
  await second.getByRole('textbox', { name: `Skriv ${FAMILY} for at bekræfte` }).fill(FAMILY)
  await second.getByRole('dialog', { name: 'Forlad familien?' }).getByRole('button', { name: 'Forlad familien' }).click()
  await clearOnboarded('e2e-2')

  const creates: string[] = []
  second.on('request', (r) => { if (r.url().includes('/rest/v1/rpc/create_household')) creates.push(r.url()) })
  const title = (name: string) => second.getByRole('heading', { level: 1, name })
  const back = second.getByRole('button', { name: 'Tilbage til forrige trin' })
  const next = second.getByRole('button', { name: 'Næste' })
  const nameInput = second.getByRole('searchbox', { name: 'Familiens navn' })

  await expect(title('Madkabalen')).toBeVisible()
  await expect(second.getByText(/^\d af \d$/)).toHaveCount(0)
  await expect(nameInput).toHaveCount(0)
  await second.getByRole('button', { name: 'Opret familie' }).click()
  await expect(title('Familiens navn')).toBeVisible()
  await expect(second.getByText(/^1 af [56]$/)).toBeVisible()
  await expect(nameInput).toBeFocused()
  await back.click()
  await expect(second.getByRole('group', { name: 'Kom i gang' })).toBeVisible()
  await second.getByRole('button', { name: 'Opret familie' }).click()
  await next.click()
  await expect(second.getByText('Skriv et navn.')).toBeVisible()
  expect(creates).toHaveLength(0)
  await nameInput.fill('E2E Ny')
  await next.dblclick()
  await expect(title('Kost')).toBeFocused()
  await expect(second.getByText(/^2 af [56]$/)).toBeVisible()
  expect(creates).toHaveLength(1)
  await shotSecond('setup diet')

  await back.click()
  await expect(title('Familiens navn')).toBeVisible()
  await expect(nameInput).toHaveValue('E2E Ny')
  await expect(back).toHaveCount(0)
  await nameInput.fill('E2E Nyt')
  await next.click()
  await expect(title('Kost')).toBeFocused()
  await next.click()
  await expect(title('Allergier')).toBeFocused()
  await back.click()
  await expect(title('Kost')).toBeFocused()
  expect(creates).toHaveLength(1)

  await second.reload()
  await expect(title('Kost')).toBeVisible()
  await expect(second.getByText(/^2 af [56]$/)).toBeVisible()
  await next.click()
  await expect(title('Allergier')).toBeFocused()
  await next.click()
  await expect(title('Middagstid')).toBeFocused()
  await expect(second.getByRole('combobox', { name: 'Vi spiser kl.' })).toHaveValue('18:00')
  await expect(second.getByRole('combobox', { name: 'Maks tid' })).toHaveCount(0)
  await next.click()

  await expect(title('Hvor handler I?')).toBeFocused()
  const chains = second.getByRole('group', { name: 'Butikskæde' })
  await expect(chains.getByRole('button')).toHaveText(['Netto', 'Rema 1000', 'Lidl', 'Føtex', 'Bilka', 'SuperBrugsen', 'Kvickly', 'Meny', 'Ved ikke'])
  await expect(chains.locator('[aria-pressed="true"]')).toHaveCount(0)
  const chainSaved = (chain: string | null) => second.waitForResponse((r) => r.request().method() === 'PATCH'
    && r.url().includes('/rest/v1/households') && r.request().postDataJSON()?.store_chain === chain && r.ok())
  let saved = chainSaved('netto')
  await chains.getByRole('button', { name: 'Netto' }).click()
  await expect(chains.getByRole('button', { name: 'Netto' })).toHaveAttribute('aria-pressed', 'true')
  await saved
  saved = chainSaved(null)
  await chains.getByRole('button', { name: 'Ved ikke' }).click()
  await expect(chains.getByRole('button', { name: 'Ved ikke' })).toHaveAttribute('aria-pressed', 'true')
  await expect(chains.getByRole('button', { name: 'Netto' })).toHaveAttribute('aria-pressed', 'false')
  await saved
  await second.getByRole('button', { name: /^(Næste|Færdig)$/ }).click()
  if (await title('Påmindelser').count()) await reminderDone(second).click()
  await expect(second.locator('nav.tabs')).toBeVisible()

  await second.reload()
  await expect(second.locator('nav.tabs')).toBeVisible()
  await expect(title('Kost')).toHaveCount(0)
  await openSettings(second)
  await expect(nameField(second)).toHaveValue('E2E Nyt')
  expect(creates).toHaveLength(1)
})
