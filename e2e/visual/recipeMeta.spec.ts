import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.META_SHOTS

const FISH = 'Ovnbagt torsk med smørdampede rodfrugter, pastinakpuré, sprød persillerod og brunet smør med kapers'
const BAKING = 'Kanelsnegle med vaniljecreme'
const VEG = 'Rødbedetærte med gedeost og timian'

const extra = (id: string, name: string, over: Row): Row => ({
  ...RECIPES[0], id, name, rating: null, tags: [], dish_type: [], proteins: [], heroes: [], pairing: null, ...over,
})

const MORE: Row[] = [
  extra('skagen-torsk', FISH, {
    source_url: 'https://skagenfood.dk/opskrifter/ovnbagt-torsk/', active_minutes: 40, passive_minutes: 10, main_protein: 'fish',
    proteins: ['torsk'], heroes: ['torsk', 'pastinak'], is_pescetarian: true, needs_side: true, season_hits: ['pastinak', 'persillerod'],
  }),
  extra('kanelsnegle', BAKING, {
    source_url: 'https://www.valdemarsro.dk/kanelsnegle/', active_minutes: 45, passive_minutes: 75, meal_type: 'baking', main_protein: null,
    is_vegetarian: true, is_pescetarian: false, needs_side: false,
  }),
  extra('roedbedetaerte', VEG, {
    source_url: 'https://www.valdemarsro.dk/roedbedetaerte/', active_minutes: 30, passive_minutes: 40, main_protein: 'plant',
    is_vegetarian: true, is_pescetarian: false, needs_side: true, heroes: ['rødbede'], season_hits: ['rødbede', 'grønkål'],
  }),
]

function withMeta(w: World) {
  w.tables.person_prefs = w.tables.person_prefs.map((p) => ({ ...p, show_kcal: true }))
  const detail = w.tables.recipes[0]
  w.tables.recipes.push(...MORE.map((r) => ({ ...detail, ...r, servings: r.meal_type === 'baking' ? '12' : '4' })))
  const all = [...RECIPES, ...MORE]
  w.rpc.recipe_cards = (args: Row) => all.filter((r) => (args.p_ids as string[]).includes(r.id as string))
  const browse = w.rpc.browse_recipes as (args: Row, tables: Record<string, Row[]>) => Row[]
  w.rpc.browse_recipes = (args: Row, tables: Record<string, Row[]>) => {
    const rows = [...MORE.filter((r) => !args.p_meal_type || r.meal_type === args.p_meal_type), ...browse(args, tables)]
    return rows.map((r) => ({ ...r, total: rows.length }))
  }
  w.tables.plan_slots = [
    ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
    { plan_id: 'p-uge51', date: '2026-12-14', main_id: 'skagen-torsk', side_id: null, staple_id: null, locked: false },
    { plan_id: 'p-uge51', date: '2026-12-15', main_id: 'kanelsnegle', side_id: null, staple_id: null, locked: false },
    { plan_id: 'p-uge51', date: '2026-12-16', main_id: 'roedbedetaerte', side_id: 'groen-salat', staple_id: null, locked: false },
  ]
  w.tables.recipe_kcal = [
    { recipe_id: 'skagen-torsk', kcal: 690 }, { recipe_id: 'kanelsnegle', kcal: 240, kcal_100g: 330, yield_unit: 'stk', servings_real: true }, { recipe_id: 'roedbedetaerte', kcal: 520 }, { recipe_id: 'groen-salat', kcal: 120 },
  ]
  w.tables.staple_kcal = []
}

const card = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`)
const quietWidth = async (page: Page) => (await dialog(page).locator('.kcal-note-quiet').boundingBox())?.width

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled', caret: 'hide' })
}

async function opened(page: Page, name: string) {
  await expect(dialog(page).getByRole('heading', { name })).toBeVisible()
  await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
}

async function open(page: Page, date: string, name: string) {
  await card(page, date).locator('.dish').click()
  await opened(page, name)
}

async function close(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('on a plan dinner the sheet head says uden tilbehør when the side is missing, baking counted in pieces shows per piece, and season has its own icon', async ({ page, isMobile }, info) => {
  const tag = `${isMobile ? '412' : '1280'}-${info.project.use.colorScheme}`
  await page.setViewportSize(isMobile ? { width: 412, height: 915 } : { width: 1280, height: 800 })
  const { unknown, errors, settled } = await boot(page, { tweak: withMeta, hash: '#madplan/p-uge51' }, !isMobile)

  await expect(card(page, '2026-12-14').locator('.kcal-note')).toHaveText('ca. 700 kcal pr. person, uden tilbehør')
  await expect(card(page, '2026-12-15').locator('.kcal-note')).toHaveText('ca. 250 kcal pr. person')
  await settled()
  await shot(page, `plan-${tag}`)

  await open(page, '2026-12-14', FISH)
  const head = dialog(page).locator('.sheet-head')
  await expect(head.locator('.sheet-badges')).toContainText('I sæson: pastinak, persillerod')
  await expect(head.locator('.recipe-meta')).toContainText('skagenfood.dk')
  await expect(head.locator('.kcal-note')).toHaveText('ca. 700 kcal pr. person, uden tilbehør')
  expect(await quietWidth(page), 'pr. person is for screen readers only').toBeLessThanOrEqual(1)
  await settled()
  await shot(page, `fish-plan-${tag}`)
  await close(page)

  await open(page, '2026-12-15', BAKING)
  await expect(dialog(page).locator('.kcal-note')).toHaveText('ca. 240 kcal pr. stk.')
  await settled()
  await shot(page, `baking-${tag}`)
  await close(page)

  await open(page, '2026-12-16', VEG)
  const badges = dialog(page).locator('.sheet-badges')
  await expect(badges).toContainText('Vegetar')
  await expect(badges.locator('.season-badge')).toHaveText('I sæson: rødbede, grønkål')
  expect(await badges.locator('.season-badge svg').innerHTML()).not.toBe(await badges.locator('.cat-badge svg').innerHTML())
  await expect(dialog(page).locator('.kcal-note')).toHaveText('ca. 500 kcal pr. person')
  await settled()
  await shot(page, `veg-plan-${tag}`)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('opened from Opskrifter the sheet head never says uden tilbehør', async ({ page, isMobile }, info) => {
  const tag = `${isMobile ? '412' : '1280'}-${info.project.use.colorScheme}`
  await page.setViewportSize(isMobile ? { width: 412, height: 915 } : { width: 1280, height: 800 })
  const { unknown, errors, settled } = await boot(page, { tweak: withMeta, hash: '#opskrifter' }, !isMobile)

  await page.locator('.recipe-card', { hasText: FISH }).first().click()
  await opened(page, FISH)
  await expect(dialog(page).locator('.kcal-note')).toHaveText('ca. 700 kcal pr. person')
  await settled()
  await shot(page, `fish-opskrifter-${tag}`)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
