import type { Page } from '@playwright/test'
import { accounts, signIn, wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { cards, dataIssue, draftPlan, filterSheet, goTab, grid, openFilters, applyFilters, readSheet, results, sheet, shelf, type Card, type SheetInfo } from './recipeFlow'

test.describe.configure({ mode: 'serial' })
test.beforeAll(wipe)

const VEG_PROTEINS = ['Vegetar', 'Vegansk']
const EXCLUDED = /svamp|champignon|portobello|kantarel|karl johan|østershat|shiitake|koriander/i
const ALLERGENS = /selleri|sennep/i
const MEAT = /(?<!\p{L})(kylling\p{L}*|oksekød|svinekød|bacon|skinke|laks|torsk|rejer|hakket kød|lammekød|kalvekød)(?!\p{L})/iu

const section = (page: Page, name: string) => page.locator('section.settings-section').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) })
const chip = (page: Page, group: string, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name: new RegExp(`^\\W?\\s*${name}$`) })
const sourceRow = (page: Page, host: string) => page.getByRole('group', { name: `Hvor tit ${host} kommer med` })

let neverHost = ''

async function dishSheets(page: Page, names: string[]) {
  const out: SheetInfo[] = []
  for (const name of names) {
    await page.locator('li.day').getByRole('button', { name: new RegExp(`^(Tilbehør )?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first().click()
    const s = sheet(page)
    await expect(s.getByRole('status', { name: 'Henter opskrift' })).toHaveCount(0, { timeout: 15_000 })
    out.push(await readSheet(s))
    await page.keyboard.press('Escape')
    await expect(s).toBeHidden()
  }
  return out
}

test('section nav scrolls to each section', async ({ page, openApp, shot }, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'the section nav shows on desktop only')
  await openApp()
  await goTab(page, 'Indstillinger')
  await expect(page.getByRole('heading', { name: 'Opskriftskilder' })).toBeAttached()
  await expect(page.getByRole('switch', { name: 'Påmindelser på denne enhed' })).toBeAttached()
  const nav = page.getByRole('navigation', { name: 'Afsnit' })
  for (const name of ['Appen', 'Påmindelser', 'Madplan', 'Familie']) {
    await nav.getByRole('button', { name }).click()
    await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeInViewport()
    await shot(`afsnit ${name}`)
  }
})

test('info boxes open by tap or hover and close with Esc', async ({ page, openApp, shot }, info) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  const button = page.getByRole('button', { name: 'Om kost' })
  await button.scrollIntoViewIfNeeded()
  await button.click()
  const note = page.getByRole('note')
  await expect(note).toContainText('Rødt kød: okse, kalv, lam og vildt.')
  await shot('info kost')
  await page.keyboard.press('Escape')
  await expect(note).toHaveCount(0)
  if (info.project.name.startsWith('desktop')) {
    await page.getByRole('button', { name: 'Om allergier' }).hover()
    await expect(note).toContainText('Retter med dem foreslås aldrig')
    await page.mouse.move(5, 5)
    await expect(note).toHaveCount(0)
  }
})

test('vegetarian days in Konfigurér madplan give vegetarian dishes on those days', async ({ page, openApp, shot }) => {
  test.setTimeout(120_000)
  await openApp()
  const dishes = await draftPlan(page, 5, async (create) => {
    await create.getByRole('button', { name: 'Flere vegetardage' }).click()
    await create.getByRole('button', { name: 'Flere vegetardage' }).click()
    await expect(create.locator('output[aria-label="Vegetardage"]')).toHaveText('2')
  })
  await shot('madplan med vegetardage', { fullPage: true })
  const sheets = await dishSheets(page, dishes.flatMap((d) => (d.main ? [d.main] : [])))
  observe('plan with 2 vegetarian days', [...dishes, ...sheets])
  const vegDays = dishes.filter((d) => d.badge.includes('Vegetardag'))
  expect(vegDays).toHaveLength(2)
  for (const d of vegDays) expect.soft(d.badge, `${d.date} ${d.main}: vegetarian dish on a vegetarian day`).toMatch(/Vegetardag(Vegetar|Vegansk)/)
})

test('Kost presets fill Spiser ikke and one group can be added back', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  await chip(page, 'Kost', 'Vegansk').click()
  for (const g of ['Fisk', 'Skaldyr', 'Rødt kød', 'Fjerkræ', 'Svinekød', 'Mælkeprodukter', 'Æg', 'Honning']) {
    await expect(chip(page, 'Spiser ikke', g)).toHaveAttribute('aria-pressed', 'true')
  }
  await chip(page, 'Spiser ikke', 'Honning').click()
  await expect(chip(page, 'Spiser ikke', 'Honning')).toHaveAttribute('aria-pressed', 'false')
  for (const p of ['Alt', 'Pescetar', 'Vegetar', 'Vegansk']) await expect(chip(page, 'Kost', p)).toHaveAttribute('aria-pressed', 'false')
  await chip(page, 'Kost', 'Vegansk').scrollIntoViewIfNeeded()
  await shot('vegansk med honning')

  await chip(page, 'Kost', 'Vegetar').click()
  await expect(chip(page, 'Kost', 'Vegetar')).toHaveAttribute('aria-pressed', 'true')
  for (const g of ['Fisk', 'Skaldyr', 'Rødt kød', 'Fjerkræ', 'Svinekød']) await expect(chip(page, 'Spiser ikke', g)).toHaveAttribute('aria-pressed', 'true')
  for (const g of ['Mælkeprodukter', 'Æg', 'Honning']) await expect(chip(page, 'Spiser ikke', g)).toHaveAttribute('aria-pressed', 'false')
  await shot('vegetar')
})

test('allergies, excluded ingredients, dinner time, frozen fish and sources are saved', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  await chip(page, 'Allergier', 'Selleri').click()
  await chip(page, 'Allergier', 'Sennep').click()
  await expect(chip(page, 'Allergier', 'Selleri')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'Allergier', 'Sennep')).toHaveAttribute('aria-pressed', 'true')

  const avoid = page.getByRole('textbox', { name: 'Søg ingrediens til ekskluderede ingredienser' })
  await avoid.fill('svamp')
  await page.getByRole('button', { name: 'Tilføj Svampe (alle slags)' }).click()
  await avoid.fill('korian')
  await page.getByRole('button', { name: 'Tilføj Koriander', exact: true }).click()
  await page.keyboard.press('Escape')
  const chosen = page.getByRole('list', { name: 'Ekskluderede ingredienser' })
  await expect(chosen.getByRole('listitem')).toHaveText(['Svampe (alle slags)', 'Koriander'])
  await shot('ekskluderede')

  await expect(page.getByRole('combobox', { name: 'Vi spiser kl.', exact: true })).toHaveAttribute('id', 'dinner-time')
  await page.locator('select#dinner-time').selectOption('18:30')
  const fish = page.getByRole('switch', { name: 'Fisk fra frost' })
  await fish.click()
  await expect(fish).toBeChecked()

  const hosts = await page.locator('ul.sources .source-name').evaluateAll((els) => els.map((e) => e.firstChild?.textContent ?? ''))
  observe('source hosts', hosts)
  expect(hosts.length).toBeGreaterThan(3)
  neverHost = hosts.includes('valdemarsro.dk') ? 'valdemarsro.dk' : hosts[0]
  const less = hosts.find((h) => h !== neverHost)!
  const more = hosts.find((h) => h !== neverHost && h !== less)!
  await sourceRow(page, neverHost).getByRole('button', { name: 'Aldrig' }).click()
  await sourceRow(page, less).getByRole('button', { name: 'Mindre' }).click()
  await sourceRow(page, more).getByRole('button', { name: 'Mere' }).click()
  await expect(sourceRow(page, neverHost).getByRole('button', { name: 'Aldrig' })).toHaveAttribute('aria-pressed', 'true')
  await sourceRow(page, neverHost).scrollIntoViewIfNeeded()
  await shot('kilder')
  await page.waitForTimeout(500)
  observe('settings in force', [{ kost: 'vegetar', allergies: ['selleri', 'sennep'], avoid: ['svampe (alle slags)', 'koriander'], dinner: '18:30', frozenFish: true, sources: { aldrig: neverHost, mindre: less, mere: more } }])

  await openApp()
  await goTab(page, 'Indstillinger')
  await expect(chip(page, 'Kost', 'Vegetar')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'Allergier', 'Selleri')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('list', { name: 'Ekskluderede ingredienser' }).getByRole('listitem')).toHaveCount(2)
  await expect(page.locator('select#dinner-time')).toHaveValue('18:30')
  await expect(page.getByRole('switch', { name: 'Fisk fra frost' })).toBeChecked()
  await expect(sourceRow(page, neverHost).getByRole('button', { name: 'Aldrig' })).toHaveAttribute('aria-pressed', 'true')
  await expect(sourceRow(page, less).getByRole('button', { name: 'Mindre' })).toHaveAttribute('aria-pressed', 'true')
  await expect(sourceRow(page, more).getByRole('button', { name: 'Mere' })).toHaveAttribute('aria-pressed', 'true')
})

function checkCard(c: Card, where: string) {
  if (!VEG_PROTEINS.includes(c.protein) && c.protein !== 'Ret') dataIssue(`${where}: ${c.name} (${c.source}) shows as ${c.protein} to a vegetarian family`)
  if (EXCLUDED.test(c.name)) dataIssue(`${where}: ${c.name} (${c.source}) names an excluded ingredient`)
}

test('Opskrifter follows the settings: shelves and results skip what the family excludes', async ({ page, openApp, shot }) => {
  test.setTimeout(180_000)
  await openApp()
  await goTab(page, 'Opskrifter')
  const diet = page.getByRole('button', { name: 'Skjul fravalgt kost' })
  await expect(diet).toHaveAttribute('aria-pressed', 'true')
  await expect(shelf(page, 'Hurtigt i aften')).toBeVisible({ timeout: 20_000 })
  await shot('opskrifter med kost')

  for (const title of ['Hurtigt i aften', 'I sæson']) {
    const shown = await cards(shelf(page, title))
    observe(`shelf ${title} with settings`, shown)
    for (const c of shown) {
      checkCard(c, title)
      expect.soft(c.source, `${title}: ${c.name} is not from ${neverHost}`).not.toBe(neverHost)
    }
    const sheets: SheetInfo[] = []
    for (const c of shown.slice(0, 3)) {
      await shelf(page, title).getByRole('button').filter({ hasText: c.name }).first().click()
      await expect(sheet(page).getByRole('status', { name: 'Henter opskrift' })).toHaveCount(0, { timeout: 15_000 })
      const info = await readSheet(sheet(page))
      sheets.push(info)
      for (const line of info.ingredients) {
        if (EXCLUDED.test(line) || ALLERGENS.test(line)) dataIssue(`${title}: ${info.name} has "${line}"`)
      }
      await page.keyboard.press('Escape')
    }
    observe(`shelf ${title} sheets with settings`, sheets)
  }

  const filtered = await results(page)
  const shown = await cards(grid(page))
  observe('all recipes with settings, first page', [{ total: filtered.total }, ...shown])
  for (const c of shown) checkCard(c, 'Alle opskrifter')

  await diet.click()
  await expect(diet).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('Viser alle opskrifter, også med jeres allergier.')).toBeVisible()
  const everything = await results(page)
  expect(everything.total).toBeGreaterThan(filtered.total)
  await shot('uden kostfilter')
  await diet.click()
  await expect(page.getByText('Viser alle opskrifter, også med jeres allergier.')).toHaveCount(0)

  await openFilters(page)
  await filterSheet(page).getByLabel('Kilde').selectOption({ label: neverHost })
  const fromNever = await applyFilters(page)
  expect(fromNever, `${neverHost} is still findable`).toBeGreaterThan(0)
  await shot(`kilde ${neverHost} findes stadig`)
})

test('a new plan follows the settings', async ({ page, openApp, shot }) => {
  test.setTimeout(150_000)
  await openApp()
  const dishes = await draftPlan(page, 7)
  await shot('ny madplan med indstillinger', { fullPage: true })
  const names = dishes.flatMap((d) => [d.main, d.side].filter((n): n is string => Boolean(n)))
  const sheets = await dishSheets(page, names)
  observe('plan with settings', [...dishes, ...sheets])
  for (const d of dishes) {
    expect.soft(d.main, `${d.date}: a dish fits`).not.toBeNull()
    for (const m of d.meta) expect.soft(m, `${d.date}: not from ${neverHost}`).not.toContain(neverHost)
  }
  for (const info of sheets) {
    for (const line of info.ingredients) {
      if (EXCLUDED.test(line) || ALLERGENS.test(line) || MEAT.test(line)) dataIssue(`plan: ${info.name} has "${line}"`)
    }
  }
})

test('a failed save says so and puts the value back', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  const gluten = chip(page, 'Allergier', 'Gluten')
  await expect(gluten).toHaveAttribute('aria-pressed', 'false')
  await page.context().setOffline(true)
  try {
    await gluten.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Kunne ikke gemme. Prøv igen.' })).toBeVisible({ timeout: 15_000 })
    await expect(gluten).toHaveAttribute('aria-pressed', 'false')
    await gluten.scrollIntoViewIfNeeded()
    await shot('kunne ikke gemme')
  } finally {
    await page.context().setOffline(false)
  }
})

test('Chat med Sous off hides the Sous button for this person', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  const fab = page.locator('.chat-fab')
  await expect(fab).toBeVisible()
  const sw = page.getByRole('switch', { name: 'Chat med Sous' })
  await sw.click()
  await expect(sw).not.toBeChecked()
  await expect(fab).toHaveCount(0)
  await shot('sous slået fra')
  await goTab(page, 'Opskrifter')
  await expect(page.getByRole('button', { name: 'Spørg Sous' })).toHaveCount(0)
  await goTab(page, 'Indstillinger')
  await page.getByRole('switch', { name: 'Chat med Sous' }).click()
  await expect(page.getByRole('switch', { name: 'Chat med Sous' })).toBeChecked()
  await expect(fab).toBeVisible()
})

test('settings sections are all there', async ({ page, openApp }) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  for (const name of ['Familie', 'Madplan', 'Påmindelser', 'Appen']) await expect(section(page, name)).toHaveCount(1)
})

test('Indstillinger shows a setting Sous just changed without a reload', async ({ page, openApp, shot }, info) => {
  test.skip(info.project.name !== 'desktop-light', 'The resync does not depend on size or theme.')
  const { client } = await signIn('e2e-1')
  const sous = page.getByRole('dialog', { name: 'Sous' })
  const time = page.locator('select#dinner-time')
  await openApp()
  await goTab(page, 'Indstillinger')
  const from = await time.inputValue()
  const to = from === '18:30' ? '19:00' : '18:30'
  await page.route('**/functions/v1/chat', async (route) => {
    const { error } = await client.from('households').update({ dinner_time: to }).eq('id', accounts().household_id)
    if (error) throw new Error(error.message)
    await route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: `${JSON.stringify({ type: 'done', reply: 'Klaret.', changes: [{ kind: 'setting', field: 'dinner_time', label: 'Vi spiser kl.', from, to }], budget: { spent: 0, budget: 200000 } })}\n`,
    })
  })
  try {
    await page.locator('button.chat-fab').click()
    await expect(sous.getByText('Henter samtalen…')).toHaveCount(0)
    const field = sous.getByRole('textbox', { name: 'Besked til Sous' })
    await field.fill(`Vi spiser kl. ${to}`)
    await field.press('Enter')
    await expect(sous.locator('.change-card').getByRole('button', { name: 'Fortryd' })).toBeVisible()
    await sous.getByRole('button', { name: 'Luk' }).click()
    await expect(time).toHaveValue(to)
    await shot('dinner time after Sous')
  } finally {
    await client.from('households').update({ dinner_time: from }).eq('id', accounts().household_id)
  }
})
