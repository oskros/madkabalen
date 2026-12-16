import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { findSelf } from './plans'
import type { Page } from '@playwright/test'
import { applyFilters, cards, dataIssue, draftPlan, closeSheet, filterColumn, filterSheet, goTab, grid, openFilters, openRecipe, recipeCard, recipesTab, results, search, shelf, type SheetInfo } from './recipeFlow'

test.beforeAll(wipe)

async function expectFilterButton(page: Page, name: string) {
  if (filterColumn(page)) await expect(page.getByRole('button', { name: /^Filtre/ })).toHaveCount(0)
  else await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
}

const VEGAN_MAIN = 'Persillerodssuppe med persilleolie, hvide bønner og grønkål'
const QUICK_MAX = 30
const SHELF_SIZE = 12

test('Hurtigt i aften: 12 dishes, each at most 30 min in total and without pre-prep', async ({ page, openApp, shot }) => {
  test.setTimeout(180_000)
  await openApp()
  await goTab(page, 'Opskrifter')
  await recipesTab(page, 'Forslag')
  const quick = shelf(page, 'Hurtigt i aften')
  await expect(quick).toBeVisible({ timeout: 20_000 })
  await expect(quick.getByText(`Højst ${QUICK_MAX} min`)).toBeVisible()
  await shot('opskrifter med hylder')
  const shown = await cards(quick)
  observe('quick shelf cards', shown)

  expect.soft(shown, 'the shelf fills its 12 places').toHaveLength(SHELF_SIZE)
  for (const c of shown) {
    expect.soft(c.minutes, `${c.name}: total time on the card`).not.toBeNull()
    expect.soft(c.minutes ?? Infinity, `${c.name}: total time on the card`).toBeLessThanOrEqual(QUICK_MAX)
    expect.soft(c.prep, `${c.name}: no hourglass`).toBeNull()
  }

  const opened: SheetInfo[] = []
  for (let i = 0; i < shown.length; i++) {
    const info = await openRecipe(page, recipeCard(quick, shown[i].name))
    opened.push(info)
    if (i < 4 || i === shown.length - 1) await shot(`hurtig ${i + 1} ${shown[i].name}`)
    expect.soft(info.total ?? Infinity, `${info.name}: total time on the sheet`).toBeLessThanOrEqual(QUICK_MAX)
    expect.soft(info.ahead, `${info.name}: no ahead time on the sheet`).toBeNull()
    expect.soft(info.prePrep, `${info.name}: no pre-prep or Natten over box`).toEqual([])
    await closeSheet(page)
  }
  observe('quick shelf sheets', opened)
})

test('I sæson: every dish carries produce in season, the note names the top ones', async ({ page, openApp, shot }) => {
  test.setTimeout(120_000)
  await openApp()
  await goTab(page, 'Opskrifter')
  await recipesTab(page, 'Forslag')
  const season = shelf(page, 'I sæson')
  await expect(season).toBeVisible({ timeout: 20_000 })
  const note = (await season.locator('.shelf-note').textContent()) ?? ''
  const shown = await cards(season)
  observe('season shelf', [{ note }, ...shown])
  expect(note.split(',').length).toBeGreaterThanOrEqual(1)
  expect(note.split(',').length).toBeLessThanOrEqual(3)
  expect(shown.length).toBeGreaterThan(0)
  expect(shown.length).toBeLessThanOrEqual(SHELF_SIZE)

  const quickNames = (await cards(shelf(page, 'Hurtigt i aften'))).map((c) => c.name)
  for (const c of shown) expect.soft(quickNames, `${c.name} is on one shelf only`).not.toContain(c.name)

  const opened: SheetInfo[] = []
  for (let i = 0; i < Math.min(4, shown.length); i++) {
    const info = await openRecipe(page, recipeCard(season, shown[i].name))
    opened.push(info)
    await shot(`sæson ${i + 1} ${shown[i].name}`)
    expect.soft(info.season, `${info.name}: shows what is in season`).toMatch(/ i sæson$/)
    await closeSheet(page)
  }
  observe('season shelf sheets', opened)
})

test('I sæson sheet: every item is a chip by kind, and a chip shows its recipes', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await recipesTab(page, 'Forslag')
  const season = shelf(page, 'I sæson')
  await expect(season).toBeVisible({ timeout: 20_000 })
  await season.locator('.season-btn').click()
  const sheet = page.getByRole('dialog', { name: /^I sæson i / })
  await expect(sheet.locator('.season-chips button').first()).toBeVisible()
  await expect(sheet.getByRole('button', { name: /Høstet nu|Fra lager/ })).toHaveCount(0)
  await shot('sæson-ark')
  const chips = await sheet.locator('.season-chips button').allTextContents()
  observe('season chips', chips)
  expect(new Set(chips).size, 'each item once').toBe(chips.length)

  const name = chips[0]
  await sheet.getByRole('button', { name, exact: true }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Fjern ${name}` })).toBeVisible()
  const found = await results(page)
  observe('season chip results', [{ name, ...found }])
  expect(found.total, `${name} has recipes`).toBeGreaterThan(0)
  await shot(`sæson-valgt ${name}`)
})

test('Jeres favoritter: only with three or more mains rated 4 or more', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await recipesTab(page, 'Forslag')
  await expect(shelf(page, 'Hurtigt i aften')).toBeVisible({ timeout: 20_000 })
  await expect(shelf(page, 'Jeres favoritter')).toHaveCount(0)

  const at = (h: number) => new Date(Date.UTC(2026, 11, 1, h)).toISOString()
  const rows = [
    { recipe_id: 'oksegryde-med-polenta', meal_type: 'main', rating: 5, updated_at: at(10) },
    { recipe_id: 'tandoorikylling-med-mangosalsa-og-ris', meal_type: 'main', rating: 4, updated_at: at(12) },
    { recipe_id: 'lammespyd-med-grillet-gr-nt', meal_type: 'main', rating: 5, updated_at: at(11) },
    { recipe_id: 'madpandekager-med-linser', meal_type: 'main', rating: 3, updated_at: at(13) },
    { recipe_id: 'hvid-pizza-med-ricotta-spinat-og-solt-rrede-tomater', meal_type: 'side', rating: 5, updated_at: at(14) },
  ]
  await page.route('**/rest/v1/rpc/household_recipe_ratings*', (route) => route.fulfill({ json: rows }))
  await openApp()
  await goTab(page, 'Opskrifter')
  await recipesTab(page, 'Forslag')
  const fav = shelf(page, 'Jeres favoritter')
  await expect(fav).toBeVisible({ timeout: 20_000 })
  await shot('favoritter')
  const shown = await cards(fav)
  observe('favourites shelf (mocked ratings)', [{ ratings: rows }, ...shown])
  expect(shown.map((c) => c.name)).toEqual(['Lammespyd med grillet grønt', 'Oksegryde med polenta', 'Tandoorikylling med mangosalsa og ris'])

  await page.route('**/rest/v1/rpc/household_recipe_ratings*', (route) => route.fulfill({ json: rows.slice(1) }))
  await openApp()
  await goTab(page, 'Opskrifter')
  await recipesTab(page, 'Forslag')
  await expect(shelf(page, 'Hurtigt i aften')).toBeVisible({ timeout: 20_000 })
  await expect(shelf(page, 'Jeres favoritter')).toHaveCount(0)
})

test('search follows the text, shows a count and says when nothing fits', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  const all = await results(page)
  expect(all.total).toBeGreaterThan(10_000)

  const found = await search(page, 'jordskok')
  expect(found.text).toMatch(/^[\d.]+ opskrift(er)?$/)
  expect(found.total).toBeGreaterThan(0)
  expect(found.total).toBeLessThan(all.total)
  await expect(shelf(page, 'Hurtigt i aften')).toHaveCount(0)
  await shot('søgning jordskok')
  const shown = await cards(grid(page))
  observe('search jordskok', shown)
  expect(shown.length).toBe(Math.min(found.total, shown.length))
  expect(shown.filter((c) => /jordskok/i.test(c.name)).length, 'most hits name the word').toBeGreaterThan(shown.length / 2)

  const none = await search(page, 'qxzqxzqx')
  expect(none.text).toBe('Ingen opskrifter passer.')
  await expect(grid(page)).toHaveCount(0)
  await shot('ingen opskrifter')

  await page.getByPlaceholder('Søg opskrifter').fill('')
  await page.waitForTimeout(400)
  expect((await results(page)).total).toBe(all.total)
  await recipesTab(page, 'Forslag')
  await expect(shelf(page, 'Hurtigt i aften')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByPlaceholder('Søg opskrifter')).toHaveCount(0)
})

test('Vis flere appends the next page of results', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  const { total } = await search(page, 'kylling')
  const first = await grid(page).locator('.recipe-card').count()
  expect(first).toBeGreaterThan(0)
  expect(total).toBeGreaterThan(first)
  const more = page.getByRole('button', { name: /^Vis flere \([\d.]+ tilbage\)$/ })
  await expect(more).toHaveText(`Vis flere (${(total - first).toLocaleString('da-DK')} tilbage)`)
  const names = (await cards(grid(page))).map((c) => c.name)
  await more.click()
  await expect(grid(page).locator('.recipe-card')).toHaveCount(Math.min(total, first * 2), { timeout: 15_000 })
  const after = (await cards(grid(page))).map((c) => c.name)
  expect(after.slice(0, first)).toEqual(names)
  await more.scrollIntoViewIfNeeded()
  await shot('vis flere')
})

test('cards show a clean name, protein, total time and site', async ({ page, openApp }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await results(page)
  const shown = await cards(grid(page))
  observe('first page of all recipes', shown)
  for (const c of shown) {
    expect.soft(c.name, 'no serving count in the name').not.toMatch(/\(\d+(\s*-\s*\d+)?\s*pers\.?\)\s*$/i)
    expect.soft(c.protein).not.toBe('')
    expect.soft(c.time, `${c.name}: time or Tid ukendt`).toMatch(/^\d+ min$|^Tid ukendt$/)
  }
})

test('filters constrain results: kategori, tid, kilde, kost, ingredienser, slags ret', async ({ page, openApp, shot }) => {
  test.setTimeout(240_000)
  await openApp()
  await goTab(page, 'Opskrifter')
  const all = await results(page)

  const f = await openFilters(page)
  await shot('filtre')
  await f.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Tilbehør' }).click()
  await expect(f.getByRole('group', { name: 'Slags ret' })).toHaveCount(0)
  const sides = await applyFilters(page)
  expect(sides).toBeLessThan(all.total)
  expect((await results(page)).total).toBe(sides)
  await expectFilterButton(page, 'Filtre, 1 valgt')
  await expect(page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: 'Fjern Tilbehør' })).toBeVisible()
  await expect(shelf(page, 'Hurtigt i aften')).toHaveCount(0)
  await shot('tilbehør valgt')
  observe('filter Tilbehør', await cards(grid(page)))

  await openFilters(page)
  await filterSheet(page).getByLabel('Tid').selectOption({ label: 'Højst 15 min' })
  await applyFilters(page)
  await results(page)
  const quickSides = await cards(grid(page))
  observe('filter Tilbehør + Højst 15 min', quickSides)
  expect(quickSides.length).toBeGreaterThan(0)
  for (const c of quickSides) expect.soft(c.minutes ?? Infinity, `${c.name}: at most 15 min`).toBeLessThanOrEqual(15)
  await expectFilterButton(page, 'Filtre, 2 valgt')
  await shot('tilbehør og 15 min')
  for (const c of quickSides.slice(0, 2)) {
    const info = await openRecipe(page, recipeCard(grid(page), c.name))
    expect.soft(info.total ?? Infinity, `${info.name}: sheet total at most 15 min`).toBeLessThanOrEqual(15)
    await closeSheet(page)
  }

  await page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: 'Nulstil' }).click()
  await expectFilterButton(page, 'Filtre')
  expect((await results(page)).total).toBe(all.total)

  await openFilters(page)
  const source = filterSheet(page).getByLabel('Kilde')
  const hosts = (await source.locator('option').allTextContents()).filter((h) => h !== 'Alle')
  expect(hosts.length).toBeGreaterThan(3)
  const host = hosts.includes('valdemarsro.dk') ? 'valdemarsro.dk' : hosts[0]
  await source.selectOption({ label: host })
  await applyFilters(page)
  await results(page)
  const fromHost = await cards(grid(page))
  observe(`filter Kilde ${host}`, fromHost)
  for (const c of fromHost) expect.soft(c.source, c.name).toBe(host)
  await shot(`kilde ${host}`)
  await page.getByRole('button', { name: `Fjern ${host}` }).click()

  await openFilters(page)
  await filterSheet(page).getByLabel('Kost').selectOption({ label: 'Vegansk' })
  await applyFilters(page)
  await results(page)
  const vegan = await cards(grid(page))
  observe('filter Vegansk', vegan)
  for (const c of vegan) expect.soft(c.protein, `${c.name}: vegan card`).toBe('Vegansk')
  await shot('vegansk')
  const veganSheets: SheetInfo[] = []
  for (const c of vegan.slice(0, 3)) {
    const info = await openRecipe(page, recipeCard(grid(page), c.name))
    veganSheets.push(info)
    for (const line of info.ingredients) if (/(?<!\p{L})(kylling|oksekød|bacon|laks|torsk|rejer|smør|fløde|mælk|ost|æg|honning)(?!\p{L})/iu.test(line)) dataIssue(`Vegansk filter: ${info.name} has "${line}"`)
    await closeSheet(page)
  }
  observe('filter Vegansk sheets', veganSheets)
  await page.getByRole('button', { name: 'Fjern Vegansk' }).click()

  await openFilters(page)
  await filterSheet(page).getByRole('combobox', { name: 'Søg ingrediens, der skal være med' }).fill('lak')
  const options = filterSheet(page).locator('.add-list .add-hit')
  await expect(options.first()).toBeVisible({ timeout: 10_000 })
  const names = await options.locator('.add-name').allTextContents()
  observe('ingredient suggestions for "lak"', names)
  expect(names[0].toLowerCase()).toMatch(/^lak/)
  await shot('ingrediensforslag lak')
  await filterSheet(page).getByRole('button', { name: 'Tilføj Laks', exact: true }).click()
  await expect(filterSheet(page).getByRole('list', { name: 'Skal indeholde' }).getByText('Laks')).toBeVisible()
  await applyFilters(page)
  await results(page)
  const salmon = await cards(grid(page))
  observe('filter ingredient laks', salmon)
  expect(salmon.length).toBeGreaterThan(0)
  const salmonSheets: SheetInfo[] = []
  for (const c of salmon.slice(0, 3)) {
    const info = await openRecipe(page, recipeCard(grid(page), c.name))
    salmonSheets.push(info)
    expect.soft(info.ingredients.join('\n'), `${info.name}: has laks`).toMatch(/laks/i)
    await closeSheet(page)
  }
  observe('filter ingredient laks sheets', salmonSheets)
  await page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: 'Fjern Laks' }).click()

  await openFilters(page)
  await filterSheet(page).getByRole('group', { name: 'Slags ret' }).getByRole('button', { name: 'Suppe' }).click()
  await expect(filterSheet(page).getByRole('group', { name: 'Slags ret' }).getByRole('button', { name: 'Suppe' })).toHaveAttribute('aria-pressed', 'true')
  await applyFilters(page)
  await results(page)
  const soups = await cards(grid(page))
  observe('filter Slags ret Suppe', soups)
  expect(soups.filter((c) => /suppe/i.test(c.name)).length, 'most are soups by name').toBeGreaterThan(soups.length / 2)
  await shot('suppe')
})

test('every Kategori, Kost, Protein and I sæson finds recipes: the app and browse_recipes agree on filter values', async ({ page, openApp }) => {
  test.setTimeout(180_000)
  await openApp()
  await goTab(page, 'Opskrifter')
  await results(page)
  const kinds = (await (await openFilters(page)).getByRole('group', { name: 'Kategori' }).getByRole('button').allTextContents()).filter((k) => k !== 'Alle')
  expect(kinds.length).toBeGreaterThan(5)
  if (filterColumn(page)) await filterSheet(page).getByRole('button', { name: /^Vis alle \(\d+\)$/ }).first().click()
  else await page.keyboard.press('Escape')
  for (const kind of kinds) {
    await openFilters(page)
    await filterSheet(page).getByRole('group', { name: 'Kategori' }).getByRole('button', { name: kind, exact: true }).click()
    expect(await applyFilters(page), kind).toBeGreaterThan(0)
    await expect(page.getByText('Det gik ikke. Prøv igen.')).toHaveCount(0)
    expect((await results(page)).total, kind).toBeGreaterThan(0)
    await page.getByRole('button', { name: `Fjern ${kind}` }).click()
  }

  const totals = new Map<string, number>()
  for (const pill of ['Kost', 'Protein']) {
    const labels = (await (await openFilters(page)).getByLabel(pill).locator('option').allTextContents()).filter((o) => o !== 'Alle')
    expect(labels.length, pill).toBeGreaterThan(2)
    if (!filterColumn(page)) await page.keyboard.press('Escape')
    for (const label of labels) {
      await openFilters(page)
      await filterSheet(page).getByLabel(pill).selectOption({ label })
      expect(await applyFilters(page), `${pill} ${label}`).toBeGreaterThan(0)
      await expect(page.getByText('Det gik ikke. Prøv igen.')).toHaveCount(0)
      totals.set(label, (await results(page)).total)
      expect(totals.get(label), `${pill} ${label}`).toBeGreaterThan(0)
      await page.getByRole('button', { name: `Fjern ${label}` }).click()
    }
  }
  expect(totals.get('Pescetar'), 'Pescetar keeps vegetarian dishes as well as fish').toBeGreaterThan(totals.get('Vegetar')!)

  await openFilters(page)
  await filterSheet(page).getByLabel('Sæson').selectOption({ label: 'I sæson' })
  expect(await applyFilters(page)).toBeGreaterThan(0)
  await expect(page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: 'Fjern I sæson' })).toBeVisible()
  await page.getByRole('button', { name: 'Fjern I sæson' }).click()
  await expectFilterButton(page, 'Filtre')
})

test('Børn: Børnevenlig and Også måske send p_kid, show one chip and count as one filter', async ({ page, openApp, shot }) => {
  const KID_TOTAL = { yes: 2, maybe: 3 } as const
  const sent: (string | null)[] = []
  await page.route('**/rest/v1/rpc/browse_recipes*', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    const kid = (body.p_kid as keyof typeof KID_TOTAL | undefined) ?? null
    sent.push(kid)
    if (!kid) return route.continue()
    const { p_kid: _, ...rest } = body
    const rows = (await (await route.fetch({ postData: JSON.stringify({ ...rest, p_offset: 0 }) })).json()) as Record<string, unknown>[]
    const n = Number(body.p_offset ?? 0) > 0 ? 0 : KID_TOTAL[kid]
    route.fulfill({ json: rows.slice(0, n).map((r) => ({ ...r, total: KID_TOTAL[kid] })) })
  })
  await openApp()
  await goTab(page, 'Opskrifter')
  await results(page)
  expect(sent.every((k) => k === null), 'no p_kid until the filter is on').toBe(true)

  const kids = (await openFilters(page)).getByRole('group', { name: 'Børn' })
  await expect(kids.getByRole('button', { name: 'Også måske' })).toHaveCount(0)
  await kids.getByRole('button', { name: 'Børnevenlig' }).click()
  await expect(kids.getByRole('button', { name: 'Børnevenlig' })).toHaveAttribute('aria-pressed', 'true')
  await expect(kids.getByRole('button', { name: 'Også måske' })).toHaveAttribute('aria-pressed', 'false')
  expect(await applyFilters(page)).toBe(KID_TOTAL.yes)
  expect((await results(page)).total).toBe(KID_TOTAL.yes)
  expect(sent).toContain('yes')
  const chips = page.getByRole('list', { name: 'Valgte filtre' })
  await expect(chips.getByRole('button', { name: 'Fjern Børnevenlig', exact: true })).toBeVisible()
  await expectFilterButton(page, 'Filtre, 1 valgt')

  await (await openFilters(page)).getByRole('group', { name: 'Børn' }).getByRole('button', { name: 'Også måske' }).click()
  await shot('børnevenlig og måske')
  expect(await applyFilters(page)).toBe(KID_TOTAL.maybe)
  expect(sent).toContain('maybe')
  await expect(chips.getByRole('button', { name: 'Fjern Børnevenlig + måske' })).toBeVisible()
  await expectFilterButton(page, 'Filtre, 1 valgt')

  const before = sent.length
  await chips.getByRole('button', { name: 'Fjern Børnevenlig + måske' }).click()
  await results(page)
  expect(sent.length).toBeGreaterThan(before)
  expect(sent.slice(before).every((k) => k === null), 'removing the chip drops p_kid').toBe(true)
  await expectFilterButton(page, 'Filtre')
})

test('in the sheet nothing applies until "Vis N opskrifter" is pressed', async ({ page, openApp }) => {
  test.skip(filterColumn(page), 'the desktop filter column applies at once')
  await openApp()
  await goTab(page, 'Opskrifter')
  const all = await results(page)
  await openFilters(page)
  await filterSheet(page).getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Dessert' }).click()
  await expect(filterSheet(page).getByRole('button', { name: /^Vis [\d.]+ opskrift/ })).toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('Escape')
  await expect(filterSheet(page)).toBeHidden()
  expect((await results(page)).total).toBe(all.total)
  await expect(page.getByRole('button', { name: 'Filtre', exact: true })).toBeVisible()
})

test('the desktop filter column applies at once, and Kategori and Slags ret open with Vis alle', async ({ page, openApp, shot }) => {
  test.skip(!filterColumn(page), 'phones use the filter sheet')
  await openApp()
  await goTab(page, 'Opskrifter')
  const all = await results(page)
  const column = await openFilters(page)
  await expect(page.getByRole('button', { name: /^Filtre/ })).toHaveCount(0)
  const pastRows = async (group: string, chip: string) => {
    const g = column.getByRole('group', { name: group })
    const [box, b] = await Promise.all([g.boundingBox(), g.getByRole('button', { name: chip, exact: true }).boundingBox()])
    return b!.y >= box!.y + box!.height
  }
  expect(await pastRows('Slags ret', 'Bowl'), 'Bowl is past the two rows').toBe(true)
  await column.getByRole('button', { name: 'Vis alle (16)' }).click()
  await expect.poll(() => pastRows('Slags ret', 'Bowl')).toBe(false)

  expect(await pastRows('Kategori', 'Morgenmad'), 'Morgenmad is past the two rows').toBe(true)
  await column.getByRole('button', { name: 'Vis alle (12)' }).click()
  await expect.poll(() => pastRows('Kategori', 'Morgenmad')).toBe(false)
  await column.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Morgenmad' }).click()
  await column.getByRole('button', { name: 'Vis færre' }).click()
  await expect(column.getByRole('button', { name: 'Vis alle (12)' })).toBeVisible()
  expect(await pastRows('Kategori', 'Morgenmad'), 'the chosen Kategori stays in view').toBe(false)
  await expect(column.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Morgenmad' })).toHaveAttribute('aria-pressed', 'true')
  await column.getByRole('button', { name: 'Vis alle (12)' }).click()

  await column.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Dessert' }).click()
  const desserts = await applyFilters(page)
  expect(desserts).toBeLessThan(all.total)
  await expect(page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: 'Fjern Dessert' })).toBeVisible()
  await shot('filterkolonne dessert')
})

test('a dense chip in the desktop filter column keeps its width on and off', async ({ page, openApp }, info) => {
  test.skip(info.project.name !== 'desktop-light', 'The dense chips show in the desktop filter column only.')
  await openApp()
  await goTab(page, 'Opskrifter')
  const column = await openFilters(page)
  const kid = column.getByRole('button', { name: 'Børnevenlig', exact: true })
  await expect(kid).toHaveClass(/\bdense\b/)
  await expect(kid).toHaveAttribute('aria-pressed', 'false')
  const off = (await kid.boundingBox())!.width
  await kid.click()
  await expect(kid).toHaveAttribute('aria-pressed', 'true')
  const on = (await kid.boundingBox())!.width
  console.log(`dense chip width off ${off} on ${on}`)
  await kid.click()
  await expect(kid).toHaveAttribute('aria-pressed', 'false')
  expect(on).toBe(off)
})

test('a search that finds nothing offers other words', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await results(page)
  const none = await search(page, 'kyling qxzqxzqx')
  expect(none.total).toBe(0)
  const retry = page.getByRole('group', { name: 'Prøv' })
  await expect(retry.getByRole('button').first()).toBeVisible({ timeout: 15_000 })
  const words = await retry.getByRole('button').allTextContents()
  observe('retry words for "kyling qxzqxzqx"', words)
  expect(words, 'the ingredient spelled like the typo').toContain('kylling')
  expect(words[0]).not.toBe('kyling')
  await expect(shelf(page, 'Hurtigt i aften')).toHaveCount(0)
  await shot('ingen opskrifter, prøv')
  await retry.getByRole('button').first().click()
  await expect(page.getByPlaceholder('Søg opskrifter')).toHaveValue(words[0])
  await page.waitForTimeout(400)
  expect((await results(page)).total).toBeGreaterThan(0)
})

test('sort: Hurtigst by total time, Navn alphabetically', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'kartoffel')

  await openFilters(page)
  await filterSheet(page).getByLabel('Sortér').selectOption({ label: 'Hurtigst' })
  await applyFilters(page)
  await results(page)
  const fast = await cards(grid(page))
  observe('sort Hurtigst, search kartoffel', fast)
  const times = fast.map((c) => c.minutes).filter((m): m is number => m != null)
  expect(times.length).toBeGreaterThan(5)
  expect(times).toEqual([...times].sort((a, b) => a - b))
  await shot('hurtigst')

  await openFilters(page)
  await filterSheet(page).getByLabel('Sortér').selectOption({ label: 'Navn' })
  await applyFilters(page)
  await results(page)
  const byName = (await cards(grid(page))).map((c) => c.name)
  observe('sort Navn, search kartoffel', byName)
  const collate = new Intl.Collator('da', { sensitivity: 'base' })
  const misplaced = byName.filter((n, i) => i > 0 && collate.compare(byName[i - 1], n) > 0)
  expect.soft(misplaced, 'names out of order').toEqual([])
  await shot('navn')
})

test('a vegan dish on a vegetarian day is not marked as breaking it', async ({ page, openApp, shot }) => {
  await openApp()
  await draftPlan(page, 2, async (create) => {
    await create.getByRole('button', { name: 'Flere vegetardage' }).click()
  })
  const vegDay = page.locator('li.day').filter({ hasText: 'Vegetardag' })
  await findSelf(page, vegDay)
  await page.getByPlaceholder('Søg opskrifter').fill(VEGAN_MAIN)
  await recipeCard(page, VEGAN_MAIN).click()
  await page.getByRole('button', { name: /^Brug til / }).click()
  const day = page.locator('li.day').filter({ has: page.getByRole('button', { name: VEGAN_MAIN, exact: true }) })
  await expect(day).toContainText('Vegetardag')
  await shot('vegansk ret på vegetardag')
  await expect(day.locator('.diet-note')).toHaveCount(0)
})
