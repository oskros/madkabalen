import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { GROCERY, RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.ADDON_SHOTS

const pairing = (over: Row): Row => ({
  role: 'main', role_confidence: 'sure', stivelse: 'full', groent: 'some', protein: 'some', friskhed: 'some', tyngde: 'light', cuisine: 'nordisk',
  needs_condiment: false, starch_kind: 'none', soup: false, served_with: [], included_sides: [], ...over,
})
const recipe = (id: string, name: string, over: Row): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [], needs_side: false,
  is_vegetarian: true, is_vegan: false, is_pescetarian: false, main_protein: 'plant', proteins: [], heroes: [id], season_hits: [], rating: null,
  meal_type: 'main', pre_prep_minutes: null, hidden: false, hidden_reason: null, off_season: null, image_url: null, ...over,
})
const detail = (lines: string[], steps: string[]) => ({ servings: '4', ingredients: lines.map((item) => ({ item })), instructions: steps, step_groups: null, step_kinds: null })

const EXTRA: Row[] = [
  recipe('panang-rejer', 'Panang med rejer og nudler', {
    is_vegetarian: false, is_pescetarian: true, main_protein: 'fish', proteins: ['rejer'], dish_type: ['karry'], pairing: pairing({ cuisine: 'asiatisk' }),
    ...detail(['250 g risnudler', '300 g rejer', '1 dåse kokosmælk', '2 spsk panang karrypasta'], ['Kog nudlerne.', 'Steg karrypastaen, tilsæt kokosmælk og rejer.']),
  }),
  recipe('pesto-salvie', 'Pasta pesto med salvie', {
    dish_type: ['pasta'], pairing: pairing({ cuisine: 'middelhav' }),
    ...detail(['400 g pasta', '1 bundt salvie', '50 g parmesan', '1 dl olivenolie'], ['Kog pastaen.', 'Blend salvie, parmesan og olie.', 'Vend pastaen i pestoen.']),
  }),
  recipe('kartoffel-porre-suppe', 'Nem kartoffel-porre-suppe', {
    dish_type: ['suppe'], pairing: pairing({ cuisine: 'nordisk', soup: true }),
    ...detail(['1 kg kartofler', '3 porrer', '1,5 l grøntsagsbouillon', '1 dl madlavningsfløde'], ['Skær kartofler og porrer i stykker.', 'Kog dem møre i bouillonen, og blend suppen med fløden.']),
  }),
  recipe('shakshuka', 'Shakshuka med brød', {
    dish_type: ['gryderet'], pairing: pairing({ cuisine: 'mellemoestlig' }),
    ...detail(['2 dåser hakkede tomater', '1 rød peberfrugt', '6 æg', '1 tsk spidskommen'], ['Simr tomater og peberfrugt.', 'Slå æggene ud i saucen og lad dem stivne.']),
  }),
]

const addon = (id: string, ingredient: string, name: string, kind: string, per_person: number, unit: string, protein: number, over: Row = {}): Row => ({
  id, ingredient, name, kind, per_person, unit, protein, is_vegetarian: true, is_vegan: false, allowed: true, kcal: null, ...over,
})

const KIT = {
  addons: [
    addon('aeg_spejl', 'æg', 'spejlæg', 'egg', 1, 'stk', 6.6),
    addon('pancetta', 'pancetta', 'sprød pancetta', 'pork', 50, 'g', 7.5, { is_vegetarian: false, kcal: 190 }),
    addon('parmesan', 'parmesan', 'parmesan', 'cheese', 20, 'g', 6.7),
    addon('feta', 'feta', 'feta', 'cheese', 40, 'g', 7.1),
    addon('hvide_boenner', 'hvide bønner', 'hvide bønner', 'legume', 80, 'g', 8.3, { is_vegan: true }),
    addon('peanuts', 'peanuts', 'peanuts', 'nut', 25, 'g', 6.1, { is_vegan: true }),
    addon('bacon_tern', 'bacon', 'bacon', 'pork', 37.5, 'g', 8.1, { is_vegetarian: false, kcal: 160 }),
  ],
  staples: {},
}

const facts = (recipe_id: string, protein: number, picks: [string, string][], over: Row = {}): Row => ({
  recipe_id, protein, egg_g: 0, cheese_g: 0, plant_g: 0, pork_g: 0, fish_g: 0, has_addons: [], picks: picks.map(([addon_id, tip]) => ({ addon_id, tip })), ...over,
})

const FACTS: Row[] = [
  facts('panang-rejer', 14.1, [['peanuts', 'ristede jordnødder over']], { fish_g: 0 }),
  facts('pesto-salvie', 15.5, [['hvide_boenner', 'hvide bønner i pastaen'], ['parmesan', 'revet parmesan over'], ['pancetta', 'sprød pancetta over']], { cheese_g: 12 }),
  facts('kartoffel-porre-suppe', 7.9, [['bacon_tern', 'sprød bacon over']]),
  facts('shakshuka', 16.2, [['feta', 'smuldret feta over']], { egg_g: 81 }),
]

const slot = (plan_id: string, date: string, main_id: string, addon_id: string | null = null, addon_added = false): Row =>
  ({ plan_id, date, main_id, side_id: null, staple_id: null, topping_id: null, addon_id, addon_added, locked: false })

/** The added tip's line on the shopping list, as grocery_items gives it: per person, under the main of its evening. */
function addonLines(slots: Row[]): Row[] {
  return slots.filter((s) => s.main_id && s.addon_added).map((s) => {
    const a = KIT.addons.find((x) => x.id === s.addon_id)!
    return {
      recipe_id: s.main_id, ingredient_index: 1002, raw: `${a.per_person} ${a.unit} ${a.ingredient}`, name: a.ingredient, category: 'dairy', parsed_item: a.ingredient,
      parsed_quantity: a.per_person, parsed_unit: a.unit, quantity_basis: 'per_serving', recipe_servings: '4', list_name: a.ingredient, staple: true, shop: null, buy: null,
    }
  })
}

function withTips(w: World) {
  for (const r of EXTRA) if (!RECIPES.some((x) => x.id === r.id)) RECIPES.push(r)
  GROCERY['shakshuka'] = [['2 dåser hakkede tomater', 'hakkede tomater', 'preserved'], ['6 æg', 'æg', 'egg']]
  w.tables.recipes.push(...EXTRA)
  w.defaults = { list_items: { cleared_at: null, checked_at: null, checked_by: null, note: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, position: 500 } }
  const keep = w.tables.plan_slots.filter((s) => s.plan_id === 'p-uge49' || (s.plan_id === 'p-uge50' && String(s.date) < '2026-12-10'))
  w.tables.plan_slots = [
    ...keep,
    slot('p-uge50', '2026-12-10', 'shakshuka', 'feta', true),
    slot('p-uge51', '2026-12-14', 'panang-rejer'),
    slot('p-uge51', '2026-12-15', 'pesto-salvie'),
    slot('p-uge51', '2026-12-16', 'shakshuka'),
  ]
  w.rpc.addon_kit = KIT
  w.rpc.recipe_addon_facts = (args: Row) => FACTS.filter((f) => (args.p_ids as string[]).includes(f.recipe_id as string))
  const items = w.rpc.grocery_items as (args: Row, tables: Record<string, Row[]>) => Row[]
  w.rpc.grocery_items = (args: Row, tables: Record<string, Row[]>) => [...items(args, tables), ...addonLines(tables.plan_slots.filter((s) => s.plan_id === args.p_plan_id))]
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
test.skip(({ isMobile }) => !isMobile && !process.env.ADDON_DESKTOP, 'phone only')

test('a dinner low on protein offers an add-on; the shuffle rotates it, Tilføj adds it and Fjern takes it back', async ({ page, }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled, tables } = await boot(page, { tweak: withTips, hash: '#madplan/p-uge51' }, false)
  const panang = card(page, '2026-12-14')
  const pesto = card(page, '2026-12-15')
  const tip = (c: Locator) => c.locator('.extras-suggest')
  await expect(tip(panang).locator('.side-label')).toHaveText('Forslag')
  await expect(tip(panang).getByRole('button')).toHaveText(['Peanuts'])
  await expect(panang.locator('.extras-add').getByRole('button', { name: 'Tilbehør' })).toBeVisible()
  await expect(tip(pesto).getByRole('button', { name: 'Tilføj hvide bønner' })).toHaveText('Hvide bønner')
  await expect(tip(card(page, '2026-12-16')).getByRole('button', { name: 'Tilføj feta' })).toBeVisible()
  await expect(tip(panang).getByRole('button', { name: 'Byt tip' })).toHaveCount(0)
  await shot(page, '1-plan', dark)
  await shot(page, '2-card', dark, panang)

  await tip(pesto).getByRole('button', { name: 'Byt tip' }).click()
  await expect(tip(pesto).getByRole('button', { name: 'Tilføj sprød pancetta' })).toBeVisible()
  await shot(page, '3-rotated', dark, pesto)
  await tip(pesto).getByRole('button', { name: 'Byt tip' }).click()
  await expect(tip(pesto).getByRole('button', { name: 'Tilføj hvide bønner' })).toBeVisible()

  await tip(panang).getByRole('button', { name: 'Tilføj peanuts' }).click()
  await expect(panang.locator('.staple-line')).toHaveText(['TilbehørPeanuts'])
  await expect(panang.locator('.side-row .meta')).toHaveCount(0)
  await expect(tip(panang)).toHaveCount(0)
  await shot(page, '4-added', dark, panang)
  await expect.poll(() => tables.plan_slots.find((s) => s.date === '2026-12-14')?.addon_added).toBe(true)

  await panang.locator('.staple-line', { hasText: 'Peanuts' }).click()
  await expect(dialog(page).getByRole('tab', { name: 'Tilføjet: Peanuts' })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText('Peanuts')
  await expect(dialog(page).locator('.ing tr')).toHaveText([/^100 g\s*peanuts$/])
  await shot(page, '5-recipe-sheet', dark)
  await page.keyboard.press('Escape')

  await panang.getByRole('button', { name: 'Fjern peanuts' }).click()
  await expect(tip(panang).getByRole('button', { name: 'Tilføj peanuts' })).toBeVisible()
  await expect(panang.locator('.staple-line')).toHaveCount(0)
  await expect.poll(() => tables.plan_slots.find((s) => s.date === '2026-12-14')?.addon_added).toBe(false)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('an added tip lands on the shopping list under its dinner', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withTips, hash: '#lister/l-indkob' }, false)
  const fed = () => tables.list_items.filter((i) => i.plan_id === 'p-uge50' && i.name === 'feta').map((i) => [i.name, i.qty, i.unit])
  await expect.poll(fed, { timeout: 15_000, message: errors.join('\n') }).toEqual([['feta', 175, 'g']])
  const notice = page.getByRole('status').filter({ hasText: /fra madplanen/ })
  await notice.getByRole('button', { name: 'Tjek hvad I har' }).click()
  while (await page.getByRole('button', { name: /^Næste: / }).count()) await page.getByRole('button', { name: /^Næste: / }).click()
  await page.getByRole('button', { name: /^Tilføj \d+ til listen$/ }).click()
  await page.getByRole('button', { name: 'Færdig' }).click()
  const row = page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: 'feta', exact: true }) })
  await row.scrollIntoViewIfNeeded()
  await expect(row).toContainText('Shakshuka')
  await shot(page, '6-list', dark)
  await shot(page, '7-list-row', dark, row)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a topping and an added tip share the Tilbehør list, and the tip turns a vegetarian plate to pork', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, {
    tweak: (w) => {
      withTips(w)
      const pesto = w.tables.plan_slots.find((s) => s.date === '2026-12-15')!
      Object.assign(pesto, { topping_id: 'graeskarkerner', addon_id: 'pancetta', addon_added: true })
      w.tables.person_prefs = w.tables.person_prefs.map((p) => ({ ...p, show_kcal: true }))
      w.tables.recipe_kcal = [{ recipe_id: 'pesto-salvie', kcal: 600 }]
      w.tables.staple_kcal = [{ staple_id: 'graeskarkerner', kcal: 57 }]
    },
    hash: '#madplan/p-uge51',
  }, false)
  const pesto = card(page, '2026-12-15')
  await expect(pesto.locator('.staple-line')).toHaveText(['TilbehørRistede græskarkerner', 'Sprød pancetta'])
  await expect(pesto.locator('.side-row .meta')).toHaveCount(0)
  await expect(pesto.locator('.extra-x')).toHaveCount(2)
  await expect(pesto.locator('.cat-badge')).toHaveText('Gris')
  await expect(pesto.locator('.dinner-kcal')).toContainText('850 kcal')
  await settled()
  await shot(page, process.env.CARD_EXTRAS_STAGE ?? 'card-extras', dark, pesto)

  await pesto.getByRole('button', { name: 'Fjern sprød pancetta' }).click()
  await expect(pesto.locator('.staple-line')).toHaveText(['TilbehørRistede græskarkerner'])
  await expect(pesto.locator('.cat-badge')).toHaveText('Vegetar')
  await expect(pesto.locator('.dinner-kcal')).toContainText('650 kcal')
  await expect(pesto.locator('.extras-suggest').getByRole('button', { name: 'Tilføj sprød pancetta' })).toBeVisible()
  await pesto.getByRole('button', { name: 'Fjern ristede græskarkerner' }).click()
  await expect(pesto.locator('.staple-line')).toHaveCount(0)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a soup\'s topping and added bacon each get a tab in the recipe, and the card shows no amounts', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, {
    tweak: (w) => {
      withTips(w)
      const soup = w.tables.plan_slots.find((s) => s.date === '2026-12-16')!
      Object.assign(soup, { main_id: 'kartoffel-porre-suppe', topping_id: 'graeskarkerner', addon_id: 'bacon_tern', addon_added: true })
      w.tables.person_prefs = w.tables.person_prefs.map((p) => ({ ...p, show_kcal: true }))
      w.tables.recipe_kcal = [{ recipe_id: 'kartoffel-porre-suppe', kcal: 380 }]
      w.tables.staple_kcal = [{ staple_id: 'graeskarkerner', kcal: 57 }]
    },
    hash: '#madplan/p-uge51',
  }, false)
  const soup = card(page, '2026-12-16')
  await expect(soup.locator('.staple-line')).toHaveText(['TilbehørRistede græskarkerner', 'Bacon'])
  await expect(soup.locator('.extra-x')).toHaveCount(2)
  await expect(soup.locator('.side-row .meta')).toHaveCount(0)
  await expect(soup.locator('.side-row')).not.toContainText(/\d+ g/)
  await settled()
  await shot(page, 'soup-card', dark, soup)

  await soup.locator('.dish').click()
  const tabs = dialog(page).locator('.dinner-switch')
  await expect(tabs.getByRole('tab')).toHaveText(['Ret', 'Kerner', 'Bacon'])
  await shot(page, 'soup-tabs', dark, tabs)

  await tabs.getByRole('tab', { name: 'Tilføjet: Bacon' }).click()
  await expect(tabs.getByRole('tab', { name: 'Tilføjet: Bacon' })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText('Bacon')
  await expect(dialog(page).locator('.ing tr')).toHaveText([/^150 g\s*bacon$/])
  await expect(dialog(page).locator('.kcal-note')).toContainText('kcal')
  await shot(page, 'soup-bacon-tab', dark)

  await tabs.getByRole('tab', { name: /^Topping: / }).click()
  await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText('Ristede græskarkerner')
  await expect(dialog(page).locator('.ing td.amt').first()).toHaveText(/\d+ g/)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
