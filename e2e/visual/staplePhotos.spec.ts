import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { GREEN_RECIPES, GREENS, STAPLES, type World } from './world'

type Row = Record<string, unknown>

const SHOTS = process.env.STAPLE_PHOTO_SHOTS

const pexels = (photographer: string, id: number) => ({ photographer, site: 'Pexels', page_url: `https://www.pexels.com/photo/${id}/`, licence: null, licence_url: null })

const PHOTOS: Record<string, Row> = {
  ris: { file: 'staples/ris.webp', ...pexels('IARA MELO', 30635681) },
  ovnfritter: { file: 'staples/ovnfritter.webp', ...pexels('Kai-Chieh Chan', 5652262) },
  raakost: { file: 'staples/raakost.webp', ...pexels('Gu Ko', 37332350) },
  'simpel-salat': { file: 'staples/simpel-salat.webp', ...pexels('Jimmy Ramírez', 6006990) },
  kartofler: {
    file: 'staples/kartofler.webp', photographer: 'Aw58', site: 'Wikimedia Commons',
    page_url: 'https://commons.wikimedia.org/wiki/File:Gotowane_ziemniaki_z_koperkiem_-_2025.07.24.jpg',
    licence: 'CC BY 4.0', licence_url: 'https://creativecommons.org/licenses/by/4.0/',
  },
}

function withStaplePhotos(w: World) {
  for (const s of GREENS) if (!STAPLES.some((x) => x.id === s.id)) STAPLES.push({ ...s, category: 'vegetable' })
  w.rpc.household_staples = STAPLES.map(({ category: _, ...s }) => s)
  w.tables.recipes.push(...structuredClone(GREEN_RECIPES))
  w.tables.recipes = w.tables.recipes.map((r) => {
    const staple = String(r.id).replace(/^madkabalen-/, '')
    return r.house && PHOTOS[staple] ? { ...r, photo: PHOTOS[staple] } : r
  })
  w.tables.plan_slots = [
    ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
    { plan_id: 'p-uge51', date: '2026-12-14', main_id: 'frikadeller', side_id: null, staple_id: 'ris', topping_id: 'simpel-salat', locked: false },
    { plan_id: 'p-uge51', date: '2026-12-15', main_id: 'torsk-fad', side_id: null, staple_id: 'ovnfritter', topping_id: 'raakost', locked: false },
    { plan_id: 'p-uge51', date: '2026-12-16', main_id: 'chili-sin-carne', side_id: null, staple_id: 'kartofler', topping_id: 'groentsagsstave', locked: false },
  ]
}

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `412-${dark ? 'dark' : 'light'}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

async function openStaple(page: Page, date: string, label: string) {
  await page.locator(`li.day[data-date="${date}"] .staple-line`, { hasText: label }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2 })).toBeVisible()
  return sheet
}

test.use({ viewport: { width: 412, height: 915 } })

test('a staple sheet shows its own photo with the photographer credited; a staple without one keeps its plain header', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withStaplePhotos, hash: '#madplan/p-uge51' }, false)

  const cases = [
    { date: '2026-12-14', label: 'Ris', key: 'ris', name: 'Kogte ris', credit: 'Foto: IARA MELO / Pexels', page: 'https://www.pexels.com/photo/30635681/' },
    { date: '2026-12-15', label: 'Fritter', key: 'ovnfritter', name: 'Sprøde ovnfritter', credit: 'Foto: Kai-Chieh Chan / Pexels', page: 'https://www.pexels.com/photo/5652262/' },
    { date: '2026-12-15', label: 'Råkost', key: 'raakost', name: 'Råkost', credit: 'Foto: Gu Ko / Pexels', page: 'https://www.pexels.com/photo/37332350/' },
    { date: '2026-12-14', label: 'Simpel salat', key: 'simpel-salat', name: 'Simpel salat', credit: 'Foto: Jimmy Ramírez / Pexels', page: 'https://www.pexels.com/photo/6006990/' },
  ]
  for (const c of cases) {
    const sheet = await openStaple(page, c.date, c.label)
    await expect(sheet.getByRole('heading', { level: 2, name: c.name })).toBeVisible()
    const photo = sheet.locator('.dish-photo')
    await expect(photo).toHaveClass(/\b(cover|contain)\b/)
    expect(await photo.locator('img.dish-photo-img').evaluate((img: HTMLImageElement) => img.naturalWidth), 'served by the app').toBe(800)
    const credit = photo.locator('a.photo-credit')
    await expect(credit).toHaveText(c.credit)
    await expect(credit).toHaveAttribute('href', c.page)
    await expect(sheet.getByRole('button', { name: 'Vis original' })).toHaveCount(0)
    await page.mouse.move(0, 0)
    await shot(page, `staple-${c.key}`, dark)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
  }

  const potatoes = await openStaple(page, '2026-12-16', 'Kartofler')
  const licensed = potatoes.locator('.dish-photo span.photo-credit')
  await expect(licensed).toHaveText('Foto: Aw58 / Wikimedia Commons, CC BY 4.0')
  await expect(licensed.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/')
  await expect(licensed.getByRole('link', { name: 'Foto: Aw58 / Wikimedia Commons' })).toHaveAttribute('href', PHOTOS.kartofler.page_url as string)
  await page.mouse.move(0, 0)
  await shot(page, 'staple-kartofler-cc-by', dark)
  await page.keyboard.press('Escape')

  const sticks = await openStaple(page, '2026-12-16', 'Grøntsagsstave')
  await expect(sticks.getByRole('heading', { level: 2, name: 'Grøntsagsstave' })).toBeVisible()
  await expect(sticks.locator('.ing')).toContainText('gulerødder')
  await expect(sticks.locator('.dish-photo')).toHaveCount(0)
  await shot(page, 'staple-groentsagsstave-no-photo', dark)

  await settled()
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
