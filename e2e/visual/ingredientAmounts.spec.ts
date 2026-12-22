import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boot, dialog } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.AMOUNT_SHOTS

/** Herregårdsbøffer (gastromand.dk) and its bearnaise as recipe_detail and recipe_grocery_lines gave them on 2026-12-22. */
const LIVE = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/herregaardsboeffer.json', import.meta.url)), 'utf8')) as { dish: Row; component: Row; shopLines: Row[] }

const LAKS = 'laks-citron'
const DAY = '2026-12-14'

const LONG_AMOUNTS = ['750 g oksebryst', '1 stor håndfuld persille', '2 små dåser hakkede tomater', '½ bundt dild', '2-3 spsk olivenolie', '1 tsk salt']

function asLaks(w: World, detail: Row) {
  const laks = w.tables.recipes.find((r) => r.id === LAKS)!
  Object.assign(laks, { ...detail, id: LAKS, name: 'Ovnbagt laks med citron og dild' })
}

function withLiveDish(w: World) {
  w.tables.households[0].servings = 3
  asLaks(w, LIVE.dish)
  w.tables.recipes = w.tables.recipes.filter((r) => r.id !== LIVE.component.id)
  w.tables.recipes.push(LIVE.component)
  w.rpc.recipe_shop_lines = (args: Row) => (args.p_id === LAKS ? LIVE.shopLines.map((l) => ({ ...l, recipe_id: LAKS })) : [])
  w.tables.plan_slots = [
    ...w.tables.plan_slots.filter((s) => !(s.plan_id === 'p-uge51' && s.date === DAY)),
    { plan_id: 'p-uge51', date: DAY, main_id: LAKS, side_id: null, staple_id: null, locked: false },
  ]
}

function withLongAmounts(w: World) {
  asLaks(w, { servings: '4', ingredients: LONG_AMOUNTS.map((item) => ({ item })), components: [] })
}

async function openLaks(page: Page, fromPlan = false) {
  await (fromPlan ? page.locator(`li.day[data-date="${DAY}"] .dish`) : page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first()).click()
  await expect(dialog(page).locator('section.ing td.amt').first()).toBeVisible()
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await dialog(page).locator('section.ing').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const width = page.viewportSize()!.width
  await dialog(page).locator('section.ing').screenshot({ path: join(SHOTS, `${name}-${width}-${info.project.use.colorScheme}.png`), animations: 'disabled', caret: 'hide' })
}

const widths = (info: TestInfo) => (info.project.name.startsWith('phone') ? [360, 412] : [null])

test('a sub-recipe shows its share and steps, and a scaled handful shows grams', async ({ page }, info) => {
  const { unknown, errors, settled } = await boot(page, { tweak: withLiveDish, hash: '#madplan/p-uge51' }, !info.project.name.startsWith('phone'))
  for (const width of widths(info)) {
    if (width) await page.setViewportSize({ width, height: 915 })
    await openLaks(page, true)
    const sheet = dialog(page)
    const ing = sheet.locator('section.ing')
    await expect(ing.locator('tr.ing-part th')).toHaveText('Hjemmelavet Bearnaise Saucehele opskriften')
    await expect(ing).not.toContainText('Se opskriften via linket.')
    const row = (text: string) => ing.locator('tr', { hasText: text }).locator('td.amt')
    await expect(row('små kartoflerne')).toHaveText('480 g')
    await expect(row('kørvel')).toHaveText('15 g')
    await expect(row('god hvidvinseddike')).toHaveText('3-4 spsk')
    await expect(sheet.locator('section.method').getByRole('heading', { name: 'Hjemmelavet Bearnaise Sauce' })).toBeVisible()
    await settled()
    await shot(page, info, 'herregaard-scaled')
    await sheet.getByRole('group', { name: 'Mængder' }).getByRole('button', { name: 'Original (2)' }).click()
    await expect(row('små kartoflerne')).toHaveText('2 store håndfulde')
    await expect(ing.locator('tr.ing-part th')).toHaveText('Hjemmelavet Bearnaise Sauce⅔ af opskriften')
    await shot(page, info, 'herregaard-original')
    await sheet.getByRole('group', { name: 'Mængder' }).getByRole('button', { name: 'Til 3' }).click()
    await page.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
  }
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('long amounts wrap inside a narrow amount column', async ({ page }, info) => {
  const { unknown, errors, settled } = await boot(page, { tweak: withLongAmounts, hash: '#opskrifter' }, !info.project.name.startsWith('phone'))
  for (const width of widths(info)) {
    if (width) await page.setViewportSize({ width, height: 915 })
    await openLaks(page)
    const ing = dialog(page).locator('section.ing')
    const cell = (text: string) => ing.locator('tr', { hasText: text }).locator('td.amt')
    await expect(cell('persille')).toHaveText('1 stor håndfuld')
    const table = (await ing.locator('table').boundingBox())!
    const column = (await cell('oksebryst').boundingBox())!
    expect(column.width / table.width, 'amount column share of the table').toBeLessThan(0.3)
    const lineHeight = (await cell('salt').boundingBox())!.height
    for (const short of ['oksebryst', 'dild', 'olivenolie']) expect((await cell(short).boundingBox())!.height, short).toBeCloseTo(lineHeight, 0)
    expect((await cell('persille').boundingBox())!.height).toBeGreaterThan(lineHeight)
    await settled()
    await shot(page, info, 'long-amounts')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeHidden()
  }
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a sub-recipe made more than once says how many times', async ({ page }, info) => {
  const { unknown, errors, settled } = await boot(page, { tweak: (w) => { withLiveDish(w); w.tables.households[0].servings = 6 }, hash: '#madplan/p-uge51' }, !info.project.name.startsWith('phone'))
  await openLaks(page, true)
  const ing = dialog(page).locator('section.ing')
  await expect(ing.locator('tr.ing-part th')).toHaveText('Hjemmelavet Bearnaise Sauce2 gange opskriften')
  await expect(ing.locator('tr', { hasText: 'Smør (Jo bedre' }).locator('td.amt')).toHaveText('500 g')
  await settled()
  await shot(page, info, 'herregaard-til-6')
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
