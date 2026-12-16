import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.LANDING_SHOTS

const WIDE = [1280, 1560, 1920]
const PHONE = 412
const HEIGHT = 900

const wideOf = (info: TestInfo) => !info.project.use.hasTouch

async function shot(page: Page, info: TestInfo, width: number) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const theme = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${width}-${theme}.png`), animations: 'disabled', caret: 'hide' })
}

for (const width of [...WIDE, PHONE]) {
  test(`the landing band runs edge to edge at ${width} px`, async ({ page }, info) => {
    test.skip(wideOf(info) !== (width !== PHONE), 'desktop widths on desktop projects, the phone width on phone projects')
    await page.setViewportSize({ width, height: HEIGHT })
    await boot(page, { world: 'signedOut', hash: '' }, wideOf(info))
    const band = page.locator('.login-band')
    await expect(band).toBeVisible()
    await shot(page, info, width)

    const { left, right, viewport } = await band.evaluate((e) => {
      const r = e.getBoundingClientRect()
      return { left: r.left, right: r.right, viewport: document.documentElement.clientWidth }
    })
    expect(left).toBe(0)
    expect(right).toBe(viewport)
    await expect(page.locator('html')).not.toHaveCSS('overflow-x', 'scroll')
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    const days = await page.locator('.login-days').boundingBox()
    const go = await page.getByRole('button', { name: 'Fortsæt med Google' }).boundingBox()
    expect(days!.x + days!.width / 2).toBeCloseTo(viewport / 2, 0)
    expect(go!.x + go!.width / 2).toBeCloseTo(viewport / 2, 0)
    expect(go!.x).toBeGreaterThanOrEqual(20)
  })
}
