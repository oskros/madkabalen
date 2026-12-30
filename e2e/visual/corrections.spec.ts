import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.CORRECTION_SHOTS

const SOURCE_LINE = '15 dl creme fraiche'
const SOURCE_STEP = 'Bag laksen i 150 minutter, til den netop er gennemstegt.'

function withCorrections(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  const ingredients = structuredClone(laks.ingredients) as { item: string }[]
  ingredients[5].item = '1,5 dl creme fraiche'
  laks.ingredients = ingredients
  laks.corrections = [
    { target: 'line', idx: 5, source: SOURCE_LINE },
    { target: 'servings', idx: null, source: '12' },
    { target: 'step', idx: 3, source: SOURCE_STEP },
  ]
}

async function phone(page: Page, info: TestInfo) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
}

async function shot(page: Page, info: TestInfo, name: string, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? 'phone' : 'pc'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('a corrected line, step and servings show the corrected value and the source text on tap', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withCorrections, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  const marks = sheet.getByRole('button', { name: 'Rettet. Vis kildens tekst' })
  await expect(marks).toHaveCount(3)
  await expect(sheet.getByText('Til 4 personer')).toBeVisible()
  await expect(sheet.locator('section.ing')).toContainText('1,5 dl')
  await expect(sheet.getByText(`Kilden: ${SOURCE_LINE}`)).toHaveCount(0)
  await settled()
  await shot(page, info, 'closed', sheet.locator('section.ing'))

  const line = sheet.locator('section.ing').getByRole('button', { name: 'Rettet. Vis kildens tekst' })
  await line.click()
  await expect(sheet.getByText(`Kilden: ${SOURCE_LINE}`)).toBeVisible()
  await expect(sheet.locator('section.ing').getByRole('button', { name: 'Skjul kildens tekst' })).toHaveAttribute('aria-expanded', 'true')
  await shot(page, info, 'line-open', sheet.locator('section.ing'))

  await sheet.locator('section.method').getByRole('button', { name: 'Rettet. Vis kildens tekst' }).click()
  await expect(sheet.getByText(`Kilden: ${SOURCE_LINE}`)).toHaveCount(0)
  await expect(sheet.getByText(`Kilden: ${SOURCE_STEP}`)).toBeVisible()
  await shot(page, info, 'step-open', sheet.locator('section.method ol.steps').first())

  await sheet.locator('.recipe-meta').getByRole('button', { name: 'Rettet. Vis kildens tekst' }).click()
  await expect(sheet.getByText('Kilden: 12')).toBeVisible()
  await shot(page, info, 'servings-open', sheet.locator('.sheet-head'))

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

const CITED = 'Ikke i kildens liste. Forfatteren i en kommentar: »Til fire personer kan du nøjes med 800 – 1000 g.«'

function withAddedLine(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  const ingredients = structuredClone(laks.ingredients) as { item: string; ingredient?: string }[]
  ingredients.push({ item: '900 g laksefilet', ingredient: 'laks' })
  laks.ingredients = ingredients
  laks.corrections = [{ target: 'add_line', idx: ingredients.length - 1, source: null, cited: CITED }]
}

test('a line we added shows the mark and where the source gives it on tap', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withAddedLine, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  const ing = sheet.locator('section.ing')
  await expect(ing).toContainText('900 g')
  const mark = ing.getByRole('button', { name: 'Tilføjet. Vis kilden' })
  await expect(mark).toHaveCount(1)
  await expect(sheet.getByText(CITED, { exact: false })).toHaveCount(0)
  await settled()
  await mark.click()
  await expect(ing.getByText(CITED)).toBeVisible()
  await expect(ing.getByRole('button', { name: 'Skjul kilden' })).toHaveAttribute('aria-expanded', 'true')
  await shot(page, info, 'added-open', ing)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a recipe without corrections shows no mark', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors } = await boot(page, { hash: '#opskrifter' }, false)
  await openRecipe(page)
  await expect(dialog(page).locator('.source-mark')).toHaveCount(0)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

const SOURCE_NAME = 'Oven-Baked Salmon with Lemon, Fresh Dill and a Creamy Garlic Dressing Recipe'

/** On a phone the close button floats over the page, so the title scrolled to the top keeps clear of it. */
async function titleClear(sheet: Locator) {
  const close = sheet.page().locator('.sheet-float-x:visible')
  if (!(await close.count())) return
  const title = sheet.locator('h2')
  await title.evaluate((e) => e.scrollIntoView({ block: 'start' }))
  const [t, x] = [await title.boundingBox(), await close.boundingBox()]
  const text = await title.evaluate((e) => {
    const r = document.createRange()
    r.selectNodeContents(e)
    return Math.max(...[...r.getClientRects()].map((c) => c.right))
  })
  const overlapsRows = t && x && x.y < t.y + t.height && x.y + x.height > t.y
  if (overlapsRows) expect(text, 'title text runs under the close button').toBeLessThanOrEqual(x!.x)
}

function withTranslation(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  laks.corrections = [
    { target: 'line', idx: 0, source: '1.3 lb salmon fillet', kind: 'translation' },
    { target: 'line', idx: 2, source: '1 bunch dill', kind: 'translation' },
    { target: 'name', idx: null, source: SOURCE_NAME, kind: 'translation' },
    { target: 'step', idx: 0, source: 'Preheat the oven to 400°F.', kind: 'translation' },
    { target: 'step', idx: 3, source: 'Bake the salmon for 15 minutes, until just cooked through.', kind: 'translation' },
  ]
}

test('a translated recipe shows one note instead of a mark per line, and the source\'s own words on tap', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withTranslation, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  await expect(sheet.locator('.source-mark')).toHaveCount(0)
  await expect(sheet.getByText('Oversat fra engelsk.')).toHaveCount(1)
  const toggle = sheet.getByRole('button', { name: 'Vis original' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(sheet.locator('h2')).toHaveText('Ovnbagt laks med citron og dild')
  await settled()
  await titleClear(sheet)
  await shot(page, info, 'translated')

  await toggle.click()
  await expect(sheet.locator('h2')).toHaveText(SOURCE_NAME)
  await expect(sheet.locator('section.ing')).toContainText('salmon fillet')
  await expect(sheet.locator('section.ing')).toContainText('bunch')
  await expect(sheet.locator('section.ing')).toContainText('økologisk citron')
  await expect(sheet.getByText('Preheat the oven to 400°F.')).toBeVisible()
  await expect(sheet.getByText('Læg laksen i et ovnfast fad, dryp med olie og krydr med salt og peber.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Vis oversættelse' })).toHaveAttribute('aria-pressed', 'true')
  await titleClear(sheet)
  await shot(page, info, 'translated-original')

  await sheet.getByRole('button', { name: 'Vis oversættelse' }).click()
  await expect(sheet.getByText('Tænd ovnen på 200 grader.')).toBeVisible()
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
