import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe, withReviews } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SHEET_SHOTS

const PHONE = { width: 412, height: 915 }

const LINSEDAL = {
  id: 'u-ready', name: 'Linsedal', own_status: 'ready', meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 20,
  pre_prep_minutes: null, pre_prep_note: null, updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'plant', replaces_id: null,
  ingredients: [{ item: '250 g røde linser', quantity: 250, unit: 'g', ingredient: 'røde linser' }],
  instructions: ['Kog linserne i tyve minutter.'],
}

function withOwn(w: World) {
  w.rpc.own_recipes = () => [structuredClone(LINSEDAL)]
  w.rpc.recipe_sources = [{ host: 'valdemarsro.dk', recipes: 812 }, { host: 'egne', recipes: 1 }]
  w.rpc.ingredient_pick = []
  w.rpc.save_recipe = (args: Record<string, unknown>) => ({ id: (args.p as { id?: string }).id ?? 'u-new', own_status: 'ready', updated_at: '2026-12-09T15:00:00Z', wants_ready: false })
  w.tables.recipes.push({
    id: LINSEDAL.id, name: LINSEDAL.name, source_url: null, servings: '4', prep_minutes: 30, cook_minutes: 0, passive_minutes: 20,
    ingredients: LINSEDAL.ingredients, instructions: LINSEDAL.instructions, step_groups: null, image_url: null, pre_prep_minutes: null, pre_prep_note: null,
  })
}

const wideOf = (info: TestInfo) => !info.project.use.hasTouch

async function start(page: Page, info: TestInfo, hash: string, tweak?: (w: World) => void) {
  if (!wideOf(info)) await page.setViewportSize(PHONE)
  return boot(page, { hash, tweak }, wideOf(info))
}

async function shot(page: Page, name: string, info: TestInfo) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = wideOf(info) ? '1280' : '412'
  const theme = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${size}-${theme}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

const still = (l: Locator) => l.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))

const scrollSheet = (page: Page, top: number) => page.locator('.sheet-scroll').last().evaluate((e, t) => e.scrollTo({ top: t, behavior: 'instant' }), top)

test('screenshots of the content sheets and the bottom sheets', async ({ page }, info) => {
  test.skip(!SHOTS, 'screenshots only when SHEET_SHOTS is set')
  await start(page, info, '#opskrifter', (w) => {
    withReviews(w)
    withOwn(w)
  })
  await openRecipe(page)
  await shot(page, '01-recipe', info)
  await scrollSheet(page, 500)
  await shot(page, '02-recipe-scrolled', info)
  await dialog(page).locator('.my-review .link-btn.danger').scrollIntoViewIfNeeded()
  await dialog(page).locator('.my-review .link-btn.danger').click()
  await expect(page.getByRole('dialog', { name: 'Slet anmeldelse?' })).toBeVisible()
  await shot(page, '03-confirm-over-recipe', info)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  await expect(dialog(page).getByRole('heading', { name: 'Ny opskrift' })).toBeVisible()
  await shot(page, '04-own-form', info)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.goto('./#indstillinger')
  await page.locator('.news-pill').click()
  await expect(dialog(page).getByRole('heading', { name: 'Nyheder' })).toBeVisible()
  await shot(page, '05-news', info)
  await page.keyboard.press('Escape')

  await page.goto('./#madplan/planer')
  await page.getByRole('button', { name: /Ny madplan/ }).click()
  await expect(dialog(page)).toBeVisible()
  await shot(page, '06-new-plan-sheet', info)
})

test('on a phone the recipe sheet is a page whose back arrow closes it; on desktop it keeps a sheet with an X', async ({ page }, info) => {
  await start(page, info, '#opskrifter')
  await openRecipe(page)
  const sheet = dialog(page)
  const back = sheet.getByRole('button', { name: 'Tilbage' })
  const x = sheet.getByRole('button', { name: 'Luk' })
  await still(sheet)
  const box = (await sheet.boundingBox())!
  if (wideOf(info)) {
    await expect(back).toBeHidden()
    await expect(x).toBeVisible()
    expect(box.width).toBeLessThan(1280 - 100)
    await x.click()
  } else {
    await expect(x).toBeHidden()
    await expect(back).toBeVisible()
    expect(box).toMatchObject({ x: 0, y: 0, width: PHONE.width, height: PHONE.height })
    const arrow = (await back.boundingBox())!
    expect(arrow.width).toBeGreaterThanOrEqual(44)
    expect(arrow.height).toBeGreaterThanOrEqual(44)
    expect(arrow.x).toBeLessThan(20)
    await scrollSheet(page, 800)
    expect((await back.boundingBox())!.y).toBeGreaterThanOrEqual(0)
    await back.click()
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first()).toBeFocused()
  await expect(page.getByRole('heading', { level: 1, name: 'Opskrifter' })).toBeVisible()
})

test('history back and Escape close only the top sheet, and a confirm stays a bottom sheet', async ({ page }, info) => {
  await start(page, info, '#opskrifter', withReviews)
  await openRecipe(page)
  const recipe = page.locator('.recipe-sheet[role="dialog"]')
  const confirm = page.getByRole('dialog', { name: 'Slet anmeldelse?' })
  const ask = async () => {
    await recipe.locator('.my-review .link-btn.danger').click()
    await expect(confirm).toBeVisible()
  }
  await ask()
  await expect(confirm.getByRole('button', { name: 'Tilbage' })).toHaveCount(0)
  if (!wideOf(info)) {
    await still(confirm)
    const box = (await confirm.boundingBox())!
    expect(box.y).toBeGreaterThan(PHONE.height / 3)
    expect(Math.round(box.y + box.height)).toBe(PHONE.height)
  }
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
  expect(await confirm.evaluate((d) => d.contains(document.activeElement))).toBe(true)

  await page.goBack()
  await expect(confirm).toBeHidden()
  await expect(recipe).toBeVisible()
  await ask()
  await page.keyboard.press('Escape')
  await expect(confirm).toBeHidden()
  await expect(recipe).toBeVisible()
  await page.goBack()
  await expect(recipe).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Opskrifter' })).toBeVisible()
})

test('back on an edited recipe asks first, and Annuller keeps the form with back still working', async ({ page }, info) => {
  await start(page, info, '#opskrifter', withOwn)
  await page.locator('.own-shelf .recipe-card', { hasText: 'Linsedal' }).click()
  await dialog(page).getByRole('button', { name: 'Redigér', exact: true }).click()
  const form = page.locator('.recipe-form[role="dialog"]')
  await form.getByLabel('Navn').fill('Linsedal med kokos')
  const confirm = page.getByRole('dialog', { name: 'Kassér ændringerne?' })

  await page.goBack()
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Annuller' }).click()
  await expect(confirm).toBeHidden()
  await page.waitForTimeout(400)
  await expect(confirm).toBeHidden()
  await expect(form).toBeVisible()

  await page.goBack()
  await expect(confirm).toBeVisible()
  await page.goBack()
  await expect(confirm).toBeHidden()
  await expect(form).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Opskrifter' })).toBeVisible()
})
