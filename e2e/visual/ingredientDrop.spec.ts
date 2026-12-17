import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.DROP_SHOTS

const NAMES = ['porre', 'pastinak', 'pommes frites', 'peberfrugt', 'persille', 'pære', 'purløg', 'peberrod']
const withNames = (w: World) => {
  w.rpc.ingredient_search = NAMES.map((name) => ({ name }))
}

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

/** Scrolls the field's scroll area so the field sits just above whatever covers the bottom of it, as when someone scrolls down to it. */
async function fieldNearBottom(input: Locator) {
  await input.evaluate((el) => {
    let box: HTMLElement | null = null
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const { overflowY } = getComputedStyle(p)
      if (overflowY === 'auto' || overflowY === 'scroll') {
        box = p
        break
      }
    }
    const foot = box?.lastElementChild instanceof HTMLElement && getComputedStyle(box.lastElementChild).position === 'sticky' ? box.lastElementChild : null
    const floor = foot ? foot.getBoundingClientRect().top : box ? box.getBoundingClientRect().bottom : window.innerHeight
    const by = el.getBoundingClientRect().bottom - (floor - 12)
    if (box) box.scrollBy({ top: by, behavior: 'instant' })
    else window.scrollBy({ top: by, behavior: 'instant' })
  })
}

/** Suggestion rows a pointer can reach: inside the viewport and not covered by a footer, a bar or the list's own clipping. */
async function reachableRows(page: Page): Promise<number> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  return page.locator('.add-drop .add-row').evaluateAll((rows) => rows.filter((row) => {
    const b = row.getBoundingClientRect()
    if (b.top < 0 || b.bottom > window.innerHeight) return false
    return [b.top + 2, b.top + b.height / 2, b.bottom - 2].every((y) => row.contains(document.elementFromPoint(b.left + b.width / 2, y)))
  }).length)
}

const SIZES = { phone: { width: 412, height: 915 }, desktop: { width: 1280, height: 720 } }

for (const [kind, size] of Object.entries(SIZES)) {
  test.describe(`at ${size.width}`, () => {
    test.use({ viewport: size })
    test.beforeEach(({}, info) => test.skip(!info.project.name.startsWith(kind), `${kind} size only`))

    test('Skal med i ugen near the bottom of Konfigurér madplan shows its suggestions above the footer', async ({ page }, info) => {
      const dark = info.project.use.colorScheme === 'dark'
      const { unknown, errors } = await boot(page, { hash: '#madplan/planer', tweak: withNames }, kind === 'desktop')
      await page.getByRole('button', { name: /Ny madplan/ }).click()
      await page.getByRole('button', { name: /^Konfigurér madplan/ }).first().click()
      const input = dialog(page).getByRole('combobox', { name: 'Søg ingrediens, der skal med i ugen' })
      await fieldNearBottom(input)
      await input.click()
      await input.pressSequentially('p')
      await expect(page.locator('.add-drop .add-row').nth(3)).toBeAttached()
      await page.waitForTimeout(600)
      await shot(page, `include-${size.width}`, dark)
      await expect.poll(() => reachableRows(page), { message: 'suggestion rows a pointer can reach' }).toBeGreaterThanOrEqual(4)

      expect([...unknown], 'calls the mock does not answer').toEqual([])
      expect(errors, 'page errors').toEqual([])
    })

    test('Spiser ikke + Ingrediens in settings shows its suggestions on screen', async ({ page }, info) => {
      const dark = info.project.use.colorScheme === 'dark'
      const { unknown, errors } = await boot(page, { hash: '#indstillinger/madplan', tweak: withNames }, kind === 'desktop')
      await page.getByRole('button', { name: /^Spiser ikke/ }).click()
      await page.getByRole('group', { name: 'Spiser ikke' }).getByRole('button', { name: 'Ingrediens', exact: true }).click()
      const input = page.getByRole('combobox', { name: 'Søg ingrediens, I ikke spiser' })
      await fieldNearBottom(input)
      await input.pressSequentially('p')
      await expect(page.locator('.add-drop .add-row').nth(3)).toBeAttached()
      await page.waitForTimeout(600)
      await shot(page, `avoid-${size.width}`, dark)
      await expect.poll(() => reachableRows(page), { message: 'suggestion rows a pointer can reach' }).toBeGreaterThanOrEqual(4)

      expect([...unknown], 'calls the mock does not answer').toEqual([])
      expect(errors, 'page errors').toEqual([])
    })
  })
}
