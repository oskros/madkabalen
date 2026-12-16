import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe, recipesTab, withReviews } from './harness'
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

  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  await expect(dialog(page).getByRole('heading', { name: 'Ny opskrift' })).toBeVisible()
  await shot(page, '04-own-form', info)
  await scrollSheet(page, 600)
  await shot(page, '04b-own-form-scrolled', info)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.goto('./#indstillinger')
  await page.locator('.news-pill').click()
  await expect(dialog(page).getByRole('heading', { name: 'Nyheder' })).toBeVisible()
  await shot(page, '05-news', info)
  await scrollSheet(page, 600)
  await shot(page, '05b-news-scrolled', info)
  await page.keyboard.press('Escape')

  await page.goto('./#madplan/planer')
  await page.getByRole('button', { name: /Ny madplan/ }).click()
  await expect(dialog(page)).toBeVisible()
  await shot(page, '06-new-plan-sheet', info)
})

test('on a phone the recipe sheet is a page with a small X pinned over the photo; on desktop it keeps a sheet with an X', async ({ page }, info) => {
  await start(page, info, '#opskrifter')
  await openRecipe(page)
  const sheet = dialog(page)
  const x = sheet.getByRole('button', { name: 'Luk' })
  await expect(x).toHaveCount(1)
  await expect(x).toBeVisible()
  await still(sheet)
  const box = (await sheet.boundingBox())!
  if (wideOf(info)) {
    expect(box.width).toBeLessThan(1280 - 100)
  } else {
    await expect(sheet.locator('.sheet-top')).toBeHidden()
    expect(box).toMatchObject({ x: 0, y: 0, width: PHONE.width, height: PHONE.height })
    const tap = (await x.boundingBox())!
    expect(tap.width).toBeGreaterThanOrEqual(44)
    expect(tap.height).toBeGreaterThanOrEqual(44)
    const photo = (await sheet.locator('.dish-photo').boundingBox())!
    const disc = (await x.locator('span').boundingBox())!
    expect(disc.x).toBeGreaterThan(photo.x)
    expect(disc.x + disc.width).toBeLessThan(photo.x + photo.width)
    expect(disc.y).toBeGreaterThan(photo.y)
    expect(disc.y + disc.height).toBeLessThan(photo.y + photo.height)
    await scrollSheet(page, 800)
    expect((await x.boundingBox())!.y).toBe(tap.y)
  }
  await x.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first()).toBeFocused()
  await expect(page.getByRole('heading', { level: 1, name: 'Opskrifter' })).toBeVisible()
})

test('Nyheder and the recipe form close from the same pinned X on a phone', async ({ page }, info) => {
  test.skip(wideOf(info), 'the pinned X is the phone page')
  await start(page, info, '#indstillinger', withOwn)
  await page.locator('.news-pill').click()
  const news = dialog(page)
  await expect(news.getByRole('heading', { name: 'Nyheder' })).toBeVisible()
  await news.getByRole('button', { name: 'Luk' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.goto('./#opskrifter')
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  await expect(form.getByRole('heading', { name: 'Ny opskrift' })).toBeVisible()
  const x = form.getByRole('button', { name: 'Luk' })
  await still(form)
  const title = (await form.getByRole('heading', { name: 'Ny opskrift' }).boundingBox())!
  const tap = (await x.boundingBox())!
  expect(title.x + title.width).toBeLessThan(tap.x)
  await x.click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

async function dragTop(page: Page, from: Locator, dy: number, steps: number) {
  const b = (await from.boundingBox())!
  const x = b.x + b.width / 2
  const y = b.y + 10
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + dy, { steps })
  await page.mouse.up()
}

test('a bottom sheet closes when its top bar is dragged down far enough, and snaps back otherwise', async ({ page }, info) => {
  test.skip(wideOf(info), 'drag-to-close is for phone bottom sheets')
  await start(page, info, '#madplan/planer')
  await page.getByRole('button', { name: /Ny madplan/ }).click()
  const sheet = dialog(page)
  await expect(sheet).toBeVisible()
  await still(sheet)
  const top = sheet.locator('.sheet-top')
  const at = (await sheet.boundingBox())!.y

  await dragTop(page, top, 40, 8)
  await expect(sheet).toBeVisible()
  await still(sheet)
  await expect.poll(async () => (await sheet.boundingBox())!.y).toBe(at)

  await sheet.locator('.sheet-scroll').evaluate((e) => e.scrollTo({ top: 0 }))
  const body = sheet.locator('.sheet-scroll > :not(.sheet-top)').first()
  await dragTop(page, body, 300, 10)
  await page.waitForTimeout(300)
  await expect(sheet).toBeVisible()
  expect((await sheet.boundingBox())!.y).toBe(at)

  await dragTop(page, top, 300, 10)
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Madplaner' })).toBeVisible()
})

test('a page sheet does not drag', async ({ page }, info) => {
  test.skip(wideOf(info), 'drag-to-close is for phone bottom sheets')
  await start(page, info, '#opskrifter')
  await openRecipe(page)
  const sheet = dialog(page)
  await still(sheet)
  await dragTop(page, sheet.locator('.dish-photo'), 400, 10)
  await page.waitForTimeout(300)
  await expect(sheet).toBeVisible()
  expect((await sheet.boundingBox())!.y).toBe(0)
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
  await expect(confirm.getByRole('button', { name: 'Luk' })).toHaveCount(0)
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
  await recipesTab(page, 'Egne')
  await page.locator('.own-list .recipe-card', { hasText: 'Linsedal' }).click()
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

/** A phone recording of drag-to-close, when asked for: a short drag that snaps back, then one that closes. */
const VIDEO = process.env.SHEET_VIDEO

test('video of drag-to-close on a phone', async ({ browser }, info) => {
  test.skip(!VIDEO || wideOf(info) || info.project.use.colorScheme === 'dark', 'one light phone video when SHEET_VIDEO is set')
  const context = await browser.newContext({ ...info.project.use, viewport: PHONE, recordVideo: { dir: VIDEO, size: PHONE } })
  const page = await context.newPage()
  await boot(page, { hash: '#madplan/planer' }, false)
  await page.getByRole('button', { name: /Ny madplan/ }).click()
  const sheet = dialog(page)
  await still(sheet)
  await page.waitForTimeout(600)
  await dragTop(page, sheet.locator('.sheet-top'), 90, 30)
  await page.waitForTimeout(800)
  await dragTop(page, sheet.locator('.sheet-top'), 420, 30)
  await expect(sheet).toBeHidden()
  await page.waitForTimeout(800)
  await context.close()
})

test('on desktop Ny madplan keeps its top edge still while more days and Konfigurér madplan unfold', async ({ page }, info) => {
  test.skip(!wideOf(info), 'a phone bottom sheet grows upward')
  await start(page, info, '#madplan/planer')
  await page.getByRole('button', { name: /Ny madplan/ }).click()
  const sheet = dialog(page)
  await still(sheet)
  const top = (await sheet.boundingBox())!.y
  const tops = async (act: () => Promise<void>) => {
    await page.evaluate(() => {
      const w = window as unknown as { tops: number[] }
      w.tops = []
      const el = document.querySelector('.sheet[role="dialog"]')!
      const t0 = performance.now()
      const tick = () => {
        w.tops.push(el.getBoundingClientRect().top)
        if (performance.now() - t0 < 600) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    const before = (await sheet.boundingBox())!.height
    await act()
    await page.waitForTimeout(700)
    expect((await sheet.boundingBox())!.height).not.toBe(before)
    return page.evaluate(() => (window as unknown as { tops: number[] }).tops)
  }
  const more = await tops(() => sheet.locator('.strip-more').click())
  const unfold = await tops(() => sheet.getByRole('button', { name: /^Konfigurér madplan/ }).evaluate((b: HTMLElement) => b.click()))
  for (const t of [...more, ...unfold]) expect(Math.abs(t - top)).toBeLessThanOrEqual(1)
})
