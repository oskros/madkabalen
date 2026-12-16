import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.FAVOURITE_SHOTS

const candidates = (args: Row) => {
  const ids = args.p_ids as string[] | undefined
  return RECIPES.filter((r) => r.meal_type === (args.p_meal_type ?? 'main') && (!ids || ids.includes(r.id as string)))
}

/** Frikadeller and Chili sin carne are hearted; Ovnbagt laks has five stars but no heart, so it is no favourite. The draft asks for nothing else. */
function withFavourites(w: World) {
  w.tables.household_favourites = [
    { household_id: 'h-visual', recipe_id: 'frikadeller', created_at: '2026-12-01T18:00:00Z', created_by: 'u', recipes: { meal_type: 'main' } },
    { household_id: 'h-visual', recipe_id: 'chili-sin-carne', created_at: '2026-12-04T19:00:00Z', created_by: 'u', recipes: { meal_type: 'main' } },
  ]
  w.rpc.household_recipe_ratings = [{ recipe_id: 'laks-citron', meal_type: 'main', rating: 5, updated_at: '2026-12-10T19:00:00Z' }]
  const browse = w.rpc.browse_recipes as (args: Row, tables: Record<string, Row[]>) => Row[]
  w.rpc.browse_recipes = (args: Row, tables: Record<string, Row[]>) => {
    const rows = browse(args, tables)
    if (!args.p_favourites) return rows
    const hearted = new Set(tables.household_favourites.map((f) => f.recipe_id))
    const hits = rows.filter((r) => hearted.has(r.id))
    return hits.map((r) => ({ ...r, total: hits.length }))
  }
  w.rpc.plan_candidates = candidates
  const draft = w.tables.plans.find((p) => p.id === 'p-uge51')!
  draft.settings = { vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] }
  w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
    const id = args.p_plan as string
    tables.plan_slots = [...tables.plan_slots.filter((s) => s.plan_id !== id), ...(args.p_slots as Row[]).map((s) => ({ plan_id: id, ...s }))]
    const plan = tables.plans.find((p) => p.id === id)
    if (plan && args.p_settings) plan.settings = args.p_settings
    return id
  }
}

async function shot(page: Page, name: string, dark: boolean, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

test('the household hearts a dish on its sheet and clears the heart again', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withFavourites, hash: '#opskrifter' }, false)
  await page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()
  const sheet = dialog(page)
  const heart = sheet.getByRole('button', { name: 'Favorit' })
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  const box = await heart.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = getComputedStyle(el, '::before')
    return { height: r.height, before: hit.content !== 'none' ? Math.max(r.height, r.height - 2 * parseFloat(hit.top)) : r.height }
  })
  expect(box.before).toBeGreaterThanOrEqual(44)
  await shot(page, 'heart-off', dark, sheet)

  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => tables.household_favourites.some((f) => f.recipe_id === 'laks-citron')).toBe(true)
  await shot(page, 'heart-on', dark, sheet)

  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => tables.household_favourites.some((f) => f.recipe_id === 'laks-citron')).toBe(false)
  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

test('Favoritdage keeps the favourites in the plan and marks the summary when too few fit', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withFavourites, hash: '#madplan/p-uge51' }, false)
  await page.getByRole('button', { name: /^Konfigurér madplan/ }).first().click()
  const sheet = dialog(page)
  await expect(sheet.getByText('Favoritdage', { exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Om favoritdage' })).toHaveCount(0)
  const row = sheet.locator('.fav-row')
  await row.scrollIntoViewIfNeeded()
  await shot(page, 'favoritdage-block', dark)

  for (let i = 0; i < 3; i++) await sheet.getByRole('button', { name: 'Flere favoritdage' }).click()
  await expect(row.locator('output')).toHaveText('3')
  await shot(page, 'favoritdage-setting', dark, row)
  await sheet.getByRole('button', { name: 'Opdatér', exact: true }).click()

  await expect(page.getByRole('button', { name: /^Konfigurér madplan: 2 af 3 favoritdage \(for få favoritter passer\)/ })).toBeVisible()
  await expect(page.locator('.plan-setting .summary-warn')).toHaveCount(1)
  await expect(page.locator('.dish', { hasText: 'Frikadeller' })).toHaveCount(1)
  await expect(page.locator('.dish', { hasText: 'Chili sin carne' })).toHaveCount(1)
  await settled()
  await expect(page.locator('.draft-actions .shuffle-all')).toBeEnabled()
  await shot(page, 'favoritdage-short', dark)
  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

test('Vælg selv shows the favourites shelf for a dinner', async ({ page }) => {
  await boot(page, { tweak: withFavourites, hash: '#madplan/p-uge51' }, false)
  await page.locator('.day-more').nth(1).click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Vælg selv', exact: true }).click()
  const shelf = page.locator('.picker-layer .shelf', { has: page.getByRole('heading', { name: 'Jeres favoritter' }) })
  await expect(shelf.locator('.recipe-card')).toHaveText([/Chili sin carne/, /Frikadeller/])
})

test('Se alle on Jeres favoritter in Vælg selv lists only the hearted dishes, not the five-star one', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors } = await boot(page, { tweak: withFavourites, hash: '#madplan/p-uge51' }, false)
  await page.locator('.day-more').nth(1).click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Vælg selv', exact: true }).click()
  const picker = page.locator('.picker-layer')
  const shelf = picker.locator('.shelf', { has: page.getByRole('heading', { name: 'Jeres favoritter' }) })
  await expect(shelf.locator('.recipe-card')).toHaveText([/Chili sin carne/, /Frikadeller/])
  await shelf.locator('.shelf-all').click()
  await expect(picker.getByRole('button', { name: /Favoritter/ }).first()).toBeVisible()
  const cards = picker.locator('.recipe-grid .recipe-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.filter({ hasText: 'Ovnbagt laks' })).toHaveCount(0)
  await shot(page, 'se-alle', dark)
  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})
