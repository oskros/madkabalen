import type { Page } from '@playwright/test'
import { accounts, signIn, wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { cards, dataIssue, draftPlan, filterSheet, goTab, grid, openFilters, applyFilters, readSheet, recipesTab, results, settingsSection, sheet, shelf, type Card, type SheetInfo } from './recipeFlow'

test.describe.configure({ mode: 'serial' })
test.beforeAll(wipe)

const VEG_PROTEINS = ['Vegetar', 'Vegansk']
const EXCLUDED = /svamp|champignon|portobello|kantarel|karl johan|østershat|shiitake|koriander/i
const ALLERGENS = /selleri|sennep/i
const MEAT = /(?<!\p{L})(kylling\p{L}*|oksekød|svinekød|bacon|skinke|laks|torsk|rejer|hakket kød|lammekød|kalvekød)(?!\p{L})/iu

const section = (page: Page, name: string) => page.locator('section.settings-section').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) })
const row = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) }).and(page.locator('[aria-expanded]'))
async function unfold(page: Page, name: string) {
  if (await row(page, name).getAttribute('aria-expanded') === 'false') await row(page, name).click()
  await expect(row(page, name)).toHaveAttribute('aria-expanded', 'true')
}
const diet = (page: Page, name: string) => page.getByRole('group', { name: 'Kost' }).getByRole('radio', { name: new RegExp(`^${name}`) })
const box = (page: Page, group: string, name: string) => page.getByRole('group', { name: group }).getByRole('checkbox', { name: new RegExp(`^${name}( |$)`) })
const sourceLevel = (page: Page, host: string) => page.getByRole('slider', { name: `Hvor tit ${host} kommer med` })
const LEVEL_KEYS = { aldrig: ['Home'], mindre: ['Home', 'ArrowRight'], normal: ['End', 'ArrowLeft'], mere: ['End'] }
async function setLevel(page: Page, host: string, level: keyof typeof LEVEL_KEYS) {
  const meter = sourceLevel(page, host)
  await meter.focus()
  for (const key of LEVEL_KEYS[level]) await meter.press(key)
  await expect(meter).toHaveAttribute('aria-valuetext', level[0].toUpperCase() + level.slice(1))
}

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
  await expect(page.getByText('Påmindelser er slået fra i browseren.')).toBeAttached()
  const nav = page.getByRole('navigation', { name: 'Afsnit' })
  for (const name of ['Appen', 'Påmindelser', 'Madplan', 'Familie']) {
    await nav.getByRole('button', { name }).click()
    await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeInViewport()
    await shot(`afsnit ${name}`)
  }
})

test('Madplan has two info boxes, Maks tid and Køb fisk på frost, which open by tap or hover and close with Esc', async ({ page, openApp, shot }, info) => {
  await openApp()
  await settingsSection(page, 'Madplan')
  await expect(page.locator('.info-btn')).toHaveCount(2)
  const fish = page.getByRole('switch', { name: 'Køb fisk på frost' })
  const fishOn = await fish.isChecked()
  await page.getByRole('button', { name: 'Om køb fisk på frost' }).click()
  await expect(page.getByRole('note')).toContainText('kommer på listen som frost')
  await expect(fish).toBeChecked({ checked: fishOn })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('note')).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Om maks tid' })
  await button.scrollIntoViewIfNeeded()
  await button.click()
  const note = page.getByRole('note')
  await expect(note).toContainText('Hver aften i en ny madplan starter her.')
  await shot('info maks tid')
  await page.keyboard.press('Escape')
  await expect(note).toHaveCount(0)
  if (info.project.name.startsWith('desktop')) {
    await page.mouse.move(5, 5)
    await button.hover()
    await expect(note).toContainText('Tid i alt')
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

test('Kost covers its groups, and an extra group stays when the diet changes', async ({ page, openApp, shot }) => {
  await openApp()
  await settingsSection(page, 'Madplan')
  await unfold(page, 'Kost')
  await unfold(page, 'Spiser ikke')
  await diet(page, 'Vegetar').check()
  for (const g of ['Fisk', 'Skaldyr', 'Rødt kød', 'Fjerkræ', 'Svinekød']) {
    await expect(box(page, 'Spiser ikke', g)).toBeChecked()
    await expect(box(page, 'Spiser ikke', g)).toBeDisabled()
    await expect(box(page, 'Spiser ikke', g)).toHaveAccessibleName(`${g} Dækket af Vegetar`)
  }
  for (const g of ['Mælkeprodukter', 'Æg', 'Honning']) await expect(box(page, 'Spiser ikke', g)).not.toBeChecked()

  await box(page, 'Spiser ikke', 'Æg').check()
  await expect(diet(page, 'Vegetar')).toBeChecked()
  await expect(row(page, 'Spiser ikke')).toContainText('Æg')
  await shot('vegetar uden æg')

  await diet(page, 'Pescetar').check()
  await expect(box(page, 'Spiser ikke', 'Fisk')).toBeEnabled()
  await expect(box(page, 'Spiser ikke', 'Fisk')).not.toBeChecked()
  await expect(box(page, 'Spiser ikke', 'Æg')).toBeChecked()

  await diet(page, 'Vegansk').check()
  for (const g of ['Fisk', 'Mælkeprodukter', 'Æg']) await expect(box(page, 'Spiser ikke', g)).toBeDisabled()
  await expect(box(page, 'Spiser ikke', 'Honning')).toHaveAccessibleName('Honning Valgfri i Vegansk')
  await expect(box(page, 'Spiser ikke', 'Honning')).toBeEnabled()
  await expect(box(page, 'Spiser ikke', 'Honning')).toBeChecked()
  await diet(page, 'Alt').check()
  for (const g of ['Fisk', 'Svinekød', 'Æg', 'Honning']) await expect(box(page, 'Spiser ikke', g)).not.toBeChecked()
})

test('allergies, excluded ingredients, dinner time, frozen fish and sources are saved', async ({ page, openApp, shot }) => {
  await openApp()
  await settingsSection(page, 'Madplan')
  await unfold(page, 'Kost')
  await diet(page, 'Vegetar').check()
  await expect(diet(page, 'Vegetar')).toBeChecked()
  await unfold(page, 'Allergier')
  await box(page, 'Allergier', 'Selleri').check()
  await box(page, 'Allergier', 'Sennep').check()
  await expect(box(page, 'Allergier', 'Selleri')).toBeChecked()
  await expect(box(page, 'Allergier', 'Sennep')).toBeChecked()
  await expect(row(page, 'Allergier')).toContainText('Selleri, Sennep')

  await unfold(page, 'Spiser ikke')
  const skip = page.getByRole('group', { name: 'Spiser ikke' })
  const addPill = skip.getByRole('button', { name: 'Ingrediens', exact: true })
  const avoid = page.getByRole('combobox', { name: 'Søg ingrediens, I ikke spiser' })
  await expect(avoid).toHaveCount(0)
  await addPill.click()
  await expect(avoid).toBeFocused()
  await avoid.fill('svamp')
  await page.getByRole('button', { name: 'Tilføj Svampe (alle slags)' }).click()
  await avoid.fill('korian')
  await page.getByRole('button', { name: 'Tilføj Koriander', exact: true }).click()
  await avoid.fill('olive')
  await page.getByRole('button', { name: 'Tilføj Oliven', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(avoid).toHaveCount(0)
  await expect(addPill).toBeVisible()
  const ingredients = skip.locator('button.chip.on')
  await expect(ingredients).toHaveText(['Svampe (alle slags)', 'Koriander', 'Oliven'])
  await shot('spiser ikke')
  await skip.getByRole('button', { name: 'Oliven' }).click()
  await expect(ingredients).toHaveText(['Svampe (alle slags)', 'Koriander'])

  await expect(page.getByRole('combobox', { name: 'Vi spiser kl.', exact: true })).toHaveAttribute('id', 'dinner-time')
  await page.locator('select#dinner-time').selectOption('18:30')
  const fish = page.getByRole('switch', { name: 'Køb fisk på frost' })
  await expect(fish).toHaveAccessibleDescription('Laks, torsk, sej, rejer')
  await fish.click()
  await expect(fish).toBeChecked()

  await expect(page.locator('ul.sources .source-name').first()).toBeVisible()
  const hosts = await page.locator('ul.sources .source-name').evaluateAll((els) => els.map((e) => e.firstChild?.textContent ?? ''))
  observe('source hosts', hosts)
  expect(hosts.length).toBeGreaterThan(3)
  neverHost = hosts.includes('valdemarsro.dk') ? 'valdemarsro.dk' : hosts[0]
  const less = hosts.find((h) => h !== neverHost)!
  const more = hosts.find((h) => h !== neverHost && h !== less)!
  const share = async (host: string) => {
    const text = await sourceLevel(page, host).locator('xpath=ancestor::li').locator('.row-sub').textContent()
    return text === 'ingen forslag' ? 0 : Number(/^ca\. (\d+)\u00a0% af forslagene$/.exec(text ?? '')![1])
  }
  const moreBefore = await share(more)
  await setLevel(page, neverHost, 'aldrig')
  await setLevel(page, less, 'mindre')
  await setLevel(page, more, 'mere')
  await expect(sourceLevel(page, neverHost).locator('xpath=ancestor::li')).toHaveClass(/level-aldrig/)
  expect(await share(neverHost)).toBe(0)
  expect(await share(more)).toBeGreaterThan(moreBefore)
  await sourceLevel(page, neverHost).scrollIntoViewIfNeeded()
  await shot('kilder')
  await page.waitForTimeout(500)
  observe('settings in force', [{ kost: 'vegetar', allergies: ['selleri', 'sennep'], avoid: ['svampe (alle slags)', 'koriander'], dinner: '18:30', frozenFish: true, sources: { aldrig: neverHost, mindre: less, mere: more } }])

  await openApp()
  await settingsSection(page, 'Madplan')
  await expect(row(page, 'Kost')).toContainText('Vegetar')
  await expect(row(page, 'Allergier')).toContainText('Selleri, Sennep')
  await expect(row(page, 'Spiser ikke')).toContainText('Svampe (alle slags), Koriander')
  await expect(page.locator('select#dinner-time')).toHaveValue('18:30')
  await expect(page.getByRole('switch', { name: 'Køb fisk på frost' })).toBeChecked()
  await expect(sourceLevel(page, neverHost)).toHaveAttribute('aria-valuetext', 'Aldrig')
  await expect(sourceLevel(page, less)).toHaveAttribute('aria-valuetext', 'Mindre')
  await expect(sourceLevel(page, more)).toHaveAttribute('aria-valuetext', 'Mere')
})

function checkCard(c: Card, where: string) {
  if (!VEG_PROTEINS.includes(c.protein) && c.protein !== 'Ret') dataIssue(`${where}: ${c.name} (${c.source}) shows as ${c.protein} to a vegetarian family`)
  if (EXCLUDED.test(c.name)) dataIssue(`${where}: ${c.name} (${c.source}) names an excluded ingredient`)
}

test('Opskrifter follows the settings: shelves and results skip what the family excludes', async ({ page, openApp, shot }) => {
  test.setTimeout(180_000)
  await openApp()
  await goTab(page, 'Opskrifter')
  const filterButton = page.getByRole('button', { name: /^Filtre/ })
  const wide = (page.viewportSize()?.width ?? 0) >= 1024
  if (!wide) await expect(filterButton).toHaveAccessibleName('Filtre, 1 valgt')
  await expect(page.getByText('Skjul fravalgt kost')).toHaveCount(wide ? 1 : 0)
  await recipesTab(page, 'Forslag')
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

  await recipesTab(page, 'Alle')

  const filtered = await results(page)
  const shown = await cards(grid(page))
  observe('all recipes with settings, first page', [{ total: filtered.total }, ...shown])
  for (const c of shown) checkCard(c, 'Alle opskrifter')

  const dietSwitch = (await openFilters(page)).getByRole('switch', { name: 'Skjul fravalgt kost' })
  await expect(dietSwitch).toBeChecked()
  await dietSwitch.click()
  await applyFilters(page)
  if (!wide) await expect(filterButton).toHaveAccessibleName('Filtre')
  await expect(page.getByRole('list', { name: 'Valgte filtre' })).toHaveCount(0)
  await expect(page.getByText('Viser også retter med jeres allergier.')).toBeVisible()
  const everything = await results(page)
  expect(everything.total).toBeGreaterThan(filtered.total)
  await shot('uden kostfilter')
  await (await openFilters(page)).getByRole('switch', { name: 'Skjul fravalgt kost' }).click()
  await applyFilters(page)
  await expect(page.getByText('Viser også retter med jeres allergier.')).toHaveCount(0)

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
  await settingsSection(page, 'Madplan')
  await unfold(page, 'Allergier')
  const gluten = box(page, 'Allergier', 'Gluten')
  await expect(gluten).not.toBeChecked()
  await page.context().setOffline(true)
  try {
    await gluten.click()
    await expect(page.getByRole('alert').filter({ hasText: 'Kunne ikke gemme. Prøv igen.' })).toBeVisible({ timeout: 15_000 })
    await expect(gluten).not.toBeChecked()
    await gluten.scrollIntoViewIfNeeded()
    await shot('kunne ikke gemme')
  } finally {
    await page.context().setOffline(false)
  }
})

test('a checklist row keeps its size on and off, and each tap saves once', async ({ page, openApp }, info) => {
  test.skip(info.project.name !== 'phone-light', 'Row sizes do not depend on theme, and the phone runs the same CSS.')
  await openApp()
  await settingsSection(page, 'Madplan')
  await unfold(page, 'Kost')
  await unfold(page, 'Allergier')
  const was = page.getByRole('group', { name: 'Kost' }).getByRole('radio', { checked: true })
  const wasName = (await was.evaluate((e) => e.closest('label')!.querySelector('span:not(.diet-box)')!.firstChild!.textContent!)).trim()
  const pick = ['Alt', 'Pescetar', 'Vegetar', 'Vegansk'].find((t) => t !== wasName)!
  const gluten = box(page, 'Allergier', 'Gluten')
  const glutenRow = gluten.locator('xpath=ancestor::label')
  await expect(gluten).not.toBeChecked()
  let saves = 0
  page.on('response', (r) => { if (r.url().includes('/rest/v1/households') && r.request().method() !== 'GET') saves++ })
  const off = await glutenRow.boundingBox()
  await diet(page, pick).check()
  await gluten.check()
  await expect(diet(page, pick)).toBeChecked()
  await expect(gluten).toBeChecked()
  const on = await glutenRow.boundingBox()
  await expect(glutenRow.locator('.diet-box svg path')).toHaveAttribute('d', 'M18 6 6 18M6 6l12 12')
  await gluten.uncheck()
  await diet(page, wasName).check()
  await expect(gluten).not.toBeChecked()
  await expect.poll(() => saves, { timeout: 15_000 }).toBe(4)
  expect([on!.width, on!.height]).toEqual([off!.width, off!.height])
})

test('Chat med Sous off hides the Sous button for this person', async ({ page, openApp, shot }) => {
  await openApp()
  await settingsSection(page, 'Appen')
  const fab = page.getByRole('button', { name: 'Spørg Sous', exact: true })
  await expect(fab).toBeVisible()
  const sw = page.getByRole('switch', { name: 'Chat med Sous' })
  await sw.click()
  await expect(sw).not.toBeChecked()
  await expect(fab).toHaveCount(0)
  await shot('sous slået fra')
  await goTab(page, 'Opskrifter')
  await expect(page.getByRole('button', { name: 'Spørg Sous' })).toHaveCount(0)
  await settingsSection(page, 'Appen')
  await page.getByRole('switch', { name: 'Chat med Sous' }).click()
  await expect(page.getByRole('switch', { name: 'Chat med Sous' })).toBeChecked()
  await expect(fab).toBeVisible()
})

test('Udseende overrides the OS theme on this device at once and survives a reload', async ({ page, openApp, shot }, info) => {
  const os = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const other = os === 'dark' ? 'light' : 'dark'
  const pick = other === 'dark' ? 'Mørk' : 'Lys'
  const root = page.locator('html')
  const metaColors = () => page.locator('meta[name="theme-color"]').evaluateAll((els) => els.map((e) => e.getAttribute('content')))
  await openApp()
  await settingsSection(page, 'Appen')
  const theme = page.getByRole('group', { name: 'Udseende' })
  await theme.scrollIntoViewIfNeeded()
  await expect(theme.getByRole('button', { name: 'Automatisk' })).toHaveAttribute('aria-pressed', 'true')
  await expect(root).toHaveAttribute('data-theme', os)

  await theme.getByRole('button', { name: pick }).click()
  await expect(theme.getByRole('button', { name: pick })).toHaveAttribute('aria-pressed', 'true')
  await expect(root).toHaveAttribute('data-theme', other)
  await expect(root).toHaveCSS('color-scheme', other)
  expect(await metaColors()).toEqual(Array(2).fill(other === 'dark' ? '#0D1714' : '#E4EBE6'))
  await shot(`udseende ${pick}`)

  await page.reload()
  await expect(root).toHaveAttribute('data-theme', other)
  await expect(theme.getByRole('button', { name: pick })).toHaveAttribute('aria-pressed', 'true')

  await theme.getByRole('button', { name: 'Automatisk' }).click()
  await expect(root).toHaveAttribute('data-theme', os)
  expect(await metaColors()).toEqual(['#E4EBE6', '#0D1714'])
  expect(await page.evaluate(() => localStorage.getItem('madplan-theme'))).toBeNull()
  await page.emulateMedia({ colorScheme: other })
  await expect(root).toHaveAttribute('data-theme', other)
})

test('settings sections are all there', async ({ page, openApp }, info) => {
  await openApp()
  await goTab(page, 'Indstillinger')
  const index = page.getByRole('navigation', { name: 'Afsnit' })
  for (const name of ['Familie', 'Madplan', 'Lister', 'Påmindelser', 'Appen']) {
    if (info.project.name.startsWith('desktop')) await expect(section(page, name)).toHaveCount(1)
    else await expect(index.getByRole('link', { name: new RegExp(`^${name}`) })).toHaveCount(1)
  }
})

test('on a phone each section opens on its own page and goes back to the list', async ({ page, openApp, shot }, info) => {
  test.skip(info.project.name.startsWith('desktop'), 'desktop shows every section on one page')
  await openApp()
  await goTab(page, 'Indstillinger')
  const index = page.getByRole('navigation', { name: 'Afsnit' })
  await expect(index.getByRole('link', { name: /^Familie/ })).toContainText(/\d+ voksn?e/)
  await shot('indstillinger oversigt')
  await index.getByRole('link', { name: /^Madplan/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Madplan' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Opskriftskilder' })).toBeVisible()
  await shot('indstillinger madplan')
  await page.getByRole('button', { name: 'Tilbage til Indstillinger', exact: true }).click()
  await expect(index).toBeVisible()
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
    await page.getByRole('button', { name: 'Spørg Sous', exact: true }).click()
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
