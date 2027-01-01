import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { Rpc, World } from './world'

const SHOTS = process.env.SHEET_SHOTS
const PHONE = { width: 412, height: 915 }
const SOURCE = 'https://www.eksempelkoekkenet.dk/opskrifter/laks/'
const HOST = 'eksempelkoekkenet.dk'

type Row = Record<string, unknown>

const photo = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 12 8"><rect width="12" height="8" fill="#5d8a4a"/><circle cx="7" cy="4" r="3" fill="#c9773b"/></svg>`

function withPhoto(width: number, height: number) {
  return (w: World) => {
    w.image = () => photo(width, height)
    const source = (r: Row) => (r.id === 'laks-citron' ? { ...r, source_url: SOURCE } : r)
    w.tables.recipes = w.tables.recipes.map(source)
    const browse = w.rpc.browse_recipes as Extract<Rpc, (...a: never[]) => unknown>
    w.rpc.browse_recipes = (args, tables) => (browse(args, tables) as Row[]).map(source)
  }
}

test.use({ deviceScaleFactor: 2 })

const wideOf = (info: TestInfo) => !info.project.use.hasTouch

async function credited(page: Page, info: TestInfo, width: number, height: number) {
  if (!wideOf(info)) await page.setViewportSize(PHONE)
  await boot(page, { hash: '#opskrifter', tweak: withPhoto(width, height) }, wideOf(info))
  await openRecipe(page)
  const sheet = dialog(page)
  const credit = sheet.locator('.dish-photo .photo-credit')
  await expect(credit).toHaveText(`Foto: ${HOST}`)
  await expect(sheet.locator('.dish-photo')).toHaveClass(/\b(cover|contain)\b/)
  await expect.poll(() => credit.evaluate((el) => el.getAnimations().length)).toBe(0)
  return { sheet, credit }
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const theme = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${wideOf(info) ? '1280' : '412'}-${theme}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

test('the photo credit reads in full over a small photo, inside the frame', async ({ page }, info) => {
  const { sheet, credit } = await credited(page, info, 150, 100)
  await shot(page, info, 'small-photo')
  await expect(sheet.locator('.dish-photo')).toHaveClass(/\bcontain\b/)
  expect(await credit.evaluate((el) => el.scrollWidth <= el.clientWidth), 'not cut off').toBe(true)
  const { img, frame, pill } = await credit.evaluate((el) => {
    const photo = el.closest('.dish-photo')!
    const r = el.getBoundingClientRect()
    const b = parseFloat(getComputedStyle(el).borderLeftWidth)
    return {
      img: photo.querySelector('img.dish-photo-img')!.getBoundingClientRect().toJSON() as DOMRect,
      frame: photo.getBoundingClientRect().toJSON() as DOMRect,
      pill: { x: r.x + b, width: r.width - 2 * b, right: r.right - b },
    }
  })
  expect(pill.width, 'wider than the photo').toBeGreaterThan(img.width)
  expect(pill.x, 'inside the frame').toBeGreaterThanOrEqual(frame.x)
  expect(pill.right, 'right edge stays on the photo').toBeCloseTo(img.x + img.width - 8, 0)
})

test('over a full-size photo the credit keeps its corner of the photo', async ({ page }, info) => {
  const { sheet, credit } = await credited(page, info, 2400, 1600)
  await shot(page, info, 'full-photo')
  if (!wideOf(info)) await expect(sheet.locator('.dish-photo')).toHaveClass(/\bcover\b/)
  const { img, right } = await credit.evaluate((el) => ({
    img: el.closest('.dish-photo')!.querySelector('img.dish-photo-img')!.getBoundingClientRect().toJSON() as DOMRect,
    right: el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).borderRightWidth),
  }))
  expect(right).toBeCloseTo(img.x + img.width - 8, 0)
})
