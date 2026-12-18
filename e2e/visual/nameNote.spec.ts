import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.NAME_NOTE_SHOTS

function withCourgette(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  laks.ingredients = [
    ...(laks.ingredients as object[]),
    { item: 'Courgetter i tynde skiver', group: 'Dressing', name_note: { at: 0, len: 10, shown: 'squash', mode: 'brackets' } },
    { item: '2 dåser bønner evt. smørbønner', group: 'Dressing', name_note: { at: 20, len: 10, shown: 'Butterbeans', mode: 'replace' } },
  ]
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await dialog(page).locator('section.ing').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(SHOTS, `${name}-412-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('a line naming a product by a less-known word shows the known name, first or in its place', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('phone'), 'phone layout only')
  await page.setViewportSize({ width: 412, height: 915 })
  const { unknown, errors, settled } = await boot(page, { tweak: withCourgette, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const lines = dialog(page).locator('section.ing td.item')
  await expect(lines.filter({ hasText: 'worcestershiresauce (engelsk sauce), gerne Lea & Perrins' })).toHaveCount(1)
  await expect(lines.filter({ hasText: 'Squash (courgetter) i tynde skiver' })).toHaveCount(1)
  await expect(lines.filter({ hasText: 'evt. butterbeans' })).toHaveCount(1)
  await settled()
  await shot(page, info, 'recipe-sheet')
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
