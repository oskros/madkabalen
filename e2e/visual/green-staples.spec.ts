import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { houseRecipe, RECIPES, STAPLE_RECIPES, STAPLES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.GREEN_SHOTS

const green = (id: string, name: string, ingredient: string, per_person: number, note: string, sort: number): Row => ({
  id, name, kind: 'grønt', starch_kind: null, ingredient, per_person, unit: 'g', note, sort, alternatives: [], is_vegetarian: true, is_vegan: true, allowed: true,
  recipe_id: `madkabalen-${id}`,
})
const GREENS: Row[] = [
  green('groentsagsstave', 'grøntsagsstave', 'gulerod', 80, 'Gulerod, agurk og peberfrugt skåret i stave.', 30),
  green('simpel-salat', 'simpel salat', 'hjertesalat', 145, 'Hjertesalat og cherrytomater med olie og eddike.', 31),
]
const GREEN_RECIPES: Row[] = [
  houseRecipe('groentsagsstave', 'Grøntsagsstave', 10, null, ['30 g gulerod', '30 g agurk', '20 g rød peberfrugt'], ['Skræl guleroden.', 'Skær grøntsagerne i stave.', 'Server dem til maden.']),
  houseRecipe('simpel-salat', 'Simpel salat', 10, null, ['85 g hjertesalat', '50 g cherrytomater', '½ spsk olivenolie', '½ tsk hvidvinseddike', 'salt', 'peber'],
    ['Skyl salaten, og riv den i stykker.', 'Halvér tomaterne.', 'Pisk olie, eddike, salt og peber sammen, og vend salat og tomater i.']),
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

function withGreens(w: World) {
  if (!RECIPES.some((x) => x.id === PASTA.id)) RECIPES.push(PASTA)
  w.tables.recipes.push(PASTA)
  for (const s of GREENS) if (!STAPLES.some((x) => x.id === s.id)) STAPLES.push({ ...s, category: 'vegetable' })
  w.rpc.household_staples = STAPLES.map(({ category: _, ...s }) => s)
  for (const r of GREEN_RECIPES) if (!STAPLE_RECIPES.some((x) => x.id === r.id)) STAPLE_RECIPES.push(r)
  w.tables.recipes.push(...structuredClone(GREEN_RECIPES))
  const keep = w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51')
  w.tables.plan_slots = [
    ...keep,
    { plan_id: 'p-uge51', date: '2026-12-14', main_id: PASTA.id, side_id: null, staple_id: null, topping_id: 'groentsagsstave', locked: false },
    { plan_id: 'p-uge51', date: '2026-12-15', main_id: 'frikadeller', side_id: null, staple_id: 'kartofler', topping_id: 'simpel-salat', locked: false },
  ]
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

test('a whole meal carries vegetable sticks and a stew a plain salad next to its potatoes; Byt turns one into the other', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withGreens, hash: '#madplan/p-uge51' }, false)
  const pasta = card(page, '2026-12-14')
  const stew = card(page, '2026-12-15')
  await expect(pasta.locator('.staple-line')).toHaveText(['TilbehørGrøntsagsstave'])
  await expect(stew.locator('.staple-line')).toHaveText(['TilbehørKartofler', 'Simpel salat'])
  await shot(page, 'plan', dark)
  await shot(page, 'card-sticks', dark, pasta)
  await shot(page, 'card-salad', dark, stew)

  await stew.locator('.staple-line', { hasText: 'Simpel salat' }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Simpel salat' })).toBeVisible()
  await expect(sheet.locator('.ing')).toContainText('hjertesalat')
  await expect(sheet.getByRole('tab', { selected: true })).toHaveText('Simpel salat')
  await shot(page, 'sheet-salad', dark)
  await sheet.getByRole('button', { name: 'Byt tilbehør' }).click()
  await expect(stew.locator('.staple-line')).toHaveText(['TilbehørKartofler', 'Grøntsagsstave'])
  await expect(sheet.getByRole('heading', { level: 2, name: 'Grøntsagsstave' })).toBeVisible()
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
