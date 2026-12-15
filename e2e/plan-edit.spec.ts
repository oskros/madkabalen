import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { sideSuits } from '../supabase/functions/_shared/pairing'
import { settingsSection } from './recipeFlow'
import { addDays, type Card, cardOn, removeSides, copenhagenAt, dayMenu, displayName, findSelf, holdSession, openCreate, createPlan, dishName, dishesByDate, noonToday, observedRows, readCards, recordRecipes, refusal, reloadPlans, setLimit, settled, shortDate, stripDay, tab, waitForDinners, dayHeading, dateLabel, toOverview } from './plans'

test.beforeAll(wipe)
test.beforeEach(wipe)

test('C2 B7 Byt changes one evening, and Tid pr. aften in Konfigurér re-picks only its evening', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  const seen = recordRecipes(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2), addDays(today, 3)]
  await createPlan(page, { dates, maxMinutes: null })
  const first = await dishesByDate(page)

  const menu0 = await dayMenu(page, cardOn(page, today))
  await expect(menu0.getByRole('menuitem', { name: /^Behold/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu0).toBeHidden()
  await expect(cardOn(page, today).getByRole('button', { name: `Byt ${shortDate(today)}`, exact: true })).toBeEnabled()
  await expect(cardOn(page, today).getByText('Beholdt', { exact: true })).toHaveCount(0)

  const day = addDays(today, 1)
  await cardOn(page, day).getByRole('button', { name: `Byt ${shortDate(day)}`, exact: true }).click()
  await settled(page)
  await expect.poll(() => dishName(page, day)).not.toBe(first[day])
  await shot('nyt forslag for en dag')
  const second = await dishesByDate(page)
  expect(second[today]).toBe(first[today])

  const quick = addDays(today, 2)
  await page.getByRole('button', { name: /^Konfigurér madplan/ }).click()
  const configure = page.getByRole('dialog', { name: 'Konfigurér madplan' })
  await expect(configure.getByRole('group', { name: 'Tid pr. aften' })).toBeVisible()
  await setLimit(configure, quick, 30)
  await shot('maks tid for en dag')
  await configure.getByRole('button', { name: 'Opdatér', exact: true }).click()
  await expect(configure).toBeHidden()
  await settled(page)
  const swaps = page.locator('.toast.plan-swaps')
  await expect(swaps).toContainText(/byttet\./)
  const cards = await readCards(page)
  await shot('efter maks tid')
  observe('after Maks tid 30 min on one evening', observedRows(cards, seen))
  expect(cards.find((c) => c.date === quick)!.minutes!, 'that evening fits 30 min').toBeLessThanOrEqual(30)
  for (const c of cards.filter((c) => c.date !== quick)) expect(c.dish, `${c.date} stays`).toBe(second[c.date])
  await expect(cardOn(page, quick).getByRole('img', { name: 'Maks 30 min' })).toBeVisible()
  await swaps.getByRole('button', { name: 'Fortryd' }).click()
  await settled(page)
  await expect.poll(() => dishName(page, quick)).toBe(second[quick])
})

test('C3 Vælg selv picks a dish from Opskrifter for a day', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  const day = addDays(today, 1)
  await findSelf(page, cardOn(page, day))
  await expect(page.getByRole('heading', { name: `Ret til ${shortDate(day)}` })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Valgte filtre' })).toContainText('Aftensmad')
  await expect(page.locator('.result-count')).toBeVisible({ timeout: 20_000 })
  await shot('find selv')
  await page.getByRole('searchbox').fill('lasagne')
  const card = page.locator('.recipe-grid .recipe-card').first()
  await expect(card.locator('.recipe-card-name')).toHaveText(/lasagne/i, { timeout: 20_000 })
  await expect(page.locator('.recipe-grid')).not.toHaveAttribute('aria-busy', 'true')
  await shot('soegning')
  const types = await page.locator('.recipe-grid .recipe-card').allTextContents()
  observe('Søg results for lasagne', types)
  const name = ((await card.locator('.recipe-card-name').textContent()) ?? '').trim()
  await card.click()
  await expect(page.getByRole('dialog', { name: new RegExp(name.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeVisible()
  await shot('opskrift i find selv')
  await page.getByRole('button', { name: `Brug til ${shortDate(day)}` }).click()
  await expect(page.getByRole('heading', { name: `Ret til ${shortDate(day)}` })).toBeHidden()
  await expect(cardOn(page, day).locator('button.dish')).toHaveText(name)
  await expect(cardOn(page, day).getByRole('button', { name: `Byt ${shortDate(day)}`, exact: true })).toBeEnabled()
  await settled(page)
  await shot('valgt ret')
  await reloadPlans(page)
  await expect(cardOn(page, day).locator('button.dish')).toHaveText(name)
})

test('C4 C5 C6 C7 C11 day menu moves, swaps, pushes and removes dinners', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const [d0, d1, d2] = [today, addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates: [d0, d1, d2] })
  const start = await dishesByDate(page)

  await cardOn(page, d0).getByRole('button', { name: `Mere for ${shortDate(d0)}`, exact: true }).click()
  const menu = page.getByRole('menu', { name: `Mere for ${shortDate(d0)}` })
  for (const name of ['Flyt', 'Skub en dag', 'Fjern middagen']) await expect(menu.getByRole('menuitem', { name, exact: true })).toBeVisible()
  await expect.poll(async () => {
    const box = (await menu.boundingBox())!
    const view = page.viewportSize()!
    return box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height
  }, { message: 'day menu inside the window' }).toBe(true)
  await shot('dagens menu')

  await menu.getByRole('menuitem', { name: 'Flyt' }).click()
  const move = page.getByRole('dialog', { name: 'Flyt middagen' })
  await expect(move.getByRole('heading')).toHaveText(`Flyt ${start[d0]}`)
  await stripDay(move, d2).click()
  await expect(move.getByRole('status')).toHaveText(`Byt med ${start[d2]}.`)
  await shot('flyt byt')
  await move.getByRole('button', { name: 'Byt', exact: true }).click()
  await settled(page)
  await expect.poll(() => dishName(page, d0)).toBe(start[d2])
  await expect.poll(() => dishName(page, d2)).toBe(start[d0])
  await shot('byttet')

  const d4 = addDays(today, 4)
  await cardOn(page, d2).getByRole('button', { name: `Mere for ${shortDate(d2)}`, exact: true }).click()
  await page.getByRole('menu', { name: `Mere for ${shortDate(d2)}` }).getByRole('menuitem', { name: 'Flyt' }).click()
  await stripDay(move, d4).click()
  await expect(move.getByRole('status')).toHaveText(`Til ${shortDate(d4)}`)
  await move.getByRole('button', { name: 'Flyt', exact: true }).click()
  await settled(page)
  await expect.poll(() => dishName(page, d4)).toBe(start[d0])
  const gap = cardOn(page, addDays(today, 3))
  await expect(gap).toContainText('Intet planlagt')
  await expect(cardOn(page, d2)).toContainText('Intet planlagt')
  await shot('flyttet til fri dag')

  await cardOn(page, d1).getByRole('button', { name: `Mere for ${shortDate(d1)}`, exact: true }).click()
  await page.getByRole('menu', { name: `Mere for ${shortDate(d1)}` }).getByRole('menuitem', { name: 'Skub en dag' }).click()
  await settled(page)
  const [d3, d5] = [addDays(today, 3), addDays(today, 5)]
  await expect(cardOn(page, d1)).toContainText('Intet planlagt')
  await expect.poll(() => dishName(page, d4)).toBe(start[d1])
  await expect.poll(() => dishName(page, d5)).toBe(start[d0])
  expect(await dishName(page, d0)).toBe(start[d2])
  await expect(page.locator('.page-title')).toHaveText(new RegExp(`-${Number(d5.slice(8))}\\. `))
  await shot('skubbet en dag')
  observe('after move, swap and push', await readCards(page))

  await cardOn(page, d4).getByRole('button', { name: `Mere for ${shortDate(d4)}`, exact: true }).click()
  await page.getByRole('menu', { name: `Mere for ${shortDate(d4)}` }).getByRole('menuitem', { name: 'Fjern middagen' }).click()
  await settled(page)
  await expect(cardOn(page, d4)).toContainText('Intet planlagt')
  await shot('middag fjernet')

  await page.getByRole('button', { name: `Tilføj middag ${shortDate(d4)}`, exact: true }).click()
  await expect(cardOn(page, d4).locator('button.dish')).toBeVisible({ timeout: 30_000 })
  await settled(page)
  await shot('tilfoejet i hul')

  const before = await dishesByDate(page)
  await page.getByRole('button', { name: `Fjern ${shortDate(d1)}`, exact: true }).click()
  await settled(page)
  await expect.poll(() => dishName(page, d3)).toBe(before[d4])
  await expect.poll(async () => (await readCards(page)).at(-1)?.date).toBe(d4)
  expect(await dishName(page, d4)).toBe(before[d5])
  await shot('hul lukket')

  await reloadPlans(page)
  await waitForDinners(page, [d0, d3, d4])
  expect(await dishName(page, d3)).toBe(before[d4])
})

test('C6 C8 a dish moved onto an evening with a shorter limit is flagged, and Byt replaces it', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const [d0, d1] = [today, addDays(today, 1)]
  await createPlan(page, { dates: [d0, d1], maxMinutes: null })
  await page.getByRole('button', { name: /^Konfigurér madplan/ }).click()
  const configure = page.getByRole('dialog', { name: 'Konfigurér madplan' })
  await setLimit(configure, d1, 30)
  await configure.getByRole('button', { name: 'Opdatér', exact: true }).click()
  await expect(configure).toBeHidden()
  await settled(page)

  const slow = await dishName(page, d0)
  await page.route('**/rest/v1/rpc/recipe_cards', async (route) => {
    const res = await route.fetch()
    const rows = (await res.json()) as { name: string; active_minutes: number; passive_minutes: number | null }[]
    for (const r of rows) {
      if (displayName(r.name) === slow) {
        r.active_minutes = 40
        r.passive_minutes = 0
      }
    }
    await route.fulfill({ response: res, json: rows })
  })
  await reloadPlans(page)
  await waitForDinners(page, [d0, d1])
  await expect(page.locator('.limit-note')).toHaveCount(0)

  await cardOn(page, d0).getByRole('button', { name: `Mere for ${shortDate(d0)}`, exact: true }).click()
  await page.getByRole('menu', { name: `Mere for ${shortDate(d0)}` }).getByRole('menuitem', { name: 'Skub en dag' }).click()
  await settled(page)
  await expect.poll(() => dishName(page, d1)).toBe(slow)
  const note = cardOn(page, d1).locator('.limit-note')
  await expect(note).toHaveText('Over aftenens 30 min')
  await expect(cardOn(page, d1).getByRole('img', { name: 'Over 30 min' })).toBeVisible()
  await expect(cardOn(page, addDays(today, 2)).locator('.limit-note')).toHaveCount(0)
  await shot('skubbet over tidsgraensen')

  await expect(note.getByRole('button')).toHaveCount(0)
  await cardOn(page, d1).getByRole('button', { name: `Byt ${shortDate(d1)}`, exact: true }).click()
  await settled(page)
  await expect.poll(() => dishName(page, d1)).not.toBe(slow)
  await expect(note).toHaveCount(0)
  const card = (await readCards(page)).find((c) => c.date === d1)!
  expect(card.minutes!, 'the new dish fits 30 min').toBeLessThanOrEqual(30)
  await shot('byttet inden for tidsgraensen')
})

test('C9 C13 sides and the recipe sheet from a plan', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  const seen = recordRecipes(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates, sides: 'Til alle retter', vegDays: 3 })
  const sides = () => [...seen.values()].filter((r) => r.pairing?.role === 'side' && r.is_vegetarian)
  const takesSide = (name: string) => sides().some((s) => sideSuits(seen.get(name) ?? {}, s))
  const soupWithBread = (c: Card) => Boolean(seen.get(c.dish!)?.pairing?.soup && c.staple)
  let cards = await readCards(page)
  observe('veg plan with sides every day', observedRows(cards, seen))
  for (const c of cards) {
    if (!takesSide(c.dish!)) {
      expect(c.side, `${c.dish} takes no side by the pairing rules`).toBeNull()
      continue
    }
    if (soupWithBread(c)) {
      expect(c.side, `${c.dish} is a soup served with ${c.staple}, so it takes no side recipe`).toBeNull()
      continue
    }
    expect(c.side, `${c.dish} has a side`).toBeTruthy()
    expect(seen.get(c.side!)?.is_vegetarian, `side ${c.side} to a vegetarian main is vegetarian`).toBe(true)
  }
  await shot('tilbehoer hver dag')

  for (let tries = 0; tries < 5 && (!takesSide(cards[0].dish!) || soupWithBread(cards[0])); tries++) {
    observe('main without a side recipe', [{ main: cards[0].dish, staple: cards[0].staple, pairing: seen.get(cards[0].dish!)?.pairing }])
    const before = cards[0].dish
    await cardOn(page, today).getByRole('button', { name: `Byt ${shortDate(today)}`, exact: true }).click()
    await settled(page)
    await expect.poll(() => dishName(page, today)).not.toBe(before)
    cards = await readCards(page)
  }
  expect(cards[0].side, `${cards[0].dish} gets a side`).toBeTruthy()

  await cardOn(page, today).locator('button.side').click()
  const sideSheet = page.getByRole('dialog')
  await sideSheet.getByRole('button', { name: 'Mere', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Fjern tilbehør', exact: true }).click()
  await expect(sideSheet).toBeHidden()
  await settled(page)
  await expect(cardOn(page, today).locator('button.side')).toHaveCount(0)
  await shot('tilbehoer fjernet')
  await cardOn(page, today).getByRole('button', { name: 'Tilbehør', exact: true }).click()
  await settled(page)
  await expect(cardOn(page, today).locator('button.side')).toBeVisible()
  cards = await readCards(page)
  const main = cards[0].dish!
  const side = cards[0].side!

  await cardOn(page, today).locator('button.dish').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toBeVisible()
  const tabs = sheet.getByRole('tablist', { name: 'Retter' })
  await expect(tabs.getByRole('tab', { name: /^Ret/ })).toHaveAttribute('aria-selected', 'true')
  await expect(tabs.getByRole('tab', { name: /^Tilbehør/ })).toHaveAccessibleName(`Tilbehør: ${side}`)
  await expect(sheet.getByRole('button', { name: 'Byt ret', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /^Behold/ })).toHaveCount(0)
  const more = sheet.getByRole('button', { name: 'Mere', exact: true })
  await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  const menu = sheet.getByRole('menu', { name: 'Mere' })
  for (const name of ['Vælg selv', 'Flyt', 'Skub en dag', 'Fjern middagen']) {
    await expect(menu.getByRole('menuitem', { name, exact: true })).toBeVisible()
  }
  await expect(menu.getByRole('menuitem', { name: 'Hele dagen', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(more).toBeFocused()
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('button', { name: `Tilbehør: ${side}` })).toBeAttached({ timeout: 20_000 })
  await shot('opskrift fra madplan')
  await sheet.getByRole('button', { name: `Tilbehør: ${side}` }).click()
  await expect(tabs.getByRole('tab', { name: /^Tilbehør/ })).toHaveAttribute('aria-selected', 'true')
  await expect(sheet.getByRole('heading', { level: 2, name: side })).toBeVisible()
  await sheet.getByRole('button', { name: 'Mere', exact: true }).click()
  const sideMenu = sheet.getByRole('menu', { name: 'Mere' })
  for (const name of ['Vælg selv', 'Fjern tilbehør']) await expect(sideMenu.getByRole('menuitem', { name, exact: true })).toBeVisible()
  for (const name of ['Hele dagen', 'Flyt', 'Skub en dag', 'Fjern middagen']) await expect(sideMenu.getByRole('menuitem', { name, exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await shot('tilbehoer i opskrift')
  await sheet.getByRole('button', { name: 'Byt tilbehør', exact: true }).click()
  await expect(cardOn(page, today).locator('button.side')).not.toContainText(side, { timeout: 30_000 })
  await settled(page)
  const newSide = (await readCards(page))[0].side!
  expect(seen.get(newSide)?.is_vegetarian, `new side ${newSide} is vegetarian`).toBe(true)
  await shot('nyt tilbehoer')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await cardOn(page, today).locator('button.dish').click()
  let drawn = main
  for (let tries = 0; tries < 5; tries++) {
    await page.getByRole('dialog').getByRole('button', { name: 'Byt ret', exact: true }).click()
    await settled(page)
    await expect.poll(() => dishName(page, today)).not.toBe(drawn)
    drawn = await dishName(page, today)
    const card = (await readCards(page))[0]
    if (takesSide(drawn) && !soupWithBread(card)) break
    observe('new main without a side recipe', [{ main: drawn, staple: card.staple, pairing: seen.get(drawn)?.pairing }])
  }
  const after = (await readCards(page))[0]
  expect(takesSide(after.dish!), `${after.dish} is a main some vegetarian side goes with`).toBe(true)
  expect(soupWithBread(after), `${after.dish} is a soup served with ${after.staple}`).toBe(false)
  expect(after.side, `${after.dish} gets a side picked for it`).toBeTruthy()
  expect(seen.get(after.side!)?.is_vegetarian, `side ${after.side} to the new main is vegetarian`).toBe(true)
  await shot('ny ret med nyt tilbehoer')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await cardOn(page, today).locator('button.side').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Mere', exact: true }).click()
  await page.getByRole('dialog').getByRole('menuitem', { name: 'Vælg selv', exact: true }).click()
  await expect(page.getByRole('heading', { name: `Tilbehør til ${shortDate(today)}` })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Valgte filtre' })).toContainText('Tilbehør')
  await page.getByRole('button', { name: 'Luk', exact: true }).click()
  await expect(page.getByRole('heading', { name: `Tilbehør til ${shortDate(today)}` })).toBeHidden()

  await cardOn(page, today).locator('button.side').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Mere', exact: true }).click()
  await page.getByRole('dialog').getByRole('menuitem', { name: 'Fjern tilbehør', exact: true }).click()
  await settled(page)
  await expect(cardOn(page, today).locator('button.side')).toHaveCount(0)
  expect(await dishName(page, today)).toBe(after.dish)
  await shot('tilbehoer fjernet fra opskrift')
})

test('C10 Tilføj dag before and after the plan', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const [d1, d2] = [addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates: [d1, d2] })
  const before = page.locator('.add-day.before').getByRole('button', { name: `Tilføj ${shortDate(today)}`, exact: true })
  await expect(before, 'the day before sits above the first day').toBeEnabled()
  await expect(page.locator('.add-day.before + .days.dated')).toHaveCount(1)
  await expect(page.locator('.days.dated ~ .add-day').getByRole('button', { name: `Tilføj ${shortDate(today)}`, exact: true })).toHaveCount(0)
  await shot('tilfoej dag foer, forslag')
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await expect(before, 'and above it while editing a saved plan').toBeEnabled()
  await before.click()
  await waitForDinners(page, [today, d1, d2])
  await expect(page.getByRole('button', { name: `Tilføj ${shortDate(addDays(today, -1))}`, exact: true })).toHaveCount(0)
  await shot('tilfoej dag foer')
  await page.locator('.days.dated ~ .add-day').getByRole('button', { name: `Tilføj ${shortDate(addDays(today, 3))}`, exact: true }).click()
  await waitForDinners(page, [today, d1, d2, addDays(today, 3)])
  await shot('tilfoej dag efter')
  expect(await readCards(page)).toHaveLength(4)
})

test('C12 a day no dish fits says so and can be removed', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await page.route('**/rest/v1/rpc/plan_candidates', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  await openApp()
  const s = await openCreate(page)
  await s.getByRole('button', { name: 'Lav madplan' }).click()
  const card = cardOn(page, today)
  await expect(card).toContainText('Ingen ret passer.', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Gem madplanen' })).toBeDisabled()
  await shot('ingen ret passer')
  await card.getByRole('button', { name: 'Fjern middagen' }).click()
  await expect(page).toHaveURL(/#madplan\/planer$/)
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await expect(page.getByText('Madplanen findes ikke længere.')).toHaveCount(0)
})

test('C14 refusals name the reason', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  await toOverview(page).click()
  await page.getByRole('button', { name: `Ny madplan fra ${shortDate(addDays(today, 2))}` }).click()
  const sheet = page.getByRole('dialog', { name: 'Ny madplan' })
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await waitForDinners(page, [addDays(today, 2)])
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()

  await toOverview(page).click()
  await page.locator('.ov-card').first().getByRole('link').click()
  await settled(page)
  const last = addDays(today, 1)
  await cardOn(page, last).getByRole('button', { name: `Mere for ${shortDate(last)}`, exact: true }).click()
  await page.getByRole('menu', { name: `Mere for ${shortDate(last)}` }).getByRole('menuitem', { name: 'Skub en dag' }).click()
  await expect(refusal(page)).toHaveText(`${dayHeading(addDays(today, 2))} er i næste madplan.`)
  await shot('skub afvist')

  await page.getByRole('button', { name: `Tilføj ${shortDate(addDays(today, 2))}`, exact: true }).click()
  await expect(refusal(page)).toHaveText(`${dayHeading(addDays(today, 2))} er i næste madplan.`)
  await shot('tilfoej afvist')

  await cardOn(page, today).getByRole('button', { name: `Mere for ${shortDate(today)}`, exact: true }).click()
  await page.getByRole('menu', { name: `Mere for ${shortDate(today)}` }).getByRole('menuitem', { name: 'Flyt' }).click()
  const move = page.getByRole('dialog', { name: 'Flyt middagen' })
  const taken = move.getByRole('group').getByRole('button', { name: new RegExp(`^${dateLabel(addDays(today, 2)).replace('.', '\\.')}, har `) })
  await expect(taken).toBeDisabled()
  await shot('flyt til klar dag spaerret')
  await move.getByRole('button', { name: 'Annuller' }).click()
})

test('C15 tonight, after dinner and past days follow the dinner time', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await holdSession(page)
  await openApp()
  await settingsSection(page, 'Madplan')
  const time = page.getByRole('combobox', { name: /Vi spiser kl\./ }).or(page.locator('select#dinner-time')).first()
  await time.selectOption('17:00')
  await expect(time).toHaveValue('17:00')
  await shot('spisetid 17')
  await tab(page, 'Madplan').click()
  await createPlan(page, { dates: [today, addDays(today, 1), addDays(today, 2)] })
  const tonight = cardOn(page, today)
  await expect(tonight).toHaveClass(/\btonight\b/)
  await expect(tonight.locator('.day-num')).toHaveText('I aften')
  await expect(tonight.locator('.day-num')).toHaveAttribute('aria-current', 'date')
  await shot('i aften')

  await page.clock.setFixedTime(copenhagenAt(today, '18:30'))
  await reloadPlans(page)
  await waitForDinners(page, [today])
  await expect(cardOn(page, today)).toHaveClass(/\btonight\b/)
  await shot('halvanden time efter spisetid')

  await page.clock.setFixedTime(copenhagenAt(today, '19:30'))
  await reloadPlans(page)
  await waitForDinners(page, [today])
  await expect(cardOn(page, today)).toHaveClass(/\btonight\b/)
  await expect(cardOn(page, today).locator('.day-num')).toHaveText('I aften')
  await expect(cardOn(page, today).getByRole('button', { name: /^Byt / })).toHaveCount(0)
  await expect(cardOn(page, today).getByRole('button', { name: 'Bedøm' })).toBeVisible()
  await expect(page.locator('.past-days')).toHaveCount(0)
  await shot('bedoem i aften efter spisetid')

  await page.clock.setFixedTime(copenhagenAt(addDays(today, 1), '12:00'))
  await reloadPlans(page)
  await waitForDinners(page, [addDays(today, 1)])
  await expect(cardOn(page, today)).toHaveCount(0)
  const past = page.locator('section.plan-group .past-days')
  await expect(past.locator('.past-days-head')).toContainText('1 at bedømme')
  await past.locator('.past-days-head').click()
  await expect(past.locator(`li[data-date="${today}"]`).getByRole('button', { name: 'Bedøm' })).toBeVisible()
  await expect(past.getByRole('button', { name: /^(Byt|Mere for) / })).toHaveCount(0)
  await expect(cardOn(page, addDays(today, 1)).locator('.day-num')).toHaveText('I aften')
  await expect(cardOn(page, addDays(today, 2)).locator('.day-num')).toHaveText('I morgen')
  await shot('gaarsdagen laest')
})

test('C16 a dish that needs prep shows the hourglass', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  const day = addDays(today, 1)
  await findSelf(page, cardOn(page, day))
  const prepped = page.locator('.recipe-grid .recipe-card').filter({ has: page.getByRole('img', { name: /^Start / }) })
  let found = false
  for (const q of ['marineret', 'natten over', 'pulled', 'gravad', 'confit', 'surdej']) {
    await page.getByRole('searchbox').fill(q)
    await page.waitForTimeout(800)
    await expect(page.locator('.recipe-grid, .result-count').first()).toBeVisible({ timeout: 20_000 })
    if (await prepped.count()) {
      found = true
      break
    }
  }
  expect(found, 'a searched dish needs prep').toBe(true)
  const card = prepped.first()
  const name = ((await card.locator('.recipe-card-name').textContent()) ?? '').trim()
  const prep = await card.getByRole('img', { name: /^Start / }).getAttribute('aria-label')
  await shot('ret med forberedelse')
  await card.click()
  await page.getByRole('button', { name: `Brug til ${shortDate(day)}` }).click()
  await expect(cardOn(page, day).locator('button.dish')).toHaveText(name)
  await settled(page)
  const mark = cardOn(page, day).locator('.day-body > .dish-meta').getByRole('img', { name: /^Forbered fra / })
  await expect(mark).toHaveAttribute('aria-label', /^Forbered fra .*kl\. \d/)
  const label = await mark.getAttribute('aria-label')
  await expect(mark).toHaveAttribute('title', label!)
  await shot('timeglas paa kortet')
  observe('pre-prep dish', [{ name, prep, label }])
})

test('C17 a retired dish is flagged and swapped', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [today, addDays(today, 1)]
  await createPlan(page, { dates })
  const retiredName = await dishName(page, addDays(today, 1))
  await page.route('**/rest/v1/rpc/recipe_cards', async (route) => {
    const res = await route.fetch()
    const rows = (await res.json()) as { name: string; hidden?: boolean; hidden_reason?: string }[]
    for (const r of rows) {
      if (r.name.startsWith(retiredName)) {
        r.hidden = true
        r.hidden_reason = 'no_steps'
      }
    }
    await route.fulfill({ response: res, json: rows })
  })
  await reloadPlans(page)
  await waitForDinners(page, dates)
  const card = cardOn(page, addDays(today, 1))
  await expect(card.locator('.retired-note')).toContainText('Mangler fremgangsmåde.')
  await expect(card.getByRole('button', { name: 'Byt ret', exact: true })).toBeVisible()
  const banner = page.getByRole('status').filter({ hasText: '1 ret bør skiftes.' })
  await expect(banner).toBeVisible()
  await shot('udgaaet ret')
  await banner.getByRole('button', { name: 'Byt den' }).click()
  await settled(page)
  await expect.poll(() => dishName(page, addDays(today, 1))).not.toBe(retiredName)
  await expect(card.locator('.retired-note')).toHaveCount(0)
  await expect(banner).toHaveCount(0)
  await shot('udgaaet ret byttet')
})

const sideCalls = (route: import('@playwright/test').Route) => (route.request().postDataJSON() as { p_meal_type?: string } | null)?.p_meal_type === 'side'

test('C18 Tilbehør waits on its own card, leaves Gem free, and a timeout leaves the card as it was', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  await removeSides(page)
  const card = cardOn(page, today)
  const add = card.getByRole('button', { name: 'Tilbehør', exact: true })
  const dish = await dishName(page, today)

  let release = () => {}
  const held = new Promise<void>((done) => { release = done })
  await page.route('**/rest/v1/rpc/plan_candidates*', async (route) => {
    if (!sideCalls(route)) return route.continue()
    await held
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null }) })
  })
  await add.click()
  await expect(add).toHaveAttribute('aria-busy', 'true')
  await expect(add.locator('.spin')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gem madplanen' })).toBeEnabled()
  await expect(page.locator('.draft-actions .spin')).toHaveCount(0)
  await expect(page.locator('.error')).toHaveCount(0)
  await shot('tilbehoer venter paa kortet')
  release()

  await expect(card.getByRole('alert')).toHaveText('Det tog for lang tid. Prøv igen.')
  await expect(add).toBeEnabled()
  await expect(add).not.toHaveAttribute('aria-busy', 'true')
  await expect(card.locator('button.side')).toHaveCount(0)
  expect(await dishName(page, today)).toBe(dish)
  await expect(page.getByRole('button', { name: 'Byt alle', exact: true })).toBeEnabled()
  await shot('tilbehoer tog for lang tid')

  await page.unroute('**/rest/v1/rpc/plan_candidates*')
  await add.click()
  await expect(card.locator('button.side')).toBeVisible({ timeout: 30_000 })
  await expect(card.getByRole('alert')).toHaveCount(0)
})

async function savedPlan(page: import('@playwright/test').Page, dates: string[]) {
  await createPlan(page, { dates })
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  return dishesByDate(page)
}

async function startEdit(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Gem madplanen' })).toBeEnabled()
}

async function swapDay(page: import('@playwright/test').Page, date: string, before: string | null) {
  await cardOn(page, date).getByRole('button', { name: `Byt ${shortDate(date)}`, exact: true }).click()
  await settled(page)
  await expect.poll(() => dishName(page, date)).not.toBe(before)
}

test('C19 Annuller puts an edited saved plan back as it was saved', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2)]
  const saved = await savedPlan(page, dates)
  await startEdit(page)
  const cancel = page.locator('.draft-actions').getByRole('button', { name: 'Annuller', exact: true })
  await expect(cancel).toBeVisible()
  await swapDay(page, dates[1], saved[dates[1]])
  await shot('redigeret madplan med annuller')
  await cancel.click()
  const ask = page.getByRole('dialog', { name: 'Kassér ændringer?' })
  await expect(ask).toBeVisible()
  await shot('kasser aendringer')
  await ask.getByRole('button', { name: 'Kassér', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  expect(await dishesByDate(page)).toEqual(saved)

  await reloadPlans(page)
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled({ timeout: 15_000 })
  expect(await dishesByDate(page)).toEqual(saved)

  await startEdit(page)
  await cancel.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
})

test('C20 leaving an edit: unchanged goes back saved; changed asks Gem ændringer? and Kassér restores the plan', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [today, addDays(today, 1)]
  const saved = await savedPlan(page, dates)
  const back = toOverview(page)
  const reopen = async () => {
    const link = page.getByRole('link', { name: /^\d.* Gemt/ }).first()
    await expect(link.or(page.getByRole('button', { name: 'Redigér madplanen' })).first()).toBeVisible({ timeout: 15_000 })
    if (await link.isVisible()) await link.click()
    await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled({ timeout: 15_000 })
  }

  await startEdit(page)
  await back.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await reopen()
  expect(await dishesByDate(page)).toEqual(saved)

  await startEdit(page)
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await reopen()

  await startEdit(page)
  await swapDay(page, dates[0], saved[dates[0]])
  await back.click()
  const ask = page.getByRole('dialog', { name: 'Gem ændringer?' })
  await expect(ask).toBeVisible()
  await shot('gem aendringer')
  await expect(ask.getByRole('button')).toHaveText(['Kassér ændringer', 'Gem'])
  await page.keyboard.press('Escape')
  await expect(ask).toBeHidden()
  await expect(page.locator('.draft-actions').getByRole('button', { name: 'Annuller', exact: true })).toBeVisible()

  await tab(page, 'Lister').click()
  await tab(page, 'Madplan').click()
  await expect(page.locator('.draft-actions').getByRole('button', { name: 'Annuller', exact: true })).toBeVisible({ timeout: 15_000 })

  await page.goBack()
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Kassér ændringer', exact: true }).click()
  await expect(ask).toBeHidden()
  await reopen()
  expect(await dishesByDate(page)).toEqual(saved)
})

test('B14b Kassér forslaget deletes an unsaved draft for good; a saved plan being edited keeps Slet madplanen, also on another device', async ({ page, openApp, shot }) => {
  const today = await noonToday(page)
  await openApp()
  const discards: unknown[] = []
  const trashes: unknown[] = []
  await page.route('**/rest/v1/rpc/discard_draft', (route) => {
    discards.push(route.request().postDataJSON())
    return route.fulfill({ status: 204 })
  })
  await page.route('**/rest/v1/rpc/trash_plan', (route) => {
    trashes.push(route.request().postDataJSON())
    return route.continue()
  })
  await createPlan(page, { dates: [today, addDays(today, 1)] })
  await expect(page.getByRole('button', { name: 'Slet madplanen' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Kassér forslaget' }).click()
  const confirm = page.getByRole('dialog', { name: 'Kassér forslaget?' })
  await expect(confirm).toContainText('Kan ikke gendannes.')
  await shot('kasser forslaget')
  await confirm.getByRole('button', { name: 'Kassér', exact: true }).click()
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Forslaget er kasseret.' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Madplanen er slettet.' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Slettede madplaner' })).toHaveCount(0)
  await shot('forslaget er kasseret')
  expect(discards).toEqual([{ p_plan: expect.any(String) }])
  expect(trashes).toEqual([])

  await wipe()
  await reloadPlans(page)
  await savedPlan(page, [today, addDays(today, 1)])
  await startEdit(page)
  await expect(page.getByRole('button', { name: 'Kassér forslaget' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Slet madplanen' })).toBeVisible()
  await shot('redigeret madplan med slet')

  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('madplan-plans:edit:')) localStorage.removeItem(key)
  })
  await reloadPlans(page)
  await expect(page.getByRole('button', { name: 'Slet madplanen' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Kassér forslaget' })).toHaveCount(0)
  await shot('aabnet paa en anden enhed')
})
