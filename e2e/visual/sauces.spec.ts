import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SAUCE_SHOTS

const pairing = (over: Row): Row => ({
  role: 'main', role_confidence: 'sure', stivelse: 'none', groent: 'some', protein: 'full', friskhed: 'some', tyngde: 'light', cuisine: 'nordisk',
  needs_condiment: true, starch_kind: 'none', soup: false, served_with: [], included_sides: [], family_sure: true, ...over,
})
const recipe = (id: string, name: string, over: Row): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [], needs_side: true,
  is_vegetarian: false, is_vegan: false, is_pescetarian: false, main_protein: null, proteins: [], heroes: [id], season_hits: [], rating: null,
  meal_type: 'main', pre_prep_minutes: null, hidden: false, hidden_reason: null, off_season: null, image_url: null, ...over,
})

const EXTRA: Row[] = [
  recipe('rib-eye', 'Rib eye med ovnkartofler', { proteins: ['oksekød'], main_protein: 'red_meat', pairing: pairing({ dish_family: 'oksesteak' }) }),
  recipe('fish-and-chips', 'Fish and chips med rødspætte', { proteins: ['rødspætte'], main_protein: 'fish', is_pescetarian: true, pairing: pairing({ dish_family: 'fisk_fritureret' }) }),
  recipe('pommes-frites', 'Hjemmelavede pommes frites', {
    meal_type: 'side', active_minutes: 40, is_vegetarian: true, is_vegan: true, needs_side: false,
    pairing: pairing({ role: 'side', stivelse: 'full', protein: 'none', friskhed: 'none', side_family: 'pommes_frites', needs_condiment: false }),
  }),
  recipe('fiskefilet', 'Fiskefilet i ovn med citron', {
    proteins: ['torsk'], main_protein: 'fish', is_pescetarian: true, pairing: pairing({ dish_family: 'fisk_paneret_pande', family_sure: false }),
  }),
  recipe('bearnaise', 'Bearnaisesauce', { meal_type: 'condiment', active_minutes: 20, is_vegetarian: true, is_pescetarian: true, needs_side: false, pairing: null }),
  recipe('remoulade', 'Hjemmelavet remoulade', { meal_type: 'condiment', active_minutes: 15, is_vegetarian: true, is_pescetarian: true, needs_side: false, pairing: null }),
  recipe('kikaertecurry', 'Kikærtecurry', {
    proteins: ['kikærter'], main_protein: 'plant', is_vegetarian: true, is_vegan: true, is_pescetarian: true, pairing: pairing({ dish_family: 'indisk_karry', cuisine: 'indisk' }),
  }),
  recipe('hokkaido-chutney', 'Hokkaido Chutney', {
    meal_type: 'condiment', active_minutes: 45, is_vegetarian: true, is_vegan: true, is_pescetarian: true, needs_side: false, pairing: null, servings: '4',
    ingredients: [{ item: '½ hokkaidogræskar' }, { item: '1 rødløg' }, { item: '1 dl æbleeddike' }, { item: '75 g rørsukker' }], instructions: ['Skær græskar og løg i tern.', 'Kog det hele i 40 min, til det er tykt.'],
  }),
  recipe('mangochutney', 'Mangochutney', { meal_type: 'condiment', active_minutes: 30, is_vegetarian: true, is_vegan: true, is_pescetarian: true, needs_side: false, pairing: null }),
]

const condiment = (id: string, family: string, over: Row = {}) => {
  const r = EXTRA.find((x) => x.id === id)!
  return { id, name: r.name, family, is_vegetarian: true, is_vegan: false, is_pescetarian: true, active_minutes: r.active_minutes, passive_minutes: r.passive_minutes, ...over }
}
const pair = (family: string, dish_family: string | null, side_family: string | null = null) =>
  ({ family, dish_family, side_family, months: null, ignores_own_sauce: false, needs_gap: null })

const KIT = {
  condiments: [
    condiment('bearnaise', 'bearnaise'), condiment('remoulade', 'remoulade'),
    condiment('hokkaido-chutney', 'chutney', { is_vegan: true, kcal: 24 }), condiment('mangochutney', 'chutney', { is_vegan: true, kcal: 31 }),
  ],
  pairs: [pair('bearnaise', 'oksesteak'), pair('remoulade', 'fisk_paneret_pande'), pair('remoulade', null, 'pommes_frites'), pair('chutney', 'indisk_karry')],
  staples: { kartofler: 'kogte_kartofler', ovnkartofler: 'ovnkartofler' },
}

const slot = (plan_id: string, date: string, main_id: string, side_id: string | null, staple_id: string | null): Row => ({ plan_id, date, main_id, side_id, staple_id, locked: false })

function withSauces(w: World) {
  for (const r of EXTRA) if (!RECIPES.some((x) => x.id === r.id)) RECIPES.push(r)
  w.tables.recipes.push(...EXTRA)
  w.rpc.sauce_kit = KIT
  w.tables.plan_slots = [
    ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
    slot('p-uge51', '2026-12-14', 'rib-eye', null, 'ovnkartofler'),
    slot('p-uge51', '2026-12-15', 'fish-and-chips', 'pommes-frites', null),
    slot('p-uge51', '2026-12-16', 'fiskefilet', null, 'kartofler'),
    slot('p-uge51', '2026-12-17', 'kikaertecurry', null, 'ris'),
  ]
  w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
    const id = args.p_plan as string
    tables.plan_slots = [...tables.plan_slots.filter((s) => s.plan_id !== id), ...(args.p_slots as Row[]).map((s) => ({ plan_id: id, ...s }))]
    return id
  }
}

const withKcal = (w: World) => {
  withSauces(w)
  w.tables.person_prefs = w.tables.person_prefs.map((p) => ({ ...p, show_kcal: true }))
  w.tables.recipe_kcal = [{ recipe_id: 'kikaertecurry', kcal: 500 }]
  w.tables.staple_kcal = [{ staple_id: 'ris', kcal: 215 }]
  w.rpc.addon_kit = {
    addons: [{ id: 'peanuts', ingredient: 'peanuts', name: 'jordnødder', kind: 'nut', per_person: 25, unit: 'g', protein: 6.1, is_vegetarian: true, is_vegan: true, allowed: true, kcal: 158 }],
    staples: { ris: 2 },
  }
  w.rpc.recipe_addon_facts = (args: Row) => (args.p_ids as string[]).includes('kikaertecurry')
    ? [{ recipe_id: 'kikaertecurry', protein: 10, egg_g: 0, cheese_g: 0, plant_g: 0, pork_g: 0, fish_g: 0, has_addons: [], picks: [{ addon_id: 'peanuts', tip: 'ristede jordnødder over' }] }]
    : []
}

const card = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`)

async function shot(page: Page, name: string, dark: boolean, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

test('the plan card suggests a sauce from the dish or its side, and opens it', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withSauces, hash: '#madplan/p-uge51' }, false)
  const steak = card(page, '2026-12-14')
  await expect(steak.locator('.staple-line')).toHaveText('TilbehørOvnkartofler')
  const suggested = (c: Locator, name: string) => c.locator('.extras-suggest').getByRole('button', { name: `Tilføj ${name}` })
  await expect(suggested(steak, 'Bearnaisesauce')).toHaveText('Bearnaisesauce')
  const fries = card(page, '2026-12-15')
  await expect(fries.locator('.side')).toContainText('Hjemmelavede pommes frites')
  await expect(suggested(fries, 'Hjemmelavet remoulade')).toBeVisible()
  await expect(card(page, '2026-12-16').locator('.staple-line')).toHaveText('TilbehørKartofler')
  await expect(card(page, '2026-12-16').locator('.extras-suggest')).toHaveCount(0)
  await shot(page, 'passer-med-plan', dark)
  await shot(page, 'passer-med-steak', dark, steak)
  await shot(page, 'passer-med-fries', dark, fries)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a staple and a sauce look like a side recipe on the card', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const wide = info.project.name.startsWith('desktop')
  await page.setViewportSize(wide ? { width: 1280, height: 800 } : { width: 390, height: 844 })
  const { unknown, errors } = await boot(page, { tweak: withSauces, hash: '#madplan/p-uge51' }, false)
  const steak = card(page, '2026-12-14')
  const fries = card(page, '2026-12-15')
  await expect(fries.locator('.side')).toContainText('Hjemmelavede pommes frites')
  await expect(steak.locator('.extras-suggest')).toBeVisible()
  const size = wide ? 'desktop' : 'phone'
  await shot(page, `look-plan-${size}`, dark)
  await shot(page, `look-steak-${size}`, dark, steak)
  await shot(page, `look-fries-${size}`, dark, fries)

  const look = (l: Locator) => l.evaluate((e) => {
    const s = getComputedStyle(e)
    return [s.fontSize, s.fontWeight, s.lineHeight, s.color].join(' ')
  })
  const side = await look(fries.locator('.side'))
  const label = await look(fries.locator('.side .side-label'))
  await expect(steak.locator('.staple-line')).toHaveText('TilbehørOvnkartofler')
  await expect(steak.locator('.side-row .meta')).toHaveCount(0)
  expect(await look(steak.locator('.staple-line'))).toBe(side)
  expect(await look(steak.locator('.staple-line .side-label'))).toBe(label)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('Forslag lists the sauce and the tip until they are added to Tilbehør; Byt goes on, × takes one back', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  test.skip(!info.project.use.isMobile, 'phone only')
  const { unknown, errors, settled, tables } = await boot(page, { tweak: withKcal, hash: '#madplan/p-uge51' }, false)
  const curry = card(page, '2026-12-17')
  const forslag = curry.locator('.extras-suggest')
  const slotOf = () => tables.plan_slots.find((s) => s.date === '2026-12-17')
  const stage = (name: string) => (process.env.PASSER_STAGE ? `${process.env.PASSER_STAGE}-${name}` : `sauce-${name}`)
  await expect(curry.locator('.staple-line')).toHaveText(['TilbehørRis'])
  await expect(forslag.locator('.side-label')).toHaveText('Forslag')
  await expect(forslag.getByRole('button', { name: /^Tilføj / })).toHaveText(['Jordnødder', /chutney/i])
  await expect(curry.locator('.dinner-kcal')).toContainText('700 kcal')
  const first = (await forslag.getByRole('button', { name: /^Tilføj / }).nth(1).textContent())!
  const second = first === 'Hokkaido Chutney' ? 'Mangochutney' : 'Hokkaido Chutney'
  await settled()
  await shot(page, stage('1-suggested'), dark, curry)

  await forslag.getByRole('button', { name: 'Byt sauce' }).click()
  await expect(forslag.getByRole('button', { name: `Tilføj ${second}` })).toBeVisible()
  await forslag.getByRole('button', { name: 'Byt sauce' }).click()
  await expect(forslag.getByRole('button', { name: `Tilføj ${first}` })).toBeVisible()

  await forslag.getByRole('button', { name: `Tilføj ${first}` }).click()
  await expect(curry.locator('.staple-line')).toHaveText(['TilbehørRis', first])
  await expect(forslag.getByRole('button', { name: /^Tilføj / })).toHaveText(['Jordnødder'])
  await expect(curry.locator('.dinner-kcal')).toContainText('750 kcal')
  await expect.poll(() => slotOf()?.sauce_added).toBe(true)
  await settled()
  await shot(page, stage('2-one-added'), dark, curry)

  await forslag.getByRole('button', { name: 'Tilføj jordnødder' }).click()
  await expect(curry.locator('.staple-line')).toHaveText(['TilbehørRis', 'Jordnødder', first])
  await expect(forslag).toHaveCount(0)
  await expect(curry.locator('.dinner-kcal')).toContainText('900 kcal')
  await settled()
  await shot(page, stage('3-none-left'), dark, curry)

  await curry.locator('.staple-line', { hasText: first }).click()
  await expect(dialog(page).getByRole('heading', { name: first })).toBeVisible()
  await page.keyboard.press('Escape')

  await curry.getByRole('button', { name: `Fjern ${first.toLowerCase()}` }).click()
  await expect(forslag.getByRole('button', { name: `Tilføj ${first}` })).toBeVisible()
  await expect.poll(() => slotOf()?.sauce_added).toBe(false)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a sauce the evening has no time to make is bought as its family\'s jar; Lav selv and Byt til switch', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  test.skip(!info.project.use.isMobile, 'phone only')
  const { unknown, errors, settled, tables } = await boot(page, {
    tweak: (w) => {
      withKcal(w)
      w.rpc.sauce_kit = {
        ...KIT,
        bought: { chutney: { ingredient: 'mangochutney', name: 'mango chutney', grams: 20, kcal: 120, is_vegetarian: true, is_vegan: true, is_pescetarian: true, allowed: true } },
      }
      w.rpc.addon_kit = { addons: [], staples: {} }
      const plan = w.tables.plans.find((p) => p.id === 'p-uge51')!
      plan.settings = { ...(plan.settings as Row), limits: { '2026-12-17': 60 } }
      w.tables.plan_slots = w.tables.plan_slots.map((s) => (s.date === '2026-12-17' ? { ...s, sauce_id: 'hokkaido-chutney', sauce_added: false } : s))
    },
    hash: '#madplan/p-uge51',
  }, false)
  const curry = card(page, '2026-12-17')
  const forslag = curry.locator('.extras-suggest')
  const slotOf = () => tables.plan_slots.find((s) => s.date === '2026-12-17')
  await expect(forslag.getByRole('button', { name: /^Tilføj / })).toHaveText(['Mango chutney · købt'])
  await expect(forslag.getByRole('button', { name: 'Lav selv' })).toBeVisible()
  await settled()
  await shot(page, 'sauce-bought-suggested', dark, curry)

  await forslag.getByRole('button', { name: 'Lav selv' }).click()
  await expect(forslag.getByRole('button', { name: /^Tilføj / })).toHaveText(['Hokkaido Chutney'])
  await page.mouse.move(0, 0)
  await shot(page, 'sauce-made-suggested', dark, curry)
  await forslag.getByRole('button', { name: 'Køb færdig' }).click()

  await forslag.getByRole('button', { name: 'Tilføj mango chutney · købt' }).click()
  await expect(curry.locator('.staple-line')).toHaveText(['TilbehørRis', 'Mango chutney · købt'])
  await expect(forslag).toHaveCount(0)
  await expect(curry.locator('.dinner-kcal')).toContainText('850 kcal')
  await expect.poll(() => slotOf()?.sauce_bought).toBe(true)
  await settled()
  await shot(page, 'sauce-bought-added', dark, curry)

  await curry.locator('.staple-line', { hasText: 'Mango chutney' }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Hokkaido Chutney' })).toBeVisible()
  await expect(sheet.getByText('Købes færdig: mango chutney')).toBeVisible()
  await page.mouse.move(0, 0)
  await shot(page, 'sauce-bought-sheet', dark)
  await sheet.getByRole('button', { name: 'Byt til hjemmelavet' }).click()
  await expect(sheet.getByRole('button', { name: 'Byt til købt' })).toBeVisible()
  await expect(sheet.getByText('Købes færdig')).toHaveCount(0)
  await expect.poll(() => slotOf()?.sauce_bought).toBe(false)
  await page.keyboard.press('Escape')
  await expect(curry.locator('.staple-line')).toHaveText(['TilbehørRis', 'Hokkaido Chutney'])
  await expect(curry.locator('.dinner-kcal')).toContainText('750 kcal')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await settled()
  await shot(page, 'sauce-made-added', dark, curry)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
