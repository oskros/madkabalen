import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.TABS_SHOTS

const own = (id: string, name: string, own_status: string, extra: Row = {}): Row => ({
  id, name, own_status, meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 20, pre_prep_minutes: null, pre_prep_note: null,
  ingredients: [{ item: '250 g røde linser', quantity: 250, unit: 'g', ingredient: 'røde linser' }], instructions: ['Kog linserne.'],
  updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'plant', replaces_id: null, declined_reason: null, chips: null, ...extra,
})

const OWN = [
  own('u-draft', 'Farmors boller i karry', 'draft', { main_protein: 'pork' }),
  own('u-ready', 'Linsedal', 'ready'),
  own('u-review', 'Tirsdagssuppe', 'in_review'),
  own('u-tagged', 'Mormors frikadeller', 'tagged', { main_protein: 'pork', chips: { suppe: false, boernevenlig: true } }),
]

const withOwn = (w: World) => {
  w.rpc.own_recipes = () => structuredClone(OWN)
  w.rpc.recipe_photo = null
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS || !info.project.use.hasTouch) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `412-${info.project.use.colorScheme}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true })
const search = (page: Page) => page.getByPlaceholder('Søg opskrifter')

test.use({ viewport: { width: 412, height: 915 } })

test('Opskrifter opens on Alle with search and filters; Forslag holds the shelves and Egne the own recipes', async ({ page }, info) => {
  const wide = !info.project.use.hasTouch
  const { errors, unknown } = await boot(page, { tweak: withOwn, hash: '#opskrifter' }, false)
  await expect(page.getByRole('tablist', { name: 'Opskrifter' })).toBeVisible()
  await expect(tab(page, 'Alle')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'recipes-tab-alle')
  await expect(search(page)).toBeVisible()
  await expect(page.locator('.recipe-grid .recipe-card').first()).toBeVisible()
  await expect(page.locator('.shelf')).toHaveCount(0)
  await shot(page, info, '01-alle')

  if (!wide) {
    await page.locator('.filter-btn').click()
    await expect(dialog(page).getByRole('combobox', { name: 'Kilde' })).toBeVisible()
    await shot(page, info, '02-alle-filters')
    await dialog(page).getByRole('combobox', { name: 'Tid' }).selectOption('30')
    await dialog(page).getByRole('button', { name: /^Vis / }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'Valgte filtre' })).toContainText('Højst 30 min')
    await shot(page, info, '02b-alle-filtered')
  }

  await recipesTab(page, 'Forslag')
  await expect(page.locator('.shelf').first()).toBeVisible()
  await expect(search(page)).toHaveCount(0)
  await expect(page.locator('.filter-btn, .filter-col')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Alle opskrifter' })).toHaveCount(0)
  await shot(page, info, '03-forslag')

  await recipesTab(page, 'Egne')
  const list = page.locator('.own-list')
  await expect(list.locator('.recipe-card')).toHaveCount(OWN.length)
  await expect(list.getByRole('button', { name: 'Ny opskrift' })).toBeVisible()
  await expect(list.getByRole('button', { name: 'Fra billede' })).toBeVisible()
  await expect(search(page)).toHaveCount(0)
  await shot(page, info, '04-egne')

  await list.locator('.recipe-card', { hasText: 'Farmors boller i karry' }).click()
  await expect(page.getByRole('dialog', { name: 'Redigér opskrift' })).toBeVisible()
  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

test('the tabs are a tablist: arrow keys, Home and End move between them, and each is at least 44 px to tap', async ({ page }) => {
  await boot(page, { tweak: withOwn, hash: '#opskrifter' }, false)
  const all = page.getByRole('tab')
  await expect(all).toHaveText(['Alle', 'Forslag', 'Favoritter', 'Egne'])
  await expect(tab(page, 'Alle')).toHaveAttribute('tabindex', '0')
  await expect(tab(page, 'Forslag')).toHaveAttribute('tabindex', '-1')
  for (const t of await all.all()) {
    const height = await t.evaluate((el) => Math.max(el.getBoundingClientRect().height, parseFloat(getComputedStyle(el, '::before').height) || 0))
    expect(height).toBeGreaterThanOrEqual(44)
  }

  await tab(page, 'Alle').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, 'Forslag')).toBeFocused()
  await expect(tab(page, 'Forslag')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.shelf').first()).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, 'Favoritter')).toBeFocused()
  await expect(page.locator('.fav-list')).toBeVisible()
  await page.keyboard.press('End')
  await expect(tab(page, 'Egne')).toBeFocused()
  await expect(page.locator('.own-list')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, 'Alle')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(tab(page, 'Egne')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(tab(page, 'Alle')).toHaveAttribute('aria-selected', 'true')
  await expect(search(page)).toBeVisible()
})

test('Opskrifter returns to the tab it was left on, also after a reload', async ({ page }, info) => {
  await boot(page, { tweak: withOwn, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.locator('nav.tabs a[href="#madplan"]').first().click()
  await expect(page.locator('.own-list')).toHaveCount(0)
  await page.locator('nav.tabs a[href="#opskrifter"]').first().click()
  await expect(tab(page, 'Egne')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.own-list .recipe-card').first()).toBeVisible()
  await shot(page, info, '05-remembered')

  await recipesTab(page, 'Forslag')
  await page.reload()
  await expect(tab(page, 'Forslag')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.shelf').first()).toBeVisible()

  await recipesTab(page, 'Favoritter')
  await page.reload()
  await expect(tab(page, 'Favoritter')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.fav-list')).toBeVisible()

  await recipesTab(page, 'Alle')
  await page.reload()
  await expect(tab(page, 'Alle')).toHaveAttribute('aria-selected', 'true')
})

test('an empty Egne offers one primary action', async ({ page }, info) => {
  const { errors } = await boot(page, { hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await expect(page.getByRole('heading', { name: 'Ingen egne opskrifter' })).toBeVisible()
  await expect(page.locator('.own-list .btn.primary')).toHaveText('Ny opskrift')
  await expect(page.locator('.own-list .recipe-card')).toHaveCount(0)
  await shot(page, info, '06-egne-empty')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  await expect(dialog(page).getByRole('heading', { name: 'Ny opskrift' })).toBeVisible()
  expect(errors).toEqual([])
})

test('Se alle and a season ingredient on Forslag open Alle with that filter on', async ({ page }) => {
  await boot(page, { tweak: withOwn, hash: '#opskrifter' }, false)
  await search(page).fill('laks')
  await recipesTab(page, 'Forslag')
  await page.locator('.shelf', { has: page.getByRole('heading', { name: 'Hurtigt i aften' }) }).locator('.shelf-all').click()
  await expect(tab(page, 'Alle')).toHaveAttribute('aria-selected', 'true')
  await expect(search(page)).toHaveValue('')
  await expect(page.getByRole('list', { name: 'Valgte filtre' })).toContainText('Højst 30 min')
})

test('pulling down on Forslag fetches the shelves, the library and the own recipes again', async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, 'pull to refresh is a touch gesture')
  await boot(page, { tweak: withOwn, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Forslag')
  await expect(page.locator('.shelf').first()).toBeVisible()
  const calls: string[] = []
  page.on('request', (r) => {
    const m = /\/rpc\/(plan_candidates|browse_recipes|own_recipes)/.exec(r.url())
    if (m) calls.push(m[1])
  })
  await page.evaluate(async () => {
    const at = document.querySelector('.shelf-title')!
    const touch = (y: number) => new Touch({ identifier: 1, target: at, clientX: 200, clientY: y })
    const fire = (type: string, y: number) => at.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [touch(y)], changedTouches: [touch(y)] }))
    fire('touchstart', 200)
    for (let y = 210; y <= 500; y += 30) {
      fire('touchmove', y)
      await new Promise((r) => requestAnimationFrame(r))
    }
    fire('touchend', 500)
  })
  await expect.poll(() => [...new Set(calls)].sort()).toEqual(['browse_recipes', 'own_recipes', 'plan_candidates'])
})
