import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SCALE_SHOTS

const DINNER = 'Kyllingegryde med kikærter'
const BAKING = 'Kanelsnegle med vaniljecreme'
const VARIANT = 'Pandekager efter antal'

const INGREDIENTS = [
  '500 g kyllingeoverlår', '1 dåse kikærter', '2 dåser hakkede tomater', '½ citron', '2-3 gulerødder', '3 fed hvidløg',
  '1 spsk olivenolie', '2 tsk spidskommen', '1 knivspids kanel', 'Salt og peber', '4 stk. pitabrød',
].map((item) => ({ item }))

const BREAD = { per_person: true, whole_joint: false }

const VARIANT_INGREDIENTS = ['1 æg', '2 æg', '3 æg', '4 æg', '1 dl mælk', '1 spsk sukker'].map((item) => ({ item }))

const BAKING_INGREDIENTS = ['500 g hvedemel', '50 g gær', '5 dl mælk', '2 æg', '150 g smør', '1 tsk kardemomme'].map((item) => ({ item }))

const extra = (id: string, name: string, over: Row): Row => ({
  ...RECIPES[0], id, name, rating: null, tags: [], dish_type: [], proteins: [], heroes: [], pairing: null, image_url: null, ...over,
})

const MORE: Row[] = [
  extra('kyllingegryde', DINNER, { source_url: 'https://www.valdemarsro.dk/kyllingegryde/', main_protein: 'chicken', needs_side: false }),
  extra('kanelsnegle', BAKING, {
    source_url: 'https://www.valdemarsro.dk/kanelsnegle/', meal_type: 'baking', main_protein: null, is_vegetarian: true, needs_side: false,
  }),
  extra('pandekager', VARIANT, { source_url: 'https://www.valdemarsro.dk/pandekager/', main_protein: null, is_vegetarian: true, needs_side: false }),
]

function withScaling(w: World) {
  w.tables.households[0].servings = 3
  const detail = w.tables.recipes[0]
  w.tables.recipes.push(
    { ...detail, ...MORE[0], servings: '4', ingredients: INGREDIENTS, instructions: ['Brun kyllingen i olien.', 'Tilsæt resten og lad det simre i 30 minutter.'], step_groups: null },
    { ...detail, ...MORE[1], servings: '12', ingredients: BAKING_INGREDIENTS, instructions: ['Ælt dejen og lad den hæve.', 'Bag sneglene i 12 minutter.'], step_groups: null },
    { ...detail, ...MORE[2], servings: '2', ingredients: VARIANT_INGREDIENTS, instructions: ['Pisk dejen sammen.', 'Bag pandekagerne.'], step_groups: null },
  )
  w.rpc.recipe_shop_lines = (args: Row) => args.p_id === 'kyllingegryde'
    ? [{ recipe_id: 'kyllingegryde', ingredient_index: 10, raw: '4 stk. pitabrød', name: 'pitabrød', category: 'grain', parsed_item: null, parsed_quantity: null, parsed_unit: null, quantity_basis: null, recipe_servings: '4', list_name: 'pitabrød', extra: false, shop: BREAD, buy: null, staple: false }]
    : []
  const all = [...RECIPES, ...MORE]
  w.rpc.recipe_cards = (args: Row) => all.filter((r) => (args.p_ids as string[]).includes(r.id as string))
  const browse = w.rpc.browse_recipes as (args: Row, tables: Record<string, Row[]>) => Row[]
  w.rpc.browse_recipes = (args: Row, tables: Record<string, Row[]>) => {
    const rows = [...MORE.filter((r) => !args.p_meal_type || r.meal_type === args.p_meal_type), ...browse(args, tables)]
    return rows.map((r) => ({ ...r, total: rows.length }))
  }
  w.tables.plan_slots = [
    ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
    { plan_id: 'p-uge51', date: '2026-12-14', main_id: 'kyllingegryde', side_id: null, staple_id: null, locked: false },
    { plan_id: 'p-uge51', date: '2026-12-15', main_id: 'kanelsnegle', side_id: null, staple_id: null, locked: false },
  ]
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await dialog(page).locator('.ing').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled', caret: 'hide' })
}

async function open(page: Page, date: string, name: string) {
  await page.locator(`li.day[data-date="${date}"] .dish`).click()
  await expect(dialog(page).getByRole('heading', { name })).toBeVisible()
  await expect(dialog(page).locator('.ing td.amt').first()).toBeVisible()
}

const amounts = (page: Page) => dialog(page).locator('.ing tr:not(.ing-group)')

test('the recipe sheet scales amounts to any count, Vis original shows the source, and baked goods start as the source', async ({ page, isMobile }, info) => {
  const tag = `${isMobile ? 'phone' : 'pc'}-${info.project.use.colorScheme}`
  const { unknown, errors, settled } = await boot(page, { tweak: withScaling, hash: '#madplan/p-uge51' }, !isMobile)

  await open(page, '2026-12-14', DINNER)
  const count = dialog(page).getByRole('textbox', { name: 'Personer' })
  await expect(count).toHaveValue('3')
  await expect(dialog(page).getByRole('button', { name: 'Vis original (4)' })).toBeVisible()
  await expect(dialog(page).locator('.recipe-meta')).not.toContainText('personer')
  await expect(amounts(page)).toHaveText([
    '400 gkyllingeoverlår', '1 dåsekikærter', '2 dåserhakkede tomater', '1citron', '2-3gulerødder', '3 fedhvidløg',
    '1 spskolivenolie', '1½ tskspidskommen', '1 knivspidskanel', 'Salt og peber', '4 stkpitabrød',
  ])
  await settled()
  await shot(page, `scaled-${tag}`)

  await dialog(page).getByRole('button', { name: 'Vis original (4)' }).click()
  await expect(count).toHaveValue('4')
  await expect(amounts(page).first()).toHaveText('500 gkyllingeoverlår')
  await expect(amounts(page).nth(3)).toHaveText('½citron')
  await expect(amounts(page).nth(4)).toHaveText('2-3gulerødder')
  await expect(dialog(page).getByRole('button', { name: 'Til 3 personer' }), 'the way back to the household').toBeVisible()
  await shot(page, `original-${tag}`)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await open(page, '2026-12-14', DINNER)
  await expect(count, 'Original sticks on the device').toHaveValue('4')
  await dialog(page).getByRole('button', { name: 'Flere personer' }).click()
  await expect(count).toHaveValue('5')
  await expect(amounts(page).first()).toHaveText('650 gkyllingeoverlår')
  await dialog(page).getByRole('button', { name: 'Færre personer' }).click()
  await dialog(page).getByRole('button', { name: 'Færre personer' }).click()
  await expect(count).toHaveValue('3')
  await expect(amounts(page).first()).toHaveText('400 gkyllingeoverlår')
  await count.fill('8')
  await expect(amounts(page).first()).toHaveText('1000 gkyllingeoverlår')
  await count.fill('99')
  await count.blur()
  await expect(count, 'typed counts stay within the cap').toHaveValue('12')
  await count.fill('')
  await count.blur()
  await expect(count, 'an empty field keeps the last count').toHaveValue('12')
  await count.fill('3')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await open(page, '2026-12-15', BAKING)
  await expect(count).toHaveValue('12')
  await expect(amounts(page).first()).toHaveText('500 ghvedemel')
  await settled()
  await shot(page, `baked-${tag}`)
  await dialog(page).getByRole('button', { name: 'Til 3 personer' }).click()
  await expect(amounts(page).first()).toHaveText('125 ghvedemel')
  await expect(amounts(page).nth(3)).toHaveText('1æg')

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('opened from Opskrifter the recipe sheet shows the source amounts with no toggle', async ({ page, isMobile }, info) => {
  const tag = `${isMobile ? 'phone' : 'pc'}-${info.project.use.colorScheme}`
  const { unknown, errors, settled } = await boot(page, { tweak: withScaling, hash: '#opskrifter' }, !isMobile)

  await page.locator('.recipe-card', { hasText: DINNER }).first().click()
  await expect(dialog(page).getByRole('heading', { name: DINNER })).toBeVisible()
  await expect(amounts(page).first()).toHaveText('500 gkyllingeoverlår')
  await expect(dialog(page).getByRole('textbox', { name: 'Personer' })).toHaveCount(0)
  await expect(dialog(page).locator('.recipe-meta')).toContainText('Til 4 personer')
  await expect(amounts(page).last()).toHaveText('4 stkpitabrød')
  await settled()
  await shot(page, `library-${tag}`)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.locator('.recipe-card', { hasText: VARIANT }).first().click()
  await expect(dialog(page).getByRole('heading', { name: VARIANT })).toBeVisible()
  await expect(amounts(page).first(), "the recipe's own head count, not the household's").toHaveText('2æg')
  await expect(amounts(page)).toHaveCount(3)
  await expect(dialog(page).locator('.recipe-meta')).toContainText('Til 2 personer')
  await expect(dialog(page).getByRole('textbox', { name: 'Personer' })).toHaveCount(0)
  await settled()
  await shot(page, `library-variant-${tag}`)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
