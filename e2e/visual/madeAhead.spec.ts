import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.MADE_SHOTS

const ID = 'linsedal'
const NAME = 'Vitello tonnato med kapers, stegt persille og syltede citronskaller'
const NOTE = 'Steg kødet, og stil det tildækket på køl.'
const MADE = { name: NAME, meal_type: 'main', active_minutes: 55, passive_minutes: 20, pre_prep_minutes: null, post_prep_minutes: 180 }

function vitello(w: World) {
  const row = w.tables.recipes.find((r) => r.id === ID)!
  Object.assign(row, MADE, { prep_minutes: 55, cook_minutes: null, pre_prep_note: null, post_prep_note: NOTE })
  for (const fn of ['recipe_cards', 'browse_recipes'] as const) {
    const rows = w.rpc[fn] as (args: Record<string, unknown>) => Record<string, unknown>[]
    w.rpc[fn] = (args) => rows(args).map((r) => (r.id === ID ? { ...r, ...MADE } : r))
  }
}

async function shot(page: Page, info: TestInfo, name: string, part?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? '412' : '1280'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const path = join(SHOTS, `${name}-${size}-${dark}.png`)
  if (part) await part.screenshot({ path, animations: 'disabled', caret: 'hide' })
  else await page.screenshot({ path, animations: 'disabled', caret: 'hide' })
}

test('a dish made ahead: the card counts its cooking into the lead, the recipe says to make it ahead', async ({ page }, info) => {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
  const { unknown, errors, settled } = await boot(page, { tweak: vitello, hash: '#opskrifter' }, false)
  const card = page.locator('.recipe-card', { hasText: NAME }).first()
  await expect(card.locator('.prep-chip')).toHaveText('4,5 timer før')
  await expect(card.locator('.prep-chip')).toHaveAttribute('aria-label', 'Start 4,5 timer før')
  await settled()
  await card.scrollIntoViewIfNeeded()
  await shot(page, info, 'made-ahead-card', card)

  await card.click()
  const banner = dialog(page).locator('.pre-prep')
  await expect(banner.locator('.pre-prep-row.made')).toContainText('4,5 timer før')
  await expect(banner.locator('.pre-prep-row.made')).toContainText(NOTE)
  await settled()
  await shot(page, info, 'made-ahead-recipe')

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a dish made ahead in the plan: the chip says when to make it, counted back from 17.30 by the wait and its cooking', async ({ page }, info) => {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
  const { unknown, errors, settled } = await boot(page, { tweak: vitello, hash: '#madplan/p-uge50' }, false)
  const day = page.locator('[data-day]', { hasText: NAME }).first()
  await expect(day.locator('.prep-chip.made')).toHaveText('Lav kl. 13')
  await settled()
  await day.scrollIntoViewIfNeeded()
  await shot(page, info, 'made-ahead-plan', day)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
