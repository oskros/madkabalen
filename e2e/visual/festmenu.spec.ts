import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { festWorld } from './festWorld'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.FEST_SHOTS

async function shot(page: Page, info: TestInfo, name: string, part?: Locator) {
  if (!SHOTS || !info.project.name.startsWith('phone')) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const path = join(SHOTS, `${name}-412-${dark}.png`)
  if (part) await part.screenshot({ path, animations: 'disabled', caret: 'hide' })
  else await page.screenshot({ path, animations: 'disabled', caret: 'hide' })
}

/** A tall window, so a long sheet is shot whole. */
async function tall(page: Page, info: TestInfo, height: number) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height })
}

test('Festmenuer: a seven-course menu from Ny menu, Byt, the do-ahead list and its own shopping list', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  if (phone) await page.setViewportSize({ width: 412, height: 915 })
  const { unknown, errors, settled, tables } = await boot(page, { tweak: festWorld, hash: '#madplan' }, !phone)

  await page.locator('.menu-tab').click()
  await dialog(page).getByRole('link', { name: 'Festmenuer' }).click()
  await expect(page).toHaveURL(/#festmenuer$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Festmenuer' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Kommende' }).getByRole('link', { name: /Fars 60 år/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tidligere' }).getByRole('link', { name: /Julefrokost/ })).toBeVisible()
  await settled()
  await shot(page, info, 'festmenuer-list')

  await page.getByRole('button', { name: 'Ny menu' }).click()
  const form = dialog(page)
  await expect(form.getByRole('heading', { name: 'Ny menu' })).toBeVisible()
  await expect(form.locator('output[aria-label="Gæster: ikke valgt"]')).toHaveText('Vælg')
  const starts = { Snacks: '0', Forret: '1', Mellemret: '0', Hovedret: '1', Ost: '0', Dessert: '1', 'Petit four': '0' }
  for (const [course, n] of Object.entries(starts)) await expect(form.locator(`output[aria-label="${course}"]`)).toHaveText(n)
  for (const [row, value] of [['Kost', 'Alt'], ['Spiser ikke', 'Koriander'], ['Allergier', 'Ingen'], ['Tema', 'Blandet']]) {
    await expect(form.getByRole('button', { name: `${row} ${value}`, exact: true })).toHaveAttribute('aria-expanded', 'false')
  }
  await expect(form.getByLabel('Køkken')).toHaveValue('')
  await form.getByRole('button', { name: 'Lav menu' }).click()
  await expect(form.getByRole('alert')).toHaveText('Udfyld navn, dato og gæster.')
  await expect(form.getByLabel('Navn')).toBeFocused()
  await form.getByLabel('Navn').fill('Nytår')
  await form.locator('input[type="date"]').fill('2026-12-31')
  await form.getByLabel('Kl.').selectOption('19:00')
  for (let i = 0; i < 5; i++) await form.getByRole('button', { name: 'Flere gæster' }).click()
  await tall(page, info, 1500)
  await settled()
  await shot(page, info, 'festmenuer-ny-menu')

  const tema = form.getByRole('group', { name: 'Tema' })
  await form.getByRole('button', { name: 'Tema Blandet' }).click()
  await expect(tema.getByRole('radio')).toHaveCount(3)
  await expect(tema.locator('.diet-option')).toHaveText(['Blandet', 'Fisk og skaldyr', 'Kød'])
  await tema.getByRole('radio', { name: 'Fisk og skaldyr' }).check()
  await expect(form.getByRole('button', { name: 'Tema Fisk og skaldyr' })).toBeVisible()
  await form.getByLabel('Køkken').selectOption('nordisk')
  await shot(page, info, 'festmenuer-ny-menu-tema')

  const kost = form.getByRole('group', { name: 'Kost' })
  await form.getByRole('button', { name: 'Kost Alt' }).click()
  await expect(kost.getByRole('radio', { name: /^Alt/ })).toBeChecked()
  await shot(page, info, 'festmenuer-ny-menu-kost')

  const skip = form.getByRole('group', { name: 'Spiser ikke' })
  await form.getByRole('button', { name: 'Spiser ikke Koriander' }).click()
  await expect(skip.getByRole('button', { name: 'Ingrediens' })).toBeVisible()
  await shot(page, info, 'festmenuer-ny-menu-spiser-ikke')
  await skip.getByRole('checkbox', { name: 'Fisk', exact: true }).check()
  await skip.getByRole('checkbox', { name: 'Skaldyr', exact: true }).check()
  await expect(form.getByRole('button', { name: 'Tema Blandet' }), 'no fish focus without fish or shellfish').toBeVisible()
  await expect(tema.getByRole('radio')).toHaveCount(2)
  await skip.getByRole('checkbox', { name: 'Skaldyr', exact: true }).uncheck()
  await skip.getByRole('checkbox', { name: 'Fisk', exact: true }).uncheck()
  await tema.getByRole('radio', { name: 'Fisk og skaldyr' }).check()

  await kost.getByRole('radio', { name: /^Vegansk/ }).check()
  await expect(form.getByRole('button', { name: 'Tema Blandet' })).toHaveCount(0)
  await expect(form.locator('.diet-fixed')).toHaveText('TemaBlandet')
  const honey = skip.getByRole('checkbox', { name: /^Honning/ })
  await expect(honey).toBeChecked()
  await expect(honey).toBeEnabled()
  await expect(skip.getByRole('checkbox', { name: /^Æg/ })).toBeDisabled()
  await honey.uncheck()
  await expect(kost.getByRole('radio', { name: /^Vegansk/ }), 'a vegan menu may keep honey').toBeChecked()
  await form.getByRole('button', { name: 'Kost Vegansk' }).click()
  await form.locator('.diet-fixed').scrollIntoViewIfNeeded()
  await shot(page, info, 'festmenuer-ny-menu-vegansk')
  await form.getByRole('button', { name: 'Kost Vegansk' }).click()
  await kost.getByRole('radio', { name: /^Alt/ }).check()
  await expect(honey).not.toBeChecked()
  await form.getByRole('group', { name: 'Tema' }).getByRole('radio', { name: 'Fisk og skaldyr' }).check()

  await form.getByRole('button', { name: 'Allergier Ingen' }).click()
  await expect(form.getByRole('group', { name: 'Allergier' }).getByRole('checkbox', { name: 'Nødder', exact: true })).toBeVisible()
  for (const course of ['Snacks', 'Mellemret', 'Ost', 'Petit four']) await form.getByRole('button', { name: `Flere: ${course}` }).click()

  await form.getByRole('button', { name: 'Lav menu' }).click()
  await expect(page).toHaveURL(/#festmenuer\/[\w-]+$/)
  const menuId = page.url().split('/').at(-1)!
  await expect(page.getByRole('heading', { level: 1, name: 'Nytår' })).toBeVisible()
  await expect(page.getByText('8 gæster', { exact: false }).first()).toBeVisible()
  for (const label of ['Snacks', 'Forret', 'Mellemret', 'Hovedret', 'Ost', 'Dessert', 'Petit four']) await expect(page.getByRole('region', { name: label })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ost' }).getByText('Ostebord ·')).toBeVisible()
  const forret = page.getByRole('region', { name: 'Forret' })
  await expect(forret.getByRole('button', { name: 'Jomfruhummer med dildmayo' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Hovedret' }).getByText('Helstegt torsk med sennepssauce')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dessert' }).getByText('Risalamande med kirsebærsauce')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mellemret' }).getByText('9 portioner')).toHaveCount(0)
  await expect(forret.locator('.fest-course-head .cat-badge.cat-fish'), 'the dish type badge as on the madplan, on the course line').toHaveText('Fisk')
  await expect(forret.locator('.cat-badge svg')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dessert' }).getByRole('img', { name: 'Dessert' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Petit four' }).getByRole('img', { name: 'Dessert' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ost' }).getByRole('img', { name: 'Ost' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dessert' }).getByText('Vegetar')).toHaveCount(0)
  await expect(page.locator('.fest-course-head .cat-badges'), 'one badge per course').toHaveCount(7)
  if (phone) {
    const head = (await forret.locator('.fest-course-name').boundingBox())!
    const badge = (await forret.locator('.fest-course-head .cat-badge').boundingBox())!
    expect(Math.abs(head.y + head.height / 2 - (badge.y + badge.height / 2)), 'badge on the course line').toBeLessThan(3)
  }
  expect(tables.menu_courses.length).toBe(7)
  await tall(page, info, 2000)
  await settled()
  await shot(page, info, 'festmenuer-menu')

  await forret.getByRole('button', { name: 'Byt' }).click()
  await expect(forret.getByText('Røget laks på rugbrød med peberrod')).toBeVisible()
  await expect(forret.getByRole('button', { name: 'Byt' })).toBeEnabled()
  await settled()
  await shot(page, info, 'festmenuer-byt', forret)

  await tall(page, info, 915)
  if (phone) {
    await page.getByRole('button', { name: 'Forbered' }).click()
    await expect(dialog(page).getByRole('heading', { name: 'Forbered' })).toBeVisible()
  }
  const ahead = phone ? dialog(page) : page.getByRole('complementary', { name: 'Forbered' })
  await expect(ahead.getByRole('heading', { name: /Man 28\. dec/ })).toBeVisible()
  await expect(ahead.getByRole('heading', { name: /Ons 30\. dec/ })).toBeVisible()
  await expect(ahead.getByText('Kog chutneyen, og hæld den på glas.')).toBeVisible()
  await settled()
  await shot(page, info, 'festmenuer-forbered')
  if (phone) await dialog(page).getByRole('button', { name: 'Luk' }).first().click()

  await page.getByRole('button', { name: 'Indkøbsliste' }).click()
  await expect(page).toHaveURL(/#lister\/[\w-]+$/)
  await expect(page.getByRole('heading', { name: 'Køb tor 31. dec' })).toBeVisible()
  const made = tables.shopping_lists.find((l) => l.name === 'Nytår')
  expect(made?.kind).toBe('dagligvarer')
  expect(tables.list_items.filter((i) => i.list_id === made?.id && i.buy_on === '2026-12-31').length).toBeGreaterThan(0)
  await expect(page.getByRole('link', { name: 'Festmenu: Nytår' })).toHaveAttribute('href', `#festmenuer/${menuId}`)
  await tall(page, info, 1500)
  await settled()
  await shot(page, info, 'festmenuer-indkobsliste')
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`#festmenuer/${menuId}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'Nytår' })).toBeVisible()

  await page.getByRole('button', { name: 'Mere' }).click()
  await page.getByRole('menuitem', { name: 'Redigér' }).click()
  const edit = dialog(page)
  await expect(edit.getByRole('heading', { name: 'Redigér menu' })).toBeVisible()
  await expect(edit.getByLabel('Navn')).toHaveValue('Nytår')
  await edit.getByRole('button', { name: 'Flere gæster' }).click()
  await edit.getByRole('button', { name: 'Gem' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('9 gæster').first()).toBeVisible()
  await expect(forret.getByText('Røget laks på rugbrød med peberrod')).toBeVisible()
  expect(tables.menus.find((m) => m.id === menuId)?.people).toBe(9)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Nytår' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Forret' }).getByText('Røget laks på rugbrød med peberrod')).toBeVisible()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('Festmenuer: an error offers Prøv igen, and a failed delete keeps the confirm open with its own message', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  if (phone) await page.setViewportSize({ width: 412, height: 915 })
  let fail = true
  const { settled, tables } = await boot(page, { tweak: festWorld, hash: '#madplan' }, !phone)
  await page.route(/rest\/v1\/menus\?/, (route) => (fail && route.request().method() === 'GET'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"x"}' })
    : route.fallback()))
  await page.evaluate(() => {
    location.hash = '#festmenuer'
  })
  await expect(page.getByRole('alert')).toContainText('Kunne ikke hente menuerne.')
  fail = false
  await page.getByRole('button', { name: 'Prøv igen' }).click()
  await page.getByRole('link', { name: /Fars 60 år/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Fars 60 år' })).toBeVisible()
  await settled()
  await page.route(/rest\/v1\/menus\?/, (route) => (route.request().method() === 'DELETE'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' })
    : route.fallback()))
  await page.getByRole('button', { name: 'Mere' }).click()
  await page.getByRole('menuitem', { name: 'Slet' }).click()
  await dialog(page).getByRole('button', { name: 'Slet', exact: true }).click()
  await expect(dialog(page).getByRole('alert')).toHaveText('Kunne ikke slette. Prøv igen.')
  await page.unroute(/rest\/v1\/menus\?/)
  await dialog(page).getByRole('button', { name: 'Slet', exact: true }).click()
  await expect(page).toHaveURL(/#festmenuer$/)
  expect(tables.menus.some((m) => m.id === 'm-fars')).toBe(false)
})
