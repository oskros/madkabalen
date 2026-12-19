import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { addDays, cardOn, findSelf, createPlan, createSheet, dateLabel, dayHeading, dishesByDate, fillSettings, includeIngredient, noonToday, observedRows, holdSession, openCreate, openSettings, pickDates, readCards, setLimit, recordRecipes, reloadPlans, settled, shortDate, stripDay, tab, waitForDinners, copenhagenAt, toOverview } from './plans'
import { openSettings as openSettingsPage } from './nav'

test.beforeAll(wipe)
test.beforeEach(wipe)

test('B1 empty state offers a new plan', async ({ page, openApp, shot }) => {
  await noonToday(page)
  await openApp()
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ny madplan', exact: true })).toBeVisible()
  await expect(page.locator('.ghost-week'), 'loading bars only while loading').toHaveCount(0)
  await expect(page.locator('.empty-steps li')).toHaveCount(3)
  await shot('tom madplan')
})

const LONG_FAMILY = 'Familien Skotte Kaiser-Vestergaard Rasmussen fra Østerbro'

test('B17 Madplan names the household under the heading while empty, as a draft and saved, and no other tab does', async ({ page, openApp, shot }, info) => {
  test.setTimeout(120_000)
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
  await page.route('**/rest/v1/households*', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const rows = await response.json() as { name: string }[]
    await route.fulfill({ response, json: rows.map((r) => ({ ...r, name: LONG_FAMILY })) })
  })
  const today = await noonToday(page)
  await openApp()
  const sub = page.locator('.madplan-head .page-sub')
  const fits = async () => {
    await expect(sub).toHaveText(LONG_FAMILY)
    await expect(sub.locator('a, button')).toHaveCount(0)
    const box = (await sub.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  }

  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await fits()
  await shot('tom madplan')

  await createPlan(page, { dates: [today, addDays(today, 1)] })
  await expect(page.locator('.plan-status')).toHaveText('Forslag')
  await fits()
  await shot('forslag')

  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.locator('.plan-status.ready')).toHaveText('Gemt')
  await fits()
  await shot('gemt')

  if (await toOverview(page).isVisible()) await toOverview(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Madplaner' })).toBeVisible()
  await fits()
  await shot('oversigt')

  for (const name of ['Lister', 'Opskrifter', 'Indstillinger'] as const) {
    if (name === 'Indstillinger') await openSettingsPage(page)
    else {
      await tab(page, name).click()
      await expect(tab(page, name)).toHaveAttribute('aria-current', 'page')
    }
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.page-sub').filter({ hasText: LONG_FAMILY })).toHaveCount(0)
  }
})

test('B2 B4 the new plan sheet picks evenings and shows every setting', async ({ page, openApp, shot }) => {
  test.setTimeout(120_000)
  const today = await noonToday(page)
  await openApp()
  const sheet = await openCreate(page)
  const strip = sheet.getByRole('group', { name: 'Dage i madplanen' })
  await expect(stripDay(sheet, today)).toHaveAttribute('aria-pressed', 'true')
  const summary = sheet.locator('.strip-summary')
  await expect(summary).toHaveText(`1 middag, ${Number(today.slice(8))}. ${monthDot(today)}`)
  await shot('ny madplan')

  const before = await strip.getByRole('button').count()
  await sheet.getByRole('button', { name: 'Flere dage' }).click()
  await expect.poll(() => strip.getByRole('button').count()).toBe(before + 7)

  await stripDay(sheet, addDays(today, 1)).click()
  await stripDay(sheet, addDays(today, 2)).click()
  await expect(summary).toHaveText(new RegExp(`^3 middage, ${Number(today.slice(8))}\\.`))
  await stripDay(sheet, today).click()
  await expect(stripDay(sheet, today)).toHaveAttribute('aria-pressed', 'false')
  await expect(summary).toHaveText(/^2 middage/)
  await stripDay(sheet, today).click()
  await shot('tre aftener valgt')

  await openSettings(sheet)
  const limits = sheet.getByRole('group', { name: 'Tid pr. aften' })
  await expect(limits.getByRole('button')).toHaveCount(3)
  for (const d of [today, addDays(today, 1), addDays(today, 2)]) await expect(limits.getByRole('button', { name: new RegExp(`^${dateLabel(d)}: `) })).toBeVisible()
  await expect(sheet.getByRole('group', { name: 'Tilbehør' })).toHaveCount(0)
  for (const label of ['Vegetardage', 'Veganske dage', 'Fiskedage']) await expect(sheet.locator(`output[aria-label^="${label}"]`)).toHaveText('0')
  await sheet.getByRole('button', { name: 'Flere vegetardage' }).click()
  await sheet.getByRole('button', { name: 'Flere vegetardage' }).click()
  await sheet.getByRole('button', { name: 'Flere veganske dage' }).click()
  await expect(sheet.getByRole('button', { name: 'Flere fiskedage' })).toBeDisabled()
  await shot('konfigurer madplan')

  const input = sheet.getByRole('combobox', { name: 'Søg ingrediens, der skal med i ugen' })
  const picked: string[] = []
  for (const q of ['hvidløg', 'gulerod', 'kartof', 'tomat', 'citron', 'ingefær']) picked.push(await includeIngredient(sheet, q))
  await expect(sheet.getByRole('list', { name: 'Skal med i ugen' }).getByRole('listitem')).toHaveCount(6)
  await expect(input).toHaveAttribute('placeholder', 'Højst 6 ingredienser')
  await input.fill('løg')
  await expect(sheet.locator('.add-drop').getByRole('button', { name: /^Tilføj / }).first()).toBeDisabled({ timeout: 15_000 })
  await shot('seks ingredienser')
  observe('six includes', picked)
  await input.press('Escape')
  await sheet.getByRole('button', { name: 'Annuller' }).click()
  await expect(createSheet(page)).toBeHidden()
})

test('B5 B9 B10 a generated plan follows time and diet days', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  const seen = recordRecipes(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2), addDays(today, 3)]
  await createPlan(page, { dates, maxMinutes: 30, vegDays: 1, veganDays: 1, pescDays: 1, shot })
  await shot('ny madplan klar')
  const cards = await readCards(page)
  observe('plan 30 min, 1 veg 1 vegan 1 pesc of 4', observedRows(cards, seen))

  expect(cards.map((c) => c.date)).toEqual(dates)
  for (const c of cards) {
    expect(c.dish, `dish on ${c.date}`).toBeTruthy()
    expect(c.minutes, `${c.dish} shows a time`).not.toBeNull()
    expect(c.minutes!, `${c.dish} fits 30 min`).toBeLessThanOrEqual(30)
  }
  const byDiet = (d: string) => cards.filter((c) => c.dietDay === d)
  expect(byDiet('Vegetardag')).toHaveLength(1)
  expect(byDiet('Vegansk dag')).toHaveLength(1)
  expect(byDiet('Fiskedag')).toHaveLength(1)
  for (const c of byDiet('Vegetardag')) expect(c.badge, `${c.dish} on a vegetarian day`).toMatch(/^(Vegetar|Vegansk)$/)
  for (const c of byDiet('Vegansk dag')) expect(c.badge, `${c.dish} on a vegan day`).toBe('Vegansk')
  for (const c of byDiet('Fiskedag')) expect(c.badge, `${c.dish} on a fish day`).toBe('Fisk')
  for (const c of cards.filter((c) => c.dietDay)) {
    const r = seen.get(c.dish!)
    if (c.dietDay === 'Vegansk dag') expect(r?.is_vegan, `${c.dish} is vegan`).toBe(true)
    if (c.dietDay === 'Vegetardag') expect(r?.is_vegetarian, `${c.dish} is vegetarian`).toBe(true)
  }
  for (const c of cards.filter((c) => !(c.dietDay === 'Vegetardag' && c.badge === 'Vegansk'))) expect(c.dietNote, `${c.dish} matches its diet day`).toBeNull()

  const season = page.locator('.season-line')
  const link = season.getByRole('button', { name: /^(Se alt i sæson|Se sæsonens råvarer)$/ })
  await expect(link).toHaveAttribute('aria-haspopup', 'dialog')
  const inPlan = (await season.locator('p').count()) > 0
  if (inPlan) await expect(season.locator('p')).toContainText('I sæson i planen:')
  await expect(link).toHaveText(inPlan ? 'Se alt i sæson' : 'Se sæsonens råvarer')
  await season.scrollIntoViewIfNeeded()
  await shot('saesonlinje')
  await link.click()
  await expect(page.getByRole('dialog').last().locator('.season-kind').first()).toBeVisible()
  await shot('saesonliste')
  await page.getByRole('dialog').last().getByRole('button', { name: 'Luk' }).click()
  observe('season line', [await season.textContent()])
})

test('B6 B8 settings are remembered, time limits and includes are not, and a missing include is named', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const sheet = await openCreate(page)
  await pickDates(sheet, [today])
  await openSettings(sheet)
  await setLimit(sheet, today, 30)
  await fillSettings(sheet, { veganDays: 1 })
  const rare = await includeIngredient(sheet, 'oksemørbrad')
  await shot('vegansk dag med oksemoerbrad')
  const make = sheet.getByRole('button', { name: 'Lav madplan' })
  await make.scrollIntoViewIfNeeded()
  const before = (await make.boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  expect((await make.boundingBox())!.y, 'pressing Lav madplan leaves it in place').toBeCloseTo(before.y, 0)
  await page.mouse.up()
  await waitForDinners(page, [today])
  const summary = page.getByRole('button', { name: new RegExp(`^Konfigurér madplan: .*med ${rare} \\(${rare} passer ikke\\)`, 'i') })
  await expect(summary.locator('.summary-warn')).toBeVisible()
  await summary.click()
  const configure = page.getByRole('dialog', { name: 'Konfigurér madplan' })
  await expect(configure.getByRole('img', { name: `${rare} passer ikke` })).toBeVisible()
  await shot('ingrediens mangler')
  await configure.getByRole('button', { name: 'Annuller' }).click()

  const again = await openCreate(page)
  await pickDates(again, [addDays(today, 1), addDays(today, 2)])
  await openSettings(again)
  await expect(again.getByRole('button', { name: `${dateLabel(addDays(today, 1))}: ingen grænse` })).toBeVisible()
  await expect(again.locator('output[aria-label="Veganske dage"]')).toHaveText('1')
  await expect(again.getByRole('list', { name: 'Skal med i ugen' })).toHaveCount(0)
  await shot('indstillinger husket')
  await again.getByRole('button', { name: 'Annuller' }).click()
})

test('B6 remembered vegetarian days are capped by the evenings picked', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)], vegDays: 2 })
  const sheet = await openCreate(page)
  await pickDates(sheet, [addDays(today, 2)])
  await openSettings(sheet)
  const vegDays = sheet.locator('output[aria-label="Vegetardage"]')
  await expect(vegDays).toHaveText('1')
  await stripDay(sheet, addDays(today, 3)).click()
  await shot('husket vegetardag og to aftener')
  await expect(vegDays).toHaveText('1')
  await expect(sheet.getByRole('button', { name: 'Flere vegetardage' })).toBeEnabled()
})

test('B3 a planned evening is replaced only after Erstat', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const first = [today, addDays(today, 1)]
  await createPlan(page, { dates: first })
  const old = await dishesByDate(page)

  const sheet = await openCreate(page)
  await pickDates(sheet, [addDays(today, 2)])
  const taken = stripDay(sheet, addDays(today, 1))
  await expect(taken).toHaveAttribute('aria-label', new RegExp(`^${dateLabel(addDays(today, 1))}, har `))
  await taken.click()
  const ask = sheet.getByRole('alertdialog', { name: 'Erstat middagen' })
  await expect(ask).toContainText(`${dayHeading(addDays(today, 1))} har ${old[addDays(today, 1)]}. Erstat?`)
  await shot('erstat')
  await ask.getByRole('button', { name: 'Behold' }).click()
  await expect(taken).toHaveAttribute('aria-pressed', 'false')
  await taken.click()
  await sheet.getByRole('alertdialog', { name: 'Erstat middagen' }).getByRole('button', { name: 'Erstat' }).click()
  await expect(sheet.locator('.strip-summary')).toContainText('2 middage')
  await expect(sheet.locator('.strip-summary')).toContainText('1 middag erstattes.')
  await shot('en erstattes')
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(sheet).toBeHidden()
  await expect(toOverview(page)).toBeVisible({ timeout: 30_000 })
  await settled(page)
  await shot('efter erstat')
  await toOverview(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Madplaner' })).toBeVisible()
  const strips = page.locator('.ov-card')
  await expect(strips).toHaveCount(2)
  await expect(strips.nth(0).locator('.strip-dinner')).toHaveCount(1)
  await expect(strips.nth(1).locator('.strip-dinner')).toHaveCount(2)
  await expect(strips.nth(1).locator('.strip-name').first()).not.toHaveText(old[addDays(today, 1)]!)
  await shot('oversigt efter erstat')
  await strips.nth(1).getByRole('link').click()
  await waitForDinners(page, [addDays(today, 1), addDays(today, 2)])
  await shot('ny plan med erstattet dag')
})

test('B3 after Erstat the new plan opens', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  const sheet = await openCreate(page)
  await pickDates(sheet, [addDays(today, 2)])
  await stripDay(sheet, addDays(today, 1)).click()
  await sheet.getByRole('alertdialog', { name: 'Erstat middagen' }).getByRole('button', { name: 'Erstat' }).click()
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(toOverview(page)).toBeVisible({ timeout: 30_000 })
  await settled(page)
  await shot('aabnet plan efter erstat')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(rangeOf(addDays(today, 1), addDays(today, 2)), { timeout: 5_000 })
})

test('B11 B12 B14 new suggestions, ready, edit again and delete', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates })
  const before = await dishesByDate(page)
  await page.getByRole('button', { name: 'Byt alle' }).click()
  await settled(page)
  const after = await dishesByDate(page)
  await shot('nye forslag')
  for (const d of dates) expect(after[d], `new dish on ${d}`).not.toBe(before[d])

  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.locator('.plan-status.ready')).toHaveText('Gemt')
  await expect(page.locator('.plan-handoff').getByRole('button', { name: 'Gennemgå' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Byt alle' })).toHaveCount(0)
  await expect(cardOn(page, today).getByRole('button', { name: /^Byt / })).toHaveCount(0)
  await shot('madplanen er klar')

  await tab(page, 'Lister').click()
  const news = page.getByRole('status').filter({ hasText: /\d+ varer? fra madplanen/ })
  await expect(news).toBeVisible({ timeout: 20_000 })
  const count = async () => Number((await news.textContent())!.match(/\d+/)![0])
  let pending = await count()
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(1500)
    const now = await count()
    if (now === pending) break
    pending = now
  }
  expect(pending).toBeGreaterThan(0)
  await shot('nye varer paa listen')
  observe('pending after ready', [{ pending, dishes: after }])

  await tab(page, 'Madplan').click()
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Gem madplanen' })).toBeVisible()
  await settled(page)
  await shot('redigerer igen')

  await page.getByRole('button', { name: 'Slet madplanen' }).click()
  const confirm = page.getByRole('dialog', { name: 'Slet madplanen' })
  await expect(confirm).toContainText('Slet madplanen (3 middage)?')
  await expect(confirm).toContainText('Kan gendannes i 30 dage.')
  await shot('slet madplanen')
  await confirm.getByRole('button', { name: 'Slet madplanen' }).click()
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Madplanen er slettet.' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Slettede madplaner' })).toBeVisible()
  await reloadPlans(page)
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await shot('slettet')
  await tab(page, 'Lister').click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText(/fra madplanen/)).toHaveCount(0, { timeout: 10_000 })
  await shot('liste efter slet')
})

test('B13 Redigér madplanen takes the plan\'s new items back off the list', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1), addDays(today, 2)] })
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  await tab(page, 'Lister').click()
  const news = page.getByRole('status').filter({ hasText: /\d+ varer? fra madplanen/ })
  await expect(news).toBeVisible({ timeout: 20_000 })
  let pending = await news.textContent()
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(1500)
    const now = await news.textContent()
    if (now === pending) break
    pending = now
  }
  await tab(page, 'Madplan').click()
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Gem madplanen' })).toBeVisible()
  await settled(page)
  await page.waitForTimeout(3000)
  await reloadPlans(page)
  await tab(page, 'Lister').click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForTimeout(2000)
  await shot('liste efter rediger')
  observe('pending after Redigér and reload', [{ before: pending, after: await page.getByText(/fra madplanen/).allTextContents() }])
  await expect(page.getByText(/fra madplanen/)).toHaveCount(0)
})

test('B15 the overview lists open plans and opens one', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  await toOverview(page).click()
  await page.getByRole('button', { name: `Ny madplan fra ${shortDate(addDays(today, 2))}` }).click()
  const sheet = createSheet(page)
  await expect(stripDay(sheet, addDays(today, 2))).toHaveAttribute('aria-pressed', 'true')
  await pickDates(sheet, [addDays(today, 2), addDays(today, 3)])
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await waitForDinners(page, [addDays(today, 2), addDays(today, 3)])

  await toOverview(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Madplaner' })).toBeVisible()
  const cards = page.locator('.ov-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0).locator('.plan-status')).toHaveText('Gemt')
  await expect(cards.nth(1).locator('.plan-status')).toHaveText('Forslag')
  await expect(cards.nth(0).locator('.strip-when').first()).toHaveText('I aften')
  await expect(cards.nth(0).getByRole('link')).toContainText(rangeOf(today, addDays(today, 1)))
  await shot('alle madplaner')
  observe('overview', await cards.allTextContents())

  await cards.nth(1).getByRole('link').click()
  await expect(page.getByRole('heading', { level: 1, name: rangeOf(addDays(today, 2), addDays(today, 3)) })).toBeVisible()
  await shot('aabnet fra oversigten')
})

test('B16 past plans fold away and open to be rated', async ({ page, openApp, shot }) => {
  test.setTimeout(120_000)
  const today = await noonToday(page)
  await holdSession(page)
  await openApp()
  for (let i = 0; i < 4; i++) {
    const sheet = await openCreate(page)
    await pickDates(sheet, [addDays(today, i)])
    await sheet.getByRole('button', { name: 'Lav madplan' }).click()
    await waitForDinners(page, [addDays(today, i)])
    if (i > 0 && (await toOverview(page).count())) await toOverview(page).click()
  }

  await page.clock.setFixedTime(copenhagenAt(addDays(today, 8), '12:00'))
  await reloadPlans(page)
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  const toggle = page.getByRole('button', { name: 'Tidligere madplaner' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await shot('tidligere foldet')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const past = page.locator('#past-plans-list .ov-card')
  await expect(past).toHaveCount(3)
  await page.getByRole('button', { name: 'Vis flere' }).click()
  await expect(past).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Vis ældre' })).toHaveCount(0)
  await shot('tidligere foldet ud')
  observe('past plans', await past.allTextContents())

  await past.last().getByRole('link').click()
  await expect(toOverview(page)).toBeVisible()
  const card = page.locator(`section.plan-group .past-list li[data-date="${today}"]`)
  await expect(card).toBeVisible()
  await expect(card.getByRole('button', { name: /^Byt / })).toHaveCount(0)
  await card.getByRole('button', { name: 'Bedøm' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot('bedoem tidligere middag')
})

test('B9 a vegan dish on a vegetarian day carries no mismatch note', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today], vegDays: 1 })
  await findSelf(page, cardOn(page, today))
  await page.getByRole('searchbox').fill('vegansk')
  const vegan = page.locator('.recipe-grid .recipe-card').filter({ has: page.locator('.recipe-card-protein', { hasText: /^Vegansk$/ }) }).first()
  await expect(vegan).toBeVisible({ timeout: 20_000 })
  const name = ((await vegan.locator('.recipe-card-name').textContent()) ?? '').trim()
  await vegan.click()
  await page.getByRole('button', { name: `Brug til ${shortDate(today)}` }).click()
  await expect(cardOn(page, today).locator('button.dish')).toHaveText(name)
  await settled(page)
  const [card] = await readCards(page)
  await shot('vegansk ret paa vegetardag')
  observe('vegan dish on a vegetarian day', [card])
  expect(card.dietDay).toBe('Vegetardag')
  expect(card.badge).toBe('Vegansk')
  expect(card.dietNote, 'a vegan dish fits a vegetarian day').toBeNull()
})

function monthDot(date: string) {
  return ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'][Number(date.slice(5, 7)) - 1]
}

function rangeOf(first: string, last: string) {
  const d = (x: string) => Number(x.slice(8))
  if (first.slice(5, 7) === last.slice(5, 7)) return `${d(first)}.-${d(last)}. ${monthDot(last)}`
  return `${d(first)}. ${monthDot(first)}-${d(last)}. ${monthDot(last)}`
}
