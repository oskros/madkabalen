import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SUB_RECIPE_SHOTS

const POINTER = 'Se opskriften via linket.'

function withComponent(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  const ingredients = structuredClone(laks.ingredients) as { item: string }[]
  ingredients.push({ item: POINTER })
  laks.ingredients = ingredients
  w.tables.recipes = w.tables.recipes.filter((r) => r.id !== 'bearnaise')
  w.tables.recipes.push({
    id: 'bearnaise', name: 'Hjemmelavet bearnaise sauce', servings: '4', meal_type: 'side', source_url: null, image_url: null,
    prep_minutes: 25, cook_minutes: null, passive_minutes: 15, pre_prep_minutes: null, pre_prep_note: null,
    ingredients: [{ item: '250 g smør' }, { item: '4 æggeblommer' }, { item: '1 bundt estragon' }],
    instructions: ['Smelt smørret.', 'Pisk æggeblommerne over vandbad og pisk smørret i.'],
  })
  laks.components = [{
    idx: ingredients.length - 1, id: 'bearnaise', name: 'Hjemmelavet bearnaise sauce', factor: 0.5, servings: '4', active_minutes: 25, passive_minutes: 15,
    ingredients: [{ item: '250 g smør' }, { item: '4 æggeblommer' }, { item: '1 bundt estragon' }],
  }]
}

async function phone(page: Page, info: TestInfo) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
}

async function shot(page: Page, info: TestInfo, name: string, element: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? 'phone' : 'pc'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await element.screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('a line that defers to another recipe shows that recipe\'s share of ingredients and its steps', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withComponent, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  const ing = sheet.locator('section.ing')
  await expect(ing.locator('tr.ing-part th')).toHaveText('Hjemmelavet bearnaise sauce½ af opskriften')
  await expect(ing).not.toContainText(POINTER)
  await expect(ing).toContainText('125 g')
  await expect(ing.locator('tr', { hasText: 'æggeblommer' }).locator('td.amt')).toHaveText('2')
  const method = sheet.locator('section.method')
  await expect(method.getByRole('heading', { name: 'Hjemmelavet bearnaise sauce' })).toBeVisible()
  await expect(method).toContainText('Pisk æggeblommerne over vandbad')
  await settled()
  await shot(page, info, 'ingredients', ing)
  await shot(page, info, 'steps', method)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
