import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { GROCERY, USER, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.RECIPE_LIST_SHOTS

const TAERTE = 'porretaerte'
const DISH = 'Porretærte med gedeost'
const LAKS = 'laks-citron'
const LAKS_DISH = 'Ovnbagt laks med citron og dild'

const LINES: Record<string, [string, string, string][]> = {
  ...GROCERY,
  [TAERTE]: [['2 porrer', 'porre', 'vegetable'], ['100 g gedeost', 'gedeost', 'cheese'], ['1 rulle tærtedej', 'tærtedej', 'chilled']],
}

const shopLines = (id: string): Row[] => [
  ...(LINES[id] ?? []).map(([raw, name, category], i) => ({
    recipe_id: id, ingredient_index: i, raw, name, category, parsed_item: name, parsed_quantity: null, parsed_unit: null, quantity_basis: null,
    recipe_servings: '4', list_name: null, extra: false, shop: null, buy: null, staple: false, scale: 1, grams: null,
  })),
  {
    recipe_id: id, ingredient_index: 9, raw: '1 tsk salt', name: 'salt', category: 'spice', parsed_item: 'salt', parsed_quantity: 1, parsed_unit: 'tsk', quantity_basis: null,
    recipe_servings: '4', list_name: null, extra: false, shop: { staple: true }, buy: null, staple: false, scale: 1, grams: null,
  },
]

const withShopLines = (w: World) => {
  w.rpc.recipe_shop_lines = (args: Row) => shopLines(String(args.p_id))
}

const sheetLine = (id: string, recipe: string, dish: string, name: string, category: string, over: Row = {}): Row => ({
  id, list_id: 'l-indkob', name, key: name, category, qty: 1, unit: null, amount_text: null, note: dish, position: 100, checked_at: null, checked_by: null,
  added_by: USER.id, created_at: '2026-12-09T09:00:00Z', plan_id: null, plan_date: null, recipe_id: recipe, cleared_at: null, pending: false, have_at: null,
  family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, ...over,
})

/** The tart put on the plan's list from its sheet, with the list grouped by recipe. */
const withAdded = (w: World) => {
  withShopLines(w)
  w.tables.shopping_lists.find((l) => l.id === 'l-indkob')!.group_by = 'opskrift'
  w.tables.list_items.push(
    sheetLine('r-porre', TAERTE, DISH, 'porre', 'vegetable', { qty: 2 }),
    sheetLine('r-gedeost', TAERTE, DISH, 'gedeost', 'cheese', { qty: 100, unit: 'g' }),
    sheetLine('r-dej', TAERTE, DISH, 'tærtedej', 'chilled'),
    sheetLine('r-salt', TAERTE, DISH, 'salt', 'spice', { unit: 'tsk', have_at: '2026-12-09T09:00:00Z' }),
  )
}

test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 })

const settleFrame = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

async function shoot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await settleFrame(page)
  await page.screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

const toast = (page: Page, action = 'Fortryd') => page.getByRole('status').filter({ has: page.getByRole('button', { name: action }) })
const added = (tables: Record<string, Row[]>, recipe = TAERTE) => tables.list_items.filter((i) => i.recipe_id === recipe && i.plan_id === null)

async function openRecipe(page: Page, name = DISH): Promise<Locator> {
  await page.locator('.recipe-card', { hasText: name }).first().click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { name })).toBeVisible()
  return sheet
}

test('Tilføj varer asks which list, adds the dish for the servings shown, and Fortryd takes exactly those lines off again', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withShopLines, hash: '#opskrifter' }, false)
  const sheet = await openRecipe(page)
  const button = sheet.getByRole('button', { name: 'Tilføj varer' })
  await expect(button).toBeEnabled()
  await button.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await shoot(page, 'button', dark)

  const before = tables.list_items.length
  await button.click()
  const picker = page.getByRole('dialog', { name: 'Tilføj varer' })
  await expect(picker.getByText('Til 4 personer')).toBeVisible()
  await expect(picker.getByRole('radio')).toHaveCount(2)
  await expect(picker.getByRole('radio', { name: /^Indkøb/ })).toBeChecked()
  await expect(picker.getByRole('radio', { name: /^Juleaften/ })).toBeVisible()
  await expect(picker.getByText('Byggemarked')).toHaveCount(0)
  await shoot(page, 'picker', dark)

  await picker.getByRole('button', { name: 'Tilføj', exact: true }).click()
  await expect(toast(page)).toContainText('3 varer på Indkøb.')
  await expect.poll(() => added(tables).map((i) => [i.key, i.list_id, i.note, i.have_at === null]).sort()).toEqual([
    ['gedeost', 'l-indkob', DISH, true], ['porre', 'l-indkob', DISH, true], ['salt', 'l-indkob', DISH, false], ['tærtedej', 'l-indkob', DISH, true],
  ])
  await shoot(page, 'added-toast', dark)

  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect.poll(() => added(tables)).toEqual([])
  expect(tables.list_items.length).toBe(before)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a dish already on the list warns with Ligger allerede på listen, offers Tilføj igen, and Fjern fra listen takes it off with an undo', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withAdded, hash: '#opskrifter' }, false)
  const sheet = await openRecipe(page)
  await sheet.getByRole('button', { name: 'Tilføj varer' }).click()
  const picker = page.getByRole('dialog', { name: 'Tilføj varer' })
  await expect(picker.getByRole('status')).toContainText('Ligger allerede på listen.')
  await expect(picker.getByRole('radio', { name: /^Indkøb.*Ligger allerede på listen/ })).toBeChecked()
  await expect(picker.getByRole('button', { name: 'Tilføj igen' })).toBeVisible()
  await shoot(page, 'duplicate', dark)

  await picker.getByRole('radio', { name: /^Juleaften/ }).check({ force: true })
  await expect(picker.getByRole('status')).toHaveCount(0)
  await expect(picker.getByRole('button', { name: 'Tilføj', exact: true })).toBeVisible()
  await picker.getByRole('radio', { name: /^Indkøb/ }).check({ force: true })

  await picker.getByRole('button', { name: 'Fjern fra listen' }).click()
  await expect(toast(page)).toContainText('Fjernet fra Indkøb.')
  await expect.poll(() => added(tables)).toEqual([])
  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect.poll(() => added(tables).map((i) => i.id).sort()).toEqual(['r-dej', 'r-gedeost', 'r-porre', 'r-salt'])

  await sheet.getByRole('button', { name: 'Tilføj varer' }).click()
  await page.getByRole('dialog', { name: 'Tilføj varer' }).getByRole('button', { name: 'Tilføj igen' }).click()
  await expect(toast(page)).toContainText('3 varer på Indkøb.')
  await expect.poll(() => added(tables).length).toBe(8)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('grouped by recipe, the dish gets its own card whose Fjern takes its lines off, and Fortryd puts them back', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withAdded, hash: '#lister/l-indkob' }, false)
  const card = page.locator('section.section-card').filter({ has: page.getByRole('heading', { name: new RegExp(DISH) }) })
  await expect(card.getByRole('checkbox', { name: 'porre' })).toBeVisible()
  await expect(card.getByRole('checkbox')).toHaveCount(3)
  await expect(card.locator('.row-hint')).toHaveCount(0)
  await shoot(page, 'list', dark)

  await card.getByRole('button', { name: `Fjern ${DISH} fra listen` }).click()
  await expect(toast(page)).toContainText(`${DISH} fjernet.`)
  await expect(card).toHaveCount(0)
  await expect.poll(() => added(tables)).toEqual([])
  await shoot(page, 'list-removed', dark)

  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(card.getByRole('checkbox')).toHaveCount(3)
  await expect.poll(() => added(tables).length).toBe(4)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a dish the plan already put on the list warns Fra madplanen, with nothing to remove', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withShopLines, hash: '#opskrifter' }, false)
  await expect.poll(() => tables.list_items.filter((i) => i.plan_id === 'p-uge50' && i.recipe_id === LAKS).length).toBeGreaterThan(0)
  await settled()
  const sheet = await openRecipe(page, LAKS_DISH)
  await sheet.getByRole('button', { name: 'Tilføj varer' }).click()
  const picker = page.getByRole('dialog', { name: 'Tilføj varer' })
  await expect(picker.getByRole('status')).toContainText('Ligger allerede på listen. Fra madplanen.')
  await expect(picker.getByRole('button', { name: 'Fjern fra listen' })).toHaveCount(0)
  await shoot(page, 'duplicate-plan', dark)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a dish put on the list before its dinner is in the plan is taken over by the plan, not doubled', async ({ page }) => {
  const sheetLines = (w: World) => {
    w.tables.shopping_lists.find((l) => l.id === 'l-indkob')!.group_by = 'opskrift'
    w.tables.list_items.push(
      sheetLine('r-laks', LAKS, LAKS_DISH, 'laks', 'fish', { qty: 600, unit: 'g' }),
      sheetLine('r-citron', LAKS, LAKS_DISH, 'citron', 'fruit', { checked_at: '2026-12-09T10:00:00Z', checked_by: USER.id }),
    )
  }
  const { unknown, errors, tables } = await boot(page, { tweak: sheetLines, hash: '#lister/l-indkob' }, false)
  await expect.poll(() => tables.list_items.filter((i) => i.id === 'r-laks' || i.id === 'r-citron').map((i) => [i.id, i.plan_id, i.checked_at !== null])).toEqual([
    ['r-laks', 'p-uge50', false], ['r-citron', 'p-uge50', true],
  ])
  await expect.poll(() => tables.list_items.filter((i) => i.plan_id === 'p-uge50' && i.recipe_id === LAKS).map((i) => i.key).sort()).toEqual(['citron', 'dild', 'laks'])
  await expect(page.getByRole('heading', { name: new RegExp(`Man 7\\.: ${LAKS_DISH}`) })).toBeVisible()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
