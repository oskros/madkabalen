import type { Page, Route } from '@playwright/test'
import { expect, test } from './fixtures'
import { settingsSection } from './recipeFlow'

const STATS_USER = {
  family: 'Familien Prøve', joined_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-12T10:00:00Z', last_active_at: '2026-12-13T18:00:00Z', onboarded: true,
  ratings: 3, comments: 1, chat_messages: 12, sous_requests: 14, lists: 2, items_added: 40, items_checked: 31, push_devices: 1,
  family_members: 2, plans: 5, saved_plans: 4, dinners: 28, hidden_recipes: 2,
}
const TOTALS = {
  users: 2, onboarded: 2, households: 1, allowlist: 2, plans: 5, saved_plans: 4, trashed_plans: 0, dinners: 28,
  ratings: 6, comments: 2, chat_messages: 24, sous_requests: 28, lists: 4, items: 80, push_devices: 2, hidden_recipes: 2,
}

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
  const denied = (route: Route) => json(route, { code: '42501', message: 'not an app admin', details: null, hint: null }, 403)
  await page.route('**/rest/v1/rpc/is_app_admin', (r) => json(r, mock.admin))
  await page.route('**/rest/v1/rpc/admin_allowlist', (r) => (mock.admin ? json(r, mock.emails) : denied(r)))
  await page.route('**/rest/v1/rpc/admin_user_stats', (r) =>
    mock.admin ? json(r, [{ ...STATS_USER, email: 'anna@example.test' }, { ...STATS_USER, email: 'carl@example.test', ratings: 0, chat_messages: 0 }]) : denied(r))
  await page.route('**/rest/v1/rpc/admin_totals', (r) => (mock.admin ? json(r, [{ ...TOTALS, allowlist: mock.emails.length }]) : denied(r)))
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

const adminLink = (page: Page) => page.getByRole('link', { name: 'Admin', exact: true })

test('a non-admin sees no Admin link, and the admin page shows nothing', async ({ page, openApp, shot }) => {
  await mockAdmin(page, false)
  await openApp()
  await settingsSection(page, 'Appen')
  await expect(page.getByRole('button', { name: 'Sådan virker Madkabalen' })).toBeVisible()
  await expect(adminLink(page)).toHaveCount(0)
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
  await settingsSection(page, 'Appen')
  await adminLink(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()

  const list = page.locator('section.settings-section').first().getByRole('listitem')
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
  await expect(confirm).toContainText('Konti, der findes, virker stadig.')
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

  await expect(page.getByRole('heading', { name: 'Brug', exact: true })).toBeVisible()
  const totals = page.locator('.admin-counts').first()
  await expect(totals.locator('div').filter({ hasText: 'Middage' })).toContainText('28')
  await expect(totals.locator('div').filter({ hasText: 'Tilladte' })).toContainText('2')
  const carl = page.locator('article').filter({ hasText: 'carl@example.test' })
  await expect(carl).toContainText('Familien Prøve')
  await expect(carl.locator('div').filter({ hasText: 'Varer tilføjet' })).toContainText('40')
  await carl.scrollIntoViewIfNeeded()
  await shot('brug')

  await page.getByRole('button', { name: 'Tilbage til Indstillinger' }).click()
  await expect(adminLink(page)).toBeVisible()
})
