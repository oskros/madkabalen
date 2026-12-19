import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PLAN_COLUMNS_SHOTS

const WIDTHS = [1280, 1740]
const PX = 1

const twoDays = (w: World) => {
  w.tables.plan_slots = w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51' || s.date === '2026-12-14' || s.date === '2026-12-15')
}

type Box = { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const right = (b: Box) => b.x + b.width

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}-${info.project.use.colorScheme}.png`), animations: 'disabled', caret: 'hide' })
}

const toEnd = (page: Page) => page.evaluate(() => {
  document.body.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
})

for (const width of WIDTHS) {
  for (const [label, tweak] of [['four days', undefined], ['two days', twoDays]] as const) {
    test(`${width} px, ${label}: the draft shares one column and the footer spans the screen`, async ({ page }, info) => {
      test.skip(info.project.use.hasTouch === true, 'wide screens only')
      await page.setViewportSize({ width, height: 900 })
      const { errors } = await boot(page, { hash: '#madplan/p-uge51', tweak }, true)
      await expect(page.locator('.draft-actions')).toBeVisible()

      const head = await box(page.locator('.page-head'))
      const left = head.x
      const edge = right(head)
      const title = await box(page.locator('.page-title'))
      const back = await box(page.locator('.page-back'))
      const avatar = await box(page.locator('.avatar-btn'))
      expect(Math.abs(title.x - left), 'title on the left edge').toBeLessThanOrEqual(PX)
      expect(back.y + back.height, 'back link above the title').toBeLessThanOrEqual(title.y + PX)
      expect(Math.abs(right(avatar) - edge), 'avatar on the right edge').toBeLessThanOrEqual(PX)

      const rules = await box(page.locator('.draft-tools .plan-setting').first())
      expect(Math.abs(rules.x - left), 'Konfigurér left').toBeLessThanOrEqual(PX)
      expect(Math.abs(right(rules) - edge), 'Konfigurér right').toBeLessThanOrEqual(PX)

      const days = await box(page.locator('.days.dated'))
      expect(Math.abs(days.x - left), 'day grid left').toBeLessThanOrEqual(PX)
      expect(Math.abs(right(days) - edge), 'day grid right').toBeLessThanOrEqual(PX)
      const cards = await page.locator('.days.dated > .day').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right))
      expect(Math.abs(Math.max(...cards) - edge), 'cards reach the right edge').toBeLessThanOrEqual(PX)

      for (const [what, l] of [
        ['Tilføj', page.locator('.add-day:not(.before) .link-btn')],
        ['season line', page.locator('.season-line')],
        ['Kassér', page.getByRole('button', { name: 'Kassér forslaget' })],
      ] as const) expect(Math.abs((await box(l)).x - left), `${what} left`).toBeLessThanOrEqual(PX + 1)

      const strip = page.locator('.draft-actions')
      const band = await box(strip)
      expect(band.x, 'footer starts at the screen edge').toBeLessThanOrEqual(0)
      expect(right(band), 'footer ends at the screen edge').toBeGreaterThanOrEqual(width)
      expect(Math.round(band.y + band.height), 'footer at the foot of the screen').toBe(900)
      const look = await strip.evaluate((e) => getComputedStyle(e))
      expect(look.borderTopWidth).toBe('1px')
      expect(look.boxShadow).not.toBe('none')

      const gem = await box(page.getByRole('button', { name: 'Gem madplanen' }))
      const swap = await box(page.getByRole('button', { name: 'Byt alle' }))
      expect(Math.abs(right(gem) - edge), 'Gem on the right edge').toBeLessThanOrEqual(PX)
      expect(swap.x, 'Byt alle inside the column').toBeGreaterThanOrEqual(left)
      for (const b of [gem, swap]) expect(b.width).toBeLessThanOrEqual(220)
      expect(Math.abs(gem.width - swap.width), 'Byt alle and Gem equal width').toBeLessThanOrEqual(PX)
      await expect(page.locator('main .btn.primary >> visible=true')).toHaveCount(1)
      await expect(page.locator('main .btn.primary')).toHaveAccessibleName('Gem madplanen')

      const fab = page.locator('.sous-fab')
      if (await fab.isVisible()) expect(right(await box(fab)) <= gem.x || (await box(fab)).y + (await box(fab)).height <= band.y, 'Sous clear of the footer').toBe(true)

      if (label === 'two days') await shot(page, info, `draft-two-days-${width}`)
      else await shot(page, info, `draft-${width}`)

      await toEnd(page)
      const discard = await box(page.getByRole('button', { name: 'Kassér forslaget' }))
      expect(discard.y + discard.height, 'last content clears the footer').toBeLessThanOrEqual((await box(strip)).y)
      if (label === 'four days') await shot(page, info, `draft-end-${width}`)
      expect(errors).toEqual([])
    })
  }

  test(`${width} px: a back link sits above the title on Lister too`, async ({ page }, info) => {
    test.skip(info.project.use.hasTouch === true, 'wide screens only')
    await page.setViewportSize({ width, height: 900 })
    await boot(page, { hash: '#lister/l-indkob' }, true)
    const head = await box(page.locator('.page-head'))
    const back = await box(page.locator('.page-back'))
    const row = await box(page.locator('.page-head-row'))
    expect(Math.abs(row.x - head.x)).toBeLessThanOrEqual(PX)
    expect(back.y + back.height).toBeLessThanOrEqual(row.y + PX)
  })
}

test('phone: the draft footer stays fixed above the tab bar, with Kassér centred', async ({ page }, info) => {
  test.skip(info.project.use.hasTouch !== true, 'phone only')
  await page.setViewportSize({ width: 412, height: 915 })
  await boot(page, { hash: '#madplan/p-uge51' }, false)
  const band = await box(page.locator('.draft-actions'))
  expect(band.x).toBe(0)
  expect(band.width).toBe(412)
  const tabs = await box(page.locator('nav.tabs'))
  expect(band.y + band.height).toBeLessThanOrEqual(tabs.y)
  const title = await box(page.locator('.page-title'))
  const back = await box(page.locator('.page-back'))
  expect(Math.abs((back.y + back.height / 2) - (title.y + title.height / 2)), 'back beside the title').toBeLessThanOrEqual(8)
  await shot(page, info, 'draft-412')
  await toEnd(page)
  const discard = await box(page.getByRole('button', { name: 'Kassér forslaget' }))
  expect(Math.abs(discard.x + discard.width / 2 - 206)).toBeLessThanOrEqual(2)
  expect(discard.y + discard.height).toBeLessThanOrEqual((await box(page.locator('.draft-actions'))).y)
})
