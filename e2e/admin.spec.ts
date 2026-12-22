import type { Page, Route } from '@playwright/test'
import { expect, test } from './fixtures'
import { burger, burgerMenu } from './nav'
import { tab } from './plans'
import { MOCK } from './adminMock'

const STATS_USER = {
  family_id: 'f1', family: 'Familien Prøve', joined_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-12T10:00:00Z', last_active_at: '2026-12-13T18:00:00Z', onboarded: true,
  ratings: 3, comments: 1, chat_messages: 12, sous_requests: 14, lists: 2, items_added: 40, items_checked: 31, push_devices: 1, plans: 5, dinners: 28,
}
const FAMILY = { id: 'f1', name: 'Familien Prøve', created_at: '2026-12-01T10:00:00Z', members: 2, onboarded: 1, plans: 5, saved_plans: 4, trashed_plans: 0, dinners: 28, hidden_recipes: 2 }

type Mock = { admin: boolean; emails: { email: string; added_at: string; has_account: boolean }[]; added: string[]; removed: string[]; addError?: string }

async function mockAdmin(page: Page, admin: boolean): Promise<Mock> {
  const mock: Mock = {
    admin,
    emails: [
      { email: 'anna@example.test', added_at: '2026-12-01T09:00:00Z', has_account: true },
      { email: 'bo@example.test', added_at: '2026-12-05T09:00:00Z', has_account: false },
    ],
    added: [],
    removed: [],
  }
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  const denied = (route: Route) => json(route, { code: '42501', message: 'not an admin', details: null, hint: null }, 403)
  await page.route('**/rest/v1/rpc/is_admin', (r) => json(r, mock.admin))
  await page.route('**/rest/v1/rpc/admin_allowlist', (r) => (mock.admin ? json(r, mock.emails) : denied(r)))
  await page.route('**/rest/v1/rpc/admin_user_stats', (r) =>
    mock.admin ? json(r, [{ ...STATS_USER, email: 'anna@example.test' }, { ...STATS_USER, email: 'carl@example.test', ratings: 0, chat_messages: 0, onboarded: false }]) : denied(r))
  await page.route('**/rest/v1/rpc/admin_family_stats', (r) => (mock.admin ? json(r, [FAMILY]) : denied(r)))
  await page.route('**/rest/v1/rpc/admin_allowlist_add', (r) => {
    if (!mock.admin) return denied(r)
    if (mock.addError) return json(r, { code: mock.addError, message: 'refused', details: null, hint: null }, 400)
    const email = r.request().postDataJSON().p_email as string
    mock.added.push(email)
    mock.emails.unshift({ email, added_at: new Date().toISOString(), has_account: false })
    return json(r, email)
  })
  await page.route('**/rest/v1/rpc/admin_allowlist_remove', (r) => {
    if (!mock.admin) return denied(r)
    const email = r.request().postDataJSON().p_email as string
    mock.removed.push(email)
    mock.emails = mock.emails.filter((x) => x.email !== email)
    return r.fulfill({ status: 204 })
  })
  return mock
}

const adminLink = (page: Page) => burgerMenu(page).getByRole('link', { name: 'Admin', exact: true })

async function openAdmin(page: Page) {
  await burger(page).click()
  await adminLink(page).click()
}

test('a non-admin sees no Admin link, and the admin page shows nothing', async ({ page, openApp, shot }) => {
  await mockAdmin(page, false)
  await openApp()
  await burger(page).click()
  await expect(burgerMenu(page).getByRole('button', { name: 'Sådan virker Madkabalen' })).toBeVisible()
  await expect(adminLink(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.evaluate(() => { location.hash = '#indstillinger/admin' })
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()
  await expect(page.getByText('Ingen adgang.')).toBeVisible()
  await expect(page.getByText('Tilladte e-mails')).toHaveCount(0)
  await expect(page.getByText('anna@example.test')).toHaveCount(0)
  await shot('ingen adgang')
})

test('an admin manages the allowlist and reads the counts', async ({ page, openApp, shot }) => {
  const mock = await mockAdmin(page, true)
  await openApp()
  await openAdmin(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()

  const list = page.getByRole('table', { name: 'Tilladte e-mails' }).locator('tbody tr')
  await expect(list).toHaveCount(2)
  await expect(list.filter({ hasText: 'anna@example.test' })).toContainText('har konto')
  await expect(list.filter({ hasText: 'bo@example.test' })).toContainText('ingen konto')
  await shot('tilladte e-mails')

  const field = page.getByRole('textbox', { name: 'E-mail' })
  const add = page.getByRole('button', { name: 'Tilføj' })
  await field.fill('ikke en mail')
  await add.click()
  await expect(page.getByRole('alert')).toHaveText('Ugyldig e-mail.')
  await field.fill(' ANNA@example.test ')
  await add.click()
  await expect(page.getByRole('alert')).toHaveText('Står allerede på listen.')
  expect(mock.added).toEqual([])

  mock.addError = 'MP413'
  await field.fill('fuld@example.test')
  await add.click()
  await expect(page.getByRole('alert')).toHaveText('Listen er fuld.')
  mock.addError = undefined

  await field.fill('  Ny@Example.TEST ')
  await add.click()
  await expect(page.getByRole('status').filter({ hasText: 'Tilføjet.' })).toBeVisible()
  expect(mock.added).toEqual(['ny@example.test'])
  await expect(list).toHaveCount(3)
  await expect(list.first()).toContainText('ny@example.test')
  await expect(field).toHaveValue('')

  await page.getByRole('button', { name: 'Fjern bo@example.test' }).click()
  const confirm = page.getByRole('dialog', { name: 'Fjern bo@example.test?' })
  await expect(confirm).toContainText('Kun nye tilmeldinger stoppes.')
  await shot('fjern bekræft')
  await confirm.getByRole('button', { name: 'Annuller' }).click()
  await expect(confirm).toBeHidden()
  expect(mock.removed).toEqual([])
  await page.getByRole('button', { name: 'Fjern bo@example.test' }).click()
  await confirm.getByRole('button', { name: 'Fjern', exact: true }).click()
  await expect(confirm).toBeHidden()
  expect(mock.removed).toEqual(['bo@example.test'])
  await expect(list).toHaveCount(2)
  await expect(page.getByText('bo@example.test')).toHaveCount(0)

  const users = page.getByRole('table', { name: 'Brugere' })
  await expect(users.getByRole('row')).toHaveCount(4)
  const carl = users.getByRole('row', { name: /^carl/ })
  await expect(carl.getByRole('cell', { name: '1/12', exact: true })).toBeVisible()
  await expect(carl.getByRole('cell', { name: '40', exact: true })).toBeVisible()
  const total = users.getByRole('row', { name: /^I alt/ })
  await expect(total.getByRole('cell', { name: '13/12', exact: true }).first()).toBeVisible()
  await expect(total.getByRole('cell', { name: '3', exact: true }).first()).toHaveAttribute('title', '2 anmeldelser')
  await expect(total.getByRole('cell', { name: '12', exact: true })).toBeVisible()
  const families = page.getByRole('table', { name: 'Familier' })
  const family = families.getByRole('row', { name: /^Familien Prøve/ })
  await expect(family.getByRole('cell').nth(1)).toHaveText('2')
  await expect(family.getByRole('cell').nth(2)).toHaveText('5')
  await expect(families.getByRole('columnheader')).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await page.locator('.admin-sheet').evaluateAll((ts) => ts.every((t) => t.scrollWidth <= t.parentElement!.clientWidth))).toBe(true)
  await users.scrollIntoViewIfNeeded()
  await shot('brug')

  await page.getByRole('button', { name: 'Tilbage til Madplan' }).click()
  await expect(tab(page, 'Madplan')).toHaveAttribute('aria-current', 'page')
})

test('a full overview fits the screen without sideways scrolling', async ({ page, openApp, shot }) => {
  await page.route('**/rest/v1/rpc/is_admin', (r) => r.fulfill({ contentType: 'application/json', body: 'true' }))
  for (const [rpc, body] of [['admin_allowlist', MOCK.emails], ['admin_user_stats', MOCK.users], ['admin_family_stats', MOCK.families]] as const)
    await page.route(`**/rest/v1/rpc/${rpc}`, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) }))
  await openApp()
  await openAdmin(page)
  const users = page.getByRole('table', { name: 'Brugere' })
  await expect(users.getByRole('row')).toHaveCount(MOCK.users.length + 2)
  await expect(page.getByRole('table', { name: 'Familier' }).getByRole('columnheader', { name: 'Medlemmer' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await page.locator('.admin-sheet').evaluateAll((ts) => ts.every((t) => t.scrollWidth <= t.parentElement!.clientWidth))).toBe(true)

  const long = page.getByRole('button', { name: 'inviteret.men.ikke.tilmeldt@example.test', exact: true })
  await long.click()
  await expect(long).toHaveAttribute('aria-expanded', 'true')
  await shot('overblik')
})
