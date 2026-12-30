import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { foodPhoto, type Dish } from './foodPhoto'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.DINNER_CARDS_SHOTS

type Row = Record<string, unknown>

const PHOTOS: Record<string, [Dish, boolean]> = {
  porretaerte: ['tart', false],
  pastasalat: ['pasta', true],
  'chili-sin-carne': ['stew', false],
}

/** Registered after boot, so it answers before the mock backend's flat test images. */
async function photos(page: Page) {
  await page.route(/^https:\/\/img\.visual\.test\/([\w-]+)\.svg/, (route) => {
    const id = new URL(route.request().url()).pathname.slice(1).replace(/\.svg$/, '')
    const [dish, portrait] = PHOTOS[id] ?? ['salad', false]
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: foodPhoto(dish, portrait) })
  })
}

const slotOf = (w: World, date: string) => w.tables.plan_slots.find((s) => s.plan_id === 'p-uge51' && s.date === date)!

function rename(w: World, id: string, name: string) {
  w.tables.recipes.filter((r) => r.id === id).forEach((r: Row) => { r.name = name })
  const cards = w.rpc.recipe_cards as (args: Row, tables: Record<string, Row[]>) => Row[]
  w.rpc.recipe_cards = (args: Row, tables: Record<string, Row[]>) => cards(args, tables).map((r) => (r.id === id ? { ...r, name } : r))
}

const isDesktop = (info: TestInfo) => !info.project.use.hasTouch
const theme = (info: TestInfo) => (info.project.use.colorScheme === 'dark' ? 'dark' : 'light')

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}-${theme(info)}.png`), animations: 'disabled', caret: 'hide' })
}

async function open(page: Page, date: string, dish: string, width: number, tweak?: (w: World) => void, height = 900) {
  await page.setViewportSize({ width, height })
  const booted = await boot(page, { hash: '#madplan/p-uge51', tweak }, true)
  await photos(page)
  await page.locator(`li.day[data-date="${date}"] .dish`).first().click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: new RegExp(dish) })).toBeVisible()
  return { sheet, errors: booted.errors }
}

const rect = (page: Page, selector: string) => dialog(page).locator(selector).evaluateAll((els) => els.map((el) => {
  const r = el.getBoundingClientRect()
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
}))

test.describe('dinner cards on desktop', () => {
  test.beforeEach(({}, info) => test.skip(!isDesktop(info), 'the cards are the desktop head; phones keep the switch'))

  for (const width of [1280, 1630]) {
    test(`at ${width} px the cards name both dishes, share the row up to the X and open the side`, async ({ page }, info) => {
      const { sheet, errors } = await open(page, '2026-12-14', 'Porretærte med gedeost', width)
      const tabs = sheet.getByRole('tablist', { name: 'Middagen' })
      await expect(tabs.getByRole('tab')).toHaveCount(2)
      await expect(tabs.getByRole('tab', { name: 'Ret: Porretærte med gedeost' })).toHaveAttribute('aria-selected', 'true')
      await expect(sheet.getByRole('tablist', { name: 'Retter' })).toBeHidden()

      await tabs.getByRole('tab', { name: 'Tilbehør: Pastasalat med pesto' }).click()
      await expect(sheet.getByRole('heading', { level: 2, name: 'Pastasalat med pesto' })).toBeVisible()
      await expect(tabs.getByRole('tab', { name: /^Tilbehør/ })).toHaveAttribute('aria-selected', 'true')
      await expect(sheet.locator('.dish-photo.cover, .dish-photo.contain')).toBeVisible()
      await expect(sheet.locator('.dinner-card .dish-thumb img')).toHaveCount(2)
      await shot(page, info, `${width}-tilbehoer`)

      const cards = await rect(page, '.dinner-card')
      const [x] = await rect(page, '.sheet-x')
      for (const c of cards) expect(Math.abs(c.width - cards[0].width), 'even widths').toBeLessThanOrEqual(1)
      const gap = x.left - cards[cards.length - 1].right
      expect(gap, 'the cards fill the row up to the X').toBeGreaterThanOrEqual(8)
      expect(gap).toBeLessThanOrEqual(16)
      for (const c of cards) expect(c.height, 'card target').toBeGreaterThanOrEqual(44)

      const chosen = tabs.getByRole('tab', { selected: true })
      await expect(chosen.locator('.dinner-card-meta'), 'the open card does not repeat the time').toHaveCount(0)
      await expect(chosen.locator('.dinner-card-check')).toHaveCount(1)
      await expect(tabs.getByRole('tab', { selected: false }).locator('.dinner-card-meta')).toHaveText('60 min')
      const weight = (sel: string) => tabs.locator(sel).evaluate((el) => Number(getComputedStyle(el).fontWeight))
      expect(await weight('[aria-selected="true"] .dinner-card-name'), 'the open name is not a second title').toBeLessThan(await weight('[aria-selected="false"] .dinner-card-name'))

      const [photo] = await rect(page, '.dish-photo')
      const [head] = await rect(page, '.sheet-head')
      expect(photo.height, 'the side photo is portrait').toBeGreaterThan(photo.width)
      expect(Math.abs(head.top - photo.top), 'the head starts at the photo top').toBeLessThanOrEqual(8)
      expect(errors).toEqual([])
    })
  }

  test('the cards stay at the top while the recipe scrolls', async ({ page }, info) => {
    const { sheet, errors } = await open(page, '2026-12-14', 'Porretærte med gedeost', 1280, undefined, 600)
    const tabs = sheet.getByRole('tablist', { name: 'Middagen' })
    await tabs.getByRole('tab', { name: /^Tilbehør/ }).click()
    await expect(sheet.getByRole('heading', { level: 2, name: 'Pastasalat med pesto' })).toBeVisible()
    const [before] = await rect(page, '.dinner-tabs')
    const scrolled = await sheet.locator('.sheet-scroll').evaluate((el) => {
      el.scrollTo({ top: el.scrollHeight, behavior: 'instant' })
      return el.scrollTop
    })
    expect(scrolled, 'the recipe scrolled').toBeGreaterThan(150)
    const [after] = await rect(page, '.dinner-tabs')
    const [title] = await rect(page, '.sheet-head h2')
    expect(title.bottom, 'the title went under the cards').toBeLessThan(after.top)
    expect(Math.abs(after.top - before.top), 'the cards keep their place').toBeLessThanOrEqual(10)
    await expect(tabs).toBeInViewport()
    await shot(page, info, '1280-scrolled')
    await tabs.getByRole('tab', { name: /^Ret/ }).click()
    await expect(sheet.getByRole('heading', { level: 2, name: 'Porretærte med gedeost' })).toBeVisible()
    expect(await sheet.locator('.sheet-scroll').evaluate((el) => el.scrollTop), 'the other dish opens at its top').toBeLessThanOrEqual(1)
    expect(errors).toEqual([])
  })

  test('a side without a photo shows its category tile', async ({ page }, info) => {
    const { sheet, errors } = await open(page, '2026-12-14', 'Porretærte med gedeost', 1280, (w) => { slotOf(w, '2026-12-14').side_id = 'ris' })
    const side = sheet.getByRole('tab', { name: 'Tilbehør: Kogte ris' })
    await expect(side.locator('.dish-thumb svg')).toHaveCount(1)
    await expect(side.locator('.dish-thumb img')).toHaveCount(0)
    await shot(page, info, '1280-uden-billede')
    expect(errors).toEqual([])
  })

  test('long names clamp to two lines and keep the cards even', async ({ page }, info) => {
    const { sheet, errors } = await open(page, '2026-12-14', 'Porretærte', 1280, (w) => {
      rename(w, 'porretaerte', 'Porretærte med gedeost, timian og ristede valnødder i sprød smørdej med honning')
      rename(w, 'pastasalat', 'Lun pastasalat med grøn pesto, soltørrede tomater, pinjekerner og rucola')
    })
    await expect(sheet.getByRole('tablist', { name: 'Middagen' }).getByRole('tab')).toHaveCount(2)
    const names = await rect(page, '.dinner-card-name')
    const line = await sheet.locator('.dinner-card-name').first().evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
    for (const n of names) expect(n.height, 'two lines at most').toBeLessThanOrEqual(2 * line + 1)
    const cards = await rect(page, '.dinner-card')
    expect(Math.abs(cards[0].width - cards[1].width)).toBeLessThanOrEqual(1)
    await shot(page, info, '1280-lange-navne')
    expect(errors).toEqual([])
  })

  test('a dinner with only a main has no cards', async ({ page }, info) => {
    const { sheet, errors } = await open(page, '2026-12-16', 'Chili sin carne', 1280)
    await expect(sheet.locator('.dinner-cards')).toHaveCount(0)
    await expect(sheet.getByRole('tablist')).toHaveCount(0)
    await shot(page, info, '1280-kun-ret')
    expect(errors).toEqual([])
  })

  test('a staple is a card among the tabs that opens its recipe', async ({ page }, info) => {
    const { sheet, errors } = await open(page, '2026-12-16', 'Chili sin carne', 1280, (w) => { slotOf(w, '2026-12-16').staple_id = 'ris' })
    const tabs = sheet.getByRole('tablist', { name: 'Middagen' })
    await expect(tabs.getByRole('tab')).toHaveCount(2)
    const staple = tabs.getByRole('tab', { name: 'Tilbehør: Ris' })
    await expect(staple).toBeVisible()
    const cards = await rect(page, '.dinner-card')
    expect(cards).toHaveLength(2)
    expect(Math.abs(cards[0].width - cards[1].width), 'the staple card matches the dish card').toBeLessThanOrEqual(1)
    await shot(page, info, '1280-basis')
    await staple.click()
    await expect(staple).toHaveAttribute('aria-selected', 'true')
    await expect(sheet.getByRole('heading', { level: 2, name: 'Kogte ris' })).toBeVisible()
    await expect(sheet.locator('.recipe-meta')).toContainText('Madkabalen')
    await shot(page, info, '1280-basis-opskrift')
    expect(errors).toEqual([])
  })
})

test('phones keep the Ret and Tilbehør switch and show no cards', async ({ page }, info) => {
  test.skip(isDesktop(info), 'phone')
  await page.setViewportSize({ width: 412, height: 915 })
  const { errors } = await boot(page, { hash: '#madplan/p-uge51' }, false)
  await photos(page)
  await page.locator('li.day[data-date="2026-12-14"] .dish').first().click()
  const sheet = dialog(page)
  const tabs = sheet.getByRole('tablist', { name: 'Retter' })
  await tabs.getByRole('tab', { name: /^Tilbehør/ }).click()
  await expect(sheet.getByRole('heading', { level: 2, name: 'Pastasalat med pesto' })).toBeVisible()
  await expect(sheet.getByRole('tablist', { name: 'Middagen' })).toBeHidden()
  await expect(sheet.locator('.dinner-cards')).toBeHidden()
  await expect(sheet.locator('.dish-photo.cover, .dish-photo.contain')).toBeVisible()
  await shot(page, info, '412-tilbehoer')
  expect(errors).toEqual([])
})
