import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, STAPLES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SNACK_SHOTS

const sticks = (id: string, ingredient: string, note: string, sort: number, alternatives: string[]): Row => ({
  id, name: id, kind: 'grønt', starch_kind: null, ingredient, per_person: 80, unit: 'g', note, sort, alternatives, is_vegetarian: true, is_vegan: true, allowed: true,
})
const STICKS: Row[] = [
  sticks('gulerodsstave', 'gulerod', 'Skræl og skær i stave.', 30, ['agurkestave', 'peberfrugtstave']),
  sticks('agurkestave', 'agurk', 'Skær i stave.', 31, ['peberfrugtstave', 'gulerodsstave']),
  sticks('peberfrugtstave', 'rød peberfrugt', 'Skær i strimler.', 32, ['gulerodsstave', 'agurkestave']),
]

const PASTA: Row = {
  id: 'citronpasta-laks', name: 'Citronpasta med laks, broccoli og basilikum', source_url: 'https://spisbedre.dk/opskrifter/citronpasta-med-laks',
  active_minutes: 20, passive_minutes: 10, tags: [], dish_type: [], needs_side: true, is_vegetarian: false, is_vegan: false, is_pescetarian: true,
  main_protein: 'fish', proteins: ['laks'], heroes: ['laks', 'broccoli'], season_hits: [], rating: null, meal_type: 'main', pre_prep_minutes: null,
  hidden: false, hidden_reason: null, off_season: null, image_url: null,
  pairing: {
    role: 'main', role_confidence: 'sure', stivelse: 'full', groent: 'some', protein: 'full', friskhed: 'some', tyngde: 'heavy', cuisine: 'middelhav',
    needs_condiment: false, starch_kind: 'pasta', soup: false, served_with: [], included_sides: [],
  },
}

function withSticks(w: World) {
  if (!RECIPES.some((x) => x.id === PASTA.id)) RECIPES.push(PASTA)
  w.tables.recipes.push(PASTA)
  for (const s of STICKS) if (!STAPLES.some((x) => x.id === s.id)) STAPLES.push({ ...s, category: 'vegetable' })
  w.rpc.household_staples = STAPLES.map(({ category: _, ...s }) => s)
  const keep = w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51')
  w.tables.plan_slots = [...keep, { plan_id: 'p-uge51', date: '2026-12-14', main_id: PASTA.id, side_id: null, staple_id: 'gulerodsstave', locked: false }]
  w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
    const id = args.p_plan as string
    tables.plan_slots = [...tables.plan_slots.filter((s) => s.plan_id !== id), ...(args.p_slots as Row[]).map((s) => ({ plan_id: id, ...s }))]
    return id
  }
}

const card = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`)

async function shot(page: Page, name: string, dark: boolean, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

test('a whole meal carries vegetable sticks, and Byt turns them to the next sticks', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withSticks, hash: '#madplan/p-uge51' }, false)
  const evening = card(page, '2026-12-14')
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørGulerodsstave')
  await shot(page, 'plan', dark)
  await shot(page, 'card', dark, evening)

  await evening.locator('.staple-line').click()
  const sheet = dialog(page)
  await expect(sheet.locator('.staple-head')).toContainText('Gulerodsstave')
  await expect(sheet.locator('.staple-amount')).toHaveText('350 g')
  await expect(sheet.getByText('Skræl og skær i stave.')).toBeVisible()
  await shot(page, 'sheet', dark)
  await sheet.getByRole('button', { name: 'Byt tilbehør' }).click()
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørAgurkestave')
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
