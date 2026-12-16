import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots and tab measurements of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.FAV_TAB_SHOTS

const WIDTHS = [360, 375, 412]
const FONT_SCALES = [1, 1.15, 1.3]
const PAD_MIN = 6

const OWN_CARD: Row = {
  ...RECIPES.find((r) => r.id === 'linsedal'), id: 'u-mormor', name: 'Mormors frikadeller', source_url: null, image_url: null, main_protein: 'pork', is_vegetarian: false, is_vegan: false,
}

/** Hearted, newest first: the own recipe, a side, Frikadeller and Chili sin carne. Ovnbagt laks has five stars but no heart. */
function withFavourites(w: World) {
  w.tables.household_favourites = [
    { household_id: 'h-visual', recipe_id: 'frikadeller', created_at: '2026-12-04T18:00:00Z', created_by: 'u', recipes: { meal_type: 'main' } },
    { household_id: 'h-visual', recipe_id: 'chili-sin-carne', created_at: '2026-12-01T19:00:00Z', created_by: 'u', recipes: { meal_type: 'main' } },
    { household_id: 'h-visual', recipe_id: 'groen-salat', created_at: '2026-12-08T19:00:00Z', created_by: 'u', recipes: { meal_type: 'side' } },
    { household_id: 'h-visual', recipe_id: 'u-mormor', created_at: '2026-12-10T19:00:00Z', created_by: 'u', recipes: { meal_type: 'main' } },
  ]
  w.rpc.household_recipe_ratings = [{ recipe_id: 'laks-citron', meal_type: 'main', rating: 5, updated_at: '2026-12-10T19:00:00Z' }]
  const cards = w.rpc.recipe_cards as (args: Row) => Row[]
  w.rpc.recipe_cards = (args: Row) => [...cards(args), ...((args.p_ids as string[]).includes('u-mormor') ? [OWN_CARD] : [])]
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })

async function shot(page: Page, info: TestInfo, name: string, clipHeight?: number) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const width = page.viewportSize()!.width
  await page.screenshot({
    path: join(SHOTS, `${name}-${info.project.use.colorScheme}.png`), animations: 'disabled', caret: 'hide',
    clip: clipHeight ? { x: 0, y: 0, width, height: clipHeight } : undefined,
  })
}

for (const width of WIDTHS) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('the four Opskrifter tabs keep their labels whole, padded and tappable at every font size', async ({ page }, info) => {
      test.skip(!info.project.use.hasTouch, 'phone widths only')
      await boot(page, { tweak: withFavourites, hash: '#opskrifter' }, false)
      await recipesTab(page, 'Favoritter')
      await expect(page.getByRole('tab')).toHaveText(['Alle', 'Forslag', 'Favoritter', 'Egne'])
      const rows: Row[] = []
      for (const scale of FONT_SCALES) {
        await page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 17}px` }, scale)
        const seg = await page.getByRole('tablist').evaluate((el) => ({ overflow: el.scrollWidth > el.clientWidth + 0.5 }))
        expect(seg.overflow, `${width} px at ${scale}x: tabs overflow`).toBe(false)
        const tabs = await page.getByRole('tab').evaluateAll((els) => els.map((el) => {
          const label = el.querySelector('.seg-label') as HTMLElement
          const b = el.getBoundingClientRect()
          const l = label.getBoundingClientRect()
          const hit = Math.max(b.height, parseFloat(getComputedStyle(el, '::before').height) || 0)
          return { name: label.textContent, tab: b.width, label: l.width, natural: label.scrollWidth, clipped: label.scrollWidth > label.clientWidth + 0.5 || l.right > b.right, pad: (b.width - l.width) / 2, hit, fontSize: parseFloat(getComputedStyle(el).fontSize) }
        }))
        for (const t of tabs) {
          rows.push({ width, scale, ...t })
          expect(t.clipped, `${width} px at ${scale}x: ${t.name} clipped`).toBe(false)
          expect(t.hit, `${width} px at ${scale}x: ${t.name} target`).toBeGreaterThanOrEqual(44)
          if (scale === 1) expect(t.pad, `${width} px: ${t.name} padding`).toBeGreaterThanOrEqual(PAD_MIN)
        }
        if ((scale === 1 || scale === 1.3) && (width === 360 || width === 412)) await shot(page, info, `tabs-${width}${scale === 1 ? '' : '-1_3x'}`, 640)
      }
      if (SHOTS && info.project.use.colorScheme === 'light') writeFileSync(join(SHOTS, `measure-${width}.json`), JSON.stringify(rows, null, 1))
    })
  })
}

test.describe('Favoritter', () => {
  test('Favoritter lists every hearted recipe, the newest first, and Forslag has no favourites', async ({ page }, info) => {
    const { unknown, errors } = await boot(page, { tweak: withFavourites, hash: '#opskrifter' }, false)
    await recipesTab(page, 'Forslag')
    await expect(page.locator('.shelf').first()).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Jeres favoritter' })).toHaveCount(0)
    await expect(page.locator('.fav-list')).toHaveCount(0)

    await recipesTab(page, 'Favoritter')
    await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'recipes-tab-favoritter')
    const list = page.locator('.fav-list')
    await expect(list.locator('.recipe-card')).toHaveText([/Mormors frikadeller/, /Grøn salat/, /Frikadeller med kartofler/, /Chili sin carne/])
    await expect(list.locator('.fav-count')).toHaveText('4 opskrifter')
    await expect(list.locator('.recipe-card', { hasText: 'Ovnbagt laks' })).toHaveCount(0)
    await expect(page.getByPlaceholder('Søg opskrifter')).toHaveCount(0)
    await shot(page, info, info.project.use.hasTouch ? 'favoritter-390' : 'favoritter-1280')

    await page.reload()
    await expect(tab(page, 'Favoritter')).toHaveAttribute('aria-selected', 'true')
    await expect(list.locator('.recipe-card')).toHaveCount(4)
    expect([...unknown]).toEqual([])
    expect(errors).toEqual([])
  })

  test('clearing a heart on the sheet drops the dish when the sheet closes, and Fortryd puts it back in place', async ({ page }) => {
    const { unknown, errors, tables } = await boot(page, { tweak: withFavourites, hash: '#opskrifter' }, false)
    await recipesTab(page, 'Favoritter')
    const cards = page.locator('.fav-list .recipe-card')
    await expect(cards).toHaveCount(4)
    await cards.filter({ hasText: 'Grøn salat' }).click()
    const sheet = dialog(page)
    const heart = sheet.getByRole('button', { name: 'Favorit' })
    await expect(heart).toHaveAttribute('aria-pressed', 'true')
    await heart.click()
    await expect(heart).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => tables.household_favourites.some((f) => f.recipe_id === 'groen-salat')).toBe(false)
    await expect(cards).toHaveCount(4)

    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(cards).toHaveText([/Mormors frikadeller/, /Frikadeller med kartofler/, /Chili sin carne/])
    const toast = page.getByRole('status').filter({ hasText: 'Fjernet fra favoritter' })
    await expect(toast).toBeVisible()

    await toast.getByRole('button', { name: 'Fortryd' }).click()
    await expect(cards).toHaveText([/Mormors frikadeller/, /Grøn salat/, /Frikadeller med kartofler/, /Chili sin carne/])
    await expect.poll(() => tables.household_favourites.some((f) => f.recipe_id === 'groen-salat')).toBe(true)
    expect([...unknown]).toEqual([])
    expect(errors).toEqual([])
  })

  test('an own recipe opens from Favoritter with the same sheet as from Egne', async ({ page }) => {
    const { unknown, errors } = await boot(page, { tweak: (w) => {
      withFavourites(w)
      w.rpc.own_recipes = () => [{
        id: 'u-mormor', name: 'Mormors frikadeller', own_status: 'ready', meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: null, pre_prep_minutes: null, pre_prep_note: null,
        ingredients: [{ item: '500 g hakket svinekød', quantity: 500, unit: 'g', ingredient: 'hakket svinekød' }], instructions: ['Form fars til boller.'],
        updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'pork', replaces_id: null, declined_reason: null, chips: null,
      }]
      w.rpc.recipe_photo = null
      w.tables.recipes.push({ id: 'u-mormor', name: 'Mormors frikadeller', source_url: null, servings: '4', prep_minutes: 30, cook_minutes: null, passive_minutes: null,
        ingredients: [{ item: '500 g hakket svinekød' }], instructions: ['Form fars til boller.'], step_groups: null, image_url: null, pre_prep_minutes: null, pre_prep_note: null })
    }, hash: '#opskrifter' }, false)
    await recipesTab(page, 'Egne')
    await page.locator('.own-list .recipe-card', { hasText: 'Mormors frikadeller' }).click()
    await expect(dialog(page).locator('.sheet-head .recipe-actions').getByRole('button').first()).toBeVisible()
    const fromEgne = await dialog(page).locator('.sheet-head .recipe-actions').getByRole('button').allTextContents()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await recipesTab(page, 'Favoritter')
    await page.locator('.fav-list .recipe-card', { hasText: 'Mormors frikadeller' }).click()
    await expect(dialog(page).locator('.sheet-head .recipe-actions').getByRole('button')).toHaveText(fromEgne)
    expect([...unknown]).toEqual([])
    expect(errors).toEqual([])
  })

  test('with no hearts it says how to add one', async ({ page }, info) => {
    const { errors } = await boot(page, { hash: '#opskrifter' }, false)
    await recipesTab(page, 'Favoritter')
    await expect(page.getByRole('heading', { name: 'Ingen favoritter endnu' })).toBeVisible()
    await expect(page.locator('.fav-empty-hint')).toHaveText('Tryk på Favorit på en opskrift.')
    await expect(page.locator('.fav-list .recipe-card')).toHaveCount(0)
    await shot(page, info, info.project.use.hasTouch ? 'favoritter-empty-390' : 'favoritter-empty-1280')
    expect(errors).toEqual([])
  })
})
