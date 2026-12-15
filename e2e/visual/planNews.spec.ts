import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PLAN_NEWS_SHOTS

const WIDTHS = [360, 412]
/** Android's font size setting scales rem; the owner's phone reads large. */
const FONT_SCALES = [1, 1.15, 1.3]

function writable(w: World) {
  w.defaults = { list_items: { cleared_at: null, checked_at: null, checked_by: null, note: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, position: 500 } }
}

type Box = { x: number; y: number; width: number; height: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

async function layout(notice: Locator) {
  return notice.evaluate((el) => {
    const text = el.querySelector('.plan-news-text strong')!
    const button = el.querySelector('button')!
    const range = document.createRange()
    range.selectNodeContents(text)
    const box = (r: DOMRect) => ({ x: r.x, y: r.y, width: r.width, height: r.height })
    return {
      lines: [...range.getClientRects()].map(box),
      text: box(text.getBoundingClientRect()),
      button: box(button.getBoundingClientRect()),
      notice: box(el.getBoundingClientRect()),
      clipped: text.scrollWidth > text.clientWidth || button.scrollWidth > button.clientWidth || el.scrollWidth > el.clientWidth,
    }
  })
}

async function shot(page: Page, name: string, dark: boolean, element: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await element.screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

for (const width of WIDTHS) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } })

    for (const [where, hash] of [['Lister', '#lister/alle'], ['Indkøb', '#lister/l-indkob']] as const) {
      test(`the Madplan notice on ${where} keeps its text clear of Tjek hvad I har`, async ({ page }, info) => {
        test.skip(info.project.name.startsWith('desktop'), 'phone widths only')
        const dark = info.project.use.colorScheme === 'dark'
        await boot(page, { tweak: writable, hash }, false)
        const notice = page.getByRole('status').filter({ hasText: /fra madplanen/ })
        await expect(notice).toBeVisible({ timeout: 15_000 })
        if (where === 'Lister') await expect(page.locator('.list-card', { hasText: 'Indkøb' })).not.toContainText('fra madplanen')
        for (const scale of FONT_SCALES) {
          await page.evaluate((s) => { document.documentElement.style.fontSize = `${s * 100}%` }, scale)
          const box = await layout(notice)
          const label = `${width} px at ${scale}x`
          expect(box.clipped, `${label}: text or button clipped`).toBe(false)
          for (const line of box.lines) expect(overlaps(line, box.button), `${label}: text under the button`).toBe(false)
          expect(box.button.x + box.button.width, `${label}: button outside the notice`).toBeLessThanOrEqual(box.notice.x + box.notice.width + 0.5)
          if (where === 'Lister') await shot(page, `${width}-${String(scale).replace('.', '_')}`, dark, page.locator('main'))
        }
      })
    }
  })
}
