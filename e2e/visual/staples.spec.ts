import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { GROCERY, RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.STAPLE_SHOTS

const tip = (name: string, kind: string, staple: string | null, sides?: string[]) => ({ name, kind, staple, ...(sides ? { sides } : {}) })
const pairing = (over: Row): Row => ({
  role: 'main', role_confidence: 'sure', stivelse: 'none', groent: 'some', protein: 'full', friskhed: 'some', tyngde: 'light', cuisine: 'nordisk',
  needs_condiment: false, starch_kind: 'none', soup: false, served_with: [], included_sides: [], ...over,
})
const recipe = (id: string, name: string, over: Row): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [], needs_side: true,
  is_vegetarian: false, is_vegan: false, is_pescetarian: false, main_protein: null, proteins: [], heroes: [id], season_hits: [], rating: null,
  meal_type: 'main', pre_prep_minutes: null, hidden: false, hidden_reason: null, off_season: null, image_url: null, ...over,
})

const EXTRA: Row[] = [
  recipe('cornflakes-kylling', 'Cornflakeskylling med honningdip', {
    proteins: ['kyllingebryst'], main_protein: 'poultry',
    pairing: pairing({ friskhed: 'none', served_with: [tip('ris', 'ris', 'ris')] }),
  }),
  recipe('torsk-karry', 'Torsk med gul karry', {
    active_minutes: 35, proteins: ['torsk'], main_protein: 'fish', is_pescetarian: true, source_url: 'https://www.dr.dk/mad/opskrift/torsk-med-gul-karry',
    pairing: pairing({ cuisine: 'asiatisk', served_with: [tip('jasminris', 'ris', 'jasminris')], included_sides: ['agurkesalat'] }),
  }),
  recipe('tomatsuppe', 'Tomatsuppe med basilikum', {
    is_vegetarian: true, main_protein: 'plant', source_url: 'https://www.arla.dk/opskrifter/tomatsuppe/',
    pairing: pairing({ soup: true, groent: 'full', served_with: [tip('groft brød', 'brød', 'groft-broed')] }),
  }),
  recipe('kikaertecurry', 'Kikærtecurry', {
    is_vegetarian: true, main_protein: 'plant', proteins: ['kikærter'], source_url: 'https://samvirke.dk/opskrifter/kikaertecurry',
    pairing: pairing({ cuisine: 'indisk', served_with: [{ ...tip('naan', 'brød', 'naan'), source_name: 'fladbrød' }] }),
  }),
  recipe('shakshuka', 'Shakshuka med feta', {
    is_vegetarian: true, main_protein: 'plant', proteins: ['æg'],
    pairing: pairing({ cuisine: 'mellemoestlig', served_with: [tip('lune fladbrød', 'brød', 'fladbroed')] }),
  }),
  recipe('agurkesalat', 'Agurkesalat med dild', {
    meal_type: 'side', active_minutes: 10, is_vegetarian: true, is_vegan: true, needs_side: false,
    pairing: pairing({ role: 'side', stivelse: 'none', groent: 'some', protein: 'none', friskhed: 'full' }),
  }),
]

const slot = (plan_id: string, date: string, main_id: string, side_id: string | null, staple_id: string | null): Row => ({ plan_id, date, main_id, side_id, staple_id, locked: false })

function withStaples(w: World) {
  for (const r of EXTRA) if (!RECIPES.some((x) => x.id === r.id)) RECIPES.push(r)
  GROCERY['tomatsuppe'] = [['2 dåser hakkede tomater', 'hakkede tomater', 'preserved'], ['1 bundt basilikum', 'basilikum', 'vegetable']]
  GROCERY['torsk-karry'] = [['600 g torsk', 'torsk', 'fish'], ['1 agurk', 'agurk', 'vegetable']]
  w.tables.recipes.push(...EXTRA)
  w.defaults = { list_items: { cleared_at: null, checked_at: null, checked_by: null, note: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, position: 500 } }
  const keep = w.tables.plan_slots.filter((s) => s.plan_id === 'p-uge49' || (s.plan_id === 'p-uge50' && String(s.date) < '2026-12-10'))
  w.tables.plan_slots = [
    ...keep,
    slot('p-uge50', '2026-12-10', 'tomatsuppe', null, 'groft-broed'),
    slot('p-uge50', '2026-12-11', 'torsk-karry', null, 'jasminris'),
    slot('p-uge51', '2026-12-14', 'cornflakes-kylling', 'agurkesalat', 'ris'),
    slot('p-uge51', '2026-12-15', 'torsk-karry', null, 'jasminris'),
    slot('p-uge51', '2026-12-16', 'tomatsuppe', null, 'groft-broed'),
  ]
  w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
    const id = args.p_plan as string
    tables.plan_slots = [
      ...tables.plan_slots.filter((s) => s.plan_id !== id),
      ...(args.p_slots as Row[]).map((s) => ({ plan_id: id, ...s })),
    ]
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

test('the plan card shows the staple, the side recipe and what the dish brings itself', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withStaples, hash: '#madplan/p-uge51' }, false)
  await expect(card(page, '2026-12-14').locator('.staple-line')).toHaveText('TilbehørRis')
  await expect(card(page, '2026-12-14').locator('.side')).toContainText('Agurkesalat med dild')
  await expect(card(page, '2026-12-15').locator('.included-sides')).toHaveText('Med agurkesalat')
  await expect(card(page, '2026-12-15').locator('.staple-line')).toHaveText('TilbehørJasminris')
  await expect(card(page, '2026-12-16').locator('.staple-line')).toHaveText('TilbehørGroft brød')
  await expect(card(page, '2026-12-14').locator('.add-side')).toHaveCount(0)
  await expect(card(page, '2026-12-15').locator('.add-side')).toBeVisible()
  await shot(page, 'plan', dark)
  await shot(page, 'card', dark, card(page, '2026-12-14'))

  await card(page, '2026-12-15').locator('.staple-line').click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Jasminris' })).toBeVisible()
  await expect(sheet.getByRole('tab', { selected: true })).toHaveAccessibleName('Tilbehør: Jasminris')
  await expect(sheet.locator('.recipe-meta')).toContainText('Madkabalen')
  await expect(sheet.locator('.ing tr').first()).toContainText('4 dl')
  await expect(sheet.locator('.method ol.steps > li')).toHaveCount(4)
  await expect(sheet.getByText('Foreslået af dr.dk')).toBeVisible()
  await shot(page, 'staple-sheet', dark)
  await sheet.getByRole('button', { name: 'Byt tilbehør' }).click()
  await expect(page.getByText('Fandt ikke noget andet tilbehør.')).toBeVisible()
  await page.keyboard.press('Escape')

  await card(page, '2026-12-14').locator('.staple-line').click()
  await dialog(page).getByRole('button', { name: 'Byt tilbehør' }).click()
  await expect(card(page, '2026-12-14').locator('.staple-line')).toHaveText('TilbehørKartofler')
  await expect(dialog(page).getByRole('heading', { level: 2, name: 'Kogte kartofler' })).toBeVisible()
  await expect(dialog(page).getByText(/Foreslået af| foreslår /)).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Mere' }).click()
  await page.getByRole('menuitem', { name: 'Fjern' }).click()
  await expect(card(page, '2026-12-14').locator('.staple-line')).toHaveCount(0)
  await expect(card(page, '2026-12-14').locator('.side')).toContainText('Agurkesalat med dild')
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a source\'s fladbrød is served as fladbrød, beside an Indian dish as naan', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, {
    tweak: (w) => {
      withStaples(w)
      w.tables.plan_slots.push(slot('p-uge51', '2026-12-17', 'shakshuka', null, 'fladbroed'), slot('p-uge51', '2026-12-19', 'kikaertecurry', null, 'naan'))
    },
    hash: '#madplan/p-uge51',
  }, false)
  const flat = card(page, '2026-12-17')
  await expect(flat.locator('.staple-line')).toHaveText('TilbehørLune fladbrød')
  await shot(page, 'fladbroed-card', dark, flat)
  await flat.locator('.staple-line').click()
  let sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Lunt fladbrød' })).toBeVisible()
  await expect(sheet.getByRole('tab', { selected: true })).toHaveAccessibleName('Tilbehør: Lune fladbrød')
  await expect(sheet.getByText('valdemarsro.dk foreslår lune fladbrød')).toBeVisible()
  await expect(sheet.locator('.ing tr').first()).toContainText('fladbrød')
  await shot(page, 'fladbroed-sheet', dark)
  await page.keyboard.press('Escape')

  const curry = card(page, '2026-12-19')
  await expect(curry.locator('.staple-line')).toHaveText('TilbehørNaan')
  await shot(page, 'naan-card', dark, curry)
  await curry.locator('.staple-line').click()
  sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Lun naan' })).toBeVisible()
  await expect(sheet.getByText('Foreslået af samvirke.dk')).toBeVisible()
  await shot(page, 'naan-sheet', dark)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('fladbrød is bought on a busy evening, and Byt til climbs pandebrød, gærhævede fladbrød and back', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, {
    tweak: (w) => {
      withStaples(w)
      const plan = w.tables.plans.find((p) => p.id === 'p-uge51')!
      plan.settings = { ...(plan.settings as Row), limits: { '2026-12-14': 30, '2026-12-17': 30 } }
      w.tables.plan_slots.push(slot('p-uge51', '2026-12-17', 'shakshuka', null, 'fladbroed'), slot('p-uge51', '2026-12-20', 'shakshuka', null, 'pandebroed'))
    },
    hash: '#madplan/p-uge51',
  }, false)
  const busy = card(page, '2026-12-17')
  await expect(busy.locator('.staple-line')).toHaveText(/^TilbehørLune fladbrød/)
  await shot(page, 'busy-fladbroed-card', dark, busy)
  const home = card(page, '2026-12-20')
  await expect(home.locator('.staple-line')).toHaveText(/^TilbehørPandebrød/)
  await expect(home.locator('.side-row')).not.toContainText('4 pandebrød')
  await shot(page, 'pandebroed-card', dark, home)
  await home.locator('.staple-line').click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Hjemmebagte pandebrød' })).toBeVisible()
  await expect(sheet.locator('.ing tr').first()).toContainText('hvedemel')
  await expect(sheet.locator('.method ol.steps > li')).toHaveCount(7)
  await expect(sheet.getByRole('button', { name: /Hvorfor trin/ })).toHaveCount(1)
  const toYeast = sheet.getByRole('button', { name: 'Byt til gærhævede fladbrød' })
  await expect(toYeast).toBeVisible()
  await page.mouse.move(0, 0)
  await shot(page, 'pandebroed-sheet', dark)
  await toYeast.click()
  await expect(home.locator('.staple-line')).toHaveText(/^TilbehørGærhævede fladbrød/)
  await expect(home.locator('.side-row')).not.toContainText('8 fladbrød')
  await expect(sheet.getByRole('heading', { level: 2, name: 'Nemme fladbrød' })).toBeVisible()
  await expect(sheet.getByRole('link', { name: 'mummum.dk' })).toHaveAttribute('href', 'https://mummum.dk/nemme-fladbroed/')
  await expect(sheet.getByText('Madkabalen', { exact: true })).toHaveCount(0)
  await expect(sheet.locator('.method ol.steps > li')).toHaveCount(10)
  await expect(sheet.getByRole('button', { name: 'Byt til fladbrød' })).toBeVisible()
  await page.mouse.move(0, 0)
  await shot(page, 'gaerfladbroed-sheet', dark)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await shot(page, 'gaerfladbroed-card', dark, home)
  await home.locator('.staple-line').click()
  await dialog(page).getByRole('button', { name: 'Byt til fladbrød' }).click()
  await expect(home.locator('.staple-line')).toHaveText(/^TilbehørLune fladbrød/)
  await expect(sheet.getByRole('button', { name: 'Byt til pandebrød' })).toBeVisible()
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('ovnkartofler swaps to sprøde ovnfritter and back from the staple sheet', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, {
    tweak: (w) => {
      withStaples(w)
      w.tables.plan_slots.push(slot('p-uge51', '2026-12-17', 'cornflakes-kylling', null, 'ovnkartofler'))
    },
    hash: '#madplan/p-uge51',
  }, false)
  const evening = card(page, '2026-12-17')
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørOvnkartofler')
  await evening.locator('.staple-line').click()
  const sheet = dialog(page)
  const toFritter = sheet.getByRole('button', { name: 'Byt til sprøde ovnfritter' })
  await expect(toFritter).toBeVisible()
  expect((await toFritter.evaluate((el) => {
    const r = el.getBoundingClientRect(), b = getComputedStyle(el, '::before')
    return Math.max(r.height, r.height - parseFloat(b.top || '0') - parseFloat(b.bottom || '0'))
  }))).toBeGreaterThanOrEqual(44)
  await sheet.getByRole('button', { name: 'Mere' }).click()
  await expect(page.getByRole('menuitem', { name: /Byt til/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await toFritter.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await shot(page, 'variant-to-fritter', dark)
  await toFritter.click()
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørSprøde ovnfritter')
  await expect(sheet.getByRole('heading', { level: 2, name: 'Sprøde ovnfritter' })).toBeVisible()
  await expect(sheet.locator('.method ol.steps > li')).toHaveCount(4)
  await expect(sheet.getByRole('button', { name: /Hvorfor trin/ })).toHaveCount(2)
  await expect(sheet.locator('.ing tr').nth(2)).toContainText('6 spsk')
  for (let i = 0; i < 2; i++) await sheet.getByRole('button', { name: 'Flere personer' }).click()
  await expect(sheet.locator('.ing tr').nth(2)).toContainText('9 spsk')
  for (let i = 0; i < 2; i++) await sheet.getByRole('button', { name: 'Færre personer' }).click()
  const back = sheet.getByRole('button', { name: 'Byt til ovnkartofler' })
  await back.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await shot(page, 'variant-to-ovnkartofler', dark)
  await sheet.getByRole('button', { name: 'Hvorfor trin 2' }).click()
  await expect(page.getByRole('note')).toContainText('pektin')
  await page.keyboard.press('Escape')
  await back.click()
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørOvnkartofler')
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('an evening with only a staple offers + Tilbehør', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withStaples, hash: '#madplan/p-uge51' }, false)
  const evening = card(page, '2026-12-15')
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørJasminris')
  const add = evening.getByRole('button', { name: 'Tilbehør', exact: true })
  await expect(add).toBeVisible()
  await shot(page, 'card-staple-add', dark, evening)
  await add.click()
  await expect(evening.locator('.side')).toBeVisible()
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørJasminris')
  await expect(add).toHaveCount(0)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a three-part evening: main, side recipe and staple on the card and in the recipe sheet', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const wide = info.project.name.startsWith('desktop')
  const width = wide ? 1280 : 412
  if (wide) await page.setViewportSize({ width, height: 800 })
  const { unknown, errors } = await boot(page, { tweak: withStaples, hash: '#madplan/p-uge51' }, false)
  const evening = card(page, '2026-12-14')
  await expect(evening.locator('.dish')).toHaveText('Cornflakeskylling med honningdip')
  await expect(evening.locator('.staple-line')).toHaveText('TilbehørRis')
  await expect(evening.locator('.side')).toContainText('Agurkesalat med dild')
  await expect(evening.locator('.add-side')).toHaveCount(0)
  await shot(page, `three-part-card-${width}`, dark, evening)

  await evening.locator('button.dish').click()
  const sheet = dialog(page)
  if (wide) {
    const parts = sheet.locator('.dinner-cards .dinner-card')
    await expect(parts).toHaveCount(3)
    await expect(parts.nth(2)).toHaveAttribute('role', 'tab')
    await expect(parts.nth(0)).toHaveAccessibleName('Ret: Cornflakeskylling med honningdip')
    await expect(parts.nth(1)).toHaveAccessibleName('Tilbehør: Agurkesalat med dild')
    await expect(parts.nth(2)).toHaveAccessibleName('Tilbehør: Ris')
    const boxes = await parts.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => ({ w: b.width, h: b.height, y: b.top })))
    for (const b of boxes) {
      expect(Math.abs(b.w - boxes[0].w), 'the three cards share the row evenly').toBeLessThan(1)
      expect(Math.abs(b.y - boxes[0].y), 'the three cards sit on one row').toBeLessThan(1)
      expect(Math.abs(b.h - boxes[0].h), 'the three cards are equally tall').toBeLessThan(1)
    }
  } else {
    const tabs = sheet.getByRole('tablist', { name: 'Retter' })
    await expect(tabs.getByRole('tab')).toHaveText(['Ret', 'Tilbehør', 'Ris'])
    await expect(sheet.locator('.dinner-cards')).toBeHidden()
  }
  await shot(page, `three-part-sheet-${width}`, dark)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('the shopping list buys the staple under its own name, and Har allerede asks about bread with the shelf goods', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withStaples, hash: '#lister/l-indkob' }, false)
  const fed = () => tables.list_items.filter((i) => i.plan_id === 'p-uge50' && String(i.plan_date) >= '2026-12-10' && /brød|ris/.test(String(i.name))).map((i) => [i.name, i.qty, i.unit, i.plan_date]).sort()
  await expect.poll(fed, { timeout: 15_000, message: errors.join('\n') }).toEqual([['groft brød', 400, 'g', '2026-12-10'], ['jasminris', 300, 'g', '2026-12-11']])
  const notice = page.getByRole('status').filter({ hasText: /fra madplanen/ })
  await expect(notice).toBeVisible()
  await notice.getByRole('button', { name: 'Tjek hvad I har' }).click()
  const stage = page.locator('.have-head h2')
  await expect(stage).toBeVisible()
  const seen: Record<string, string[]> = {}
  for (let i = 0; i < 4; i++) {
    const name = (await stage.textContent()) ?? ''
    seen[name] = await page.locator('.have-item').allTextContents()
    if (name === 'Holdbare varer') break
    await page.getByRole('button', { name: /^Næste: / }).click()
  }
  expect(seen['Holdbare varer']?.some((t) => /groft brød/i.test(t))).toBe(true)
  for (const [name, items] of Object.entries(seen)) if (name !== 'Holdbare varer') expect(items.some((t) => /groft brød/i.test(t)), name).toBe(false)
  await shot(page, 'have', dark)
  while (await page.getByRole('button', { name: /^Næste: / }).count()) await page.getByRole('button', { name: /^Næste: / }).click()
  await page.getByRole('button', { name: /^Tilføj \d+ til listen$/ }).click()
  await page.getByRole('button', { name: 'Færdig' }).click()

  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) })
  await expect(row('groft brød')).toContainText('400 g')
  await expect(row('groft brød').getByRole('button').first()).toHaveAccessibleName('groft brød tor 10.: Tomatsuppe med basilikum')
  await expect(row('jasminris')).toContainText('300 g')
  await shot(page, 'list', dark)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

function withTopping(w: World) {
  withStaples(w)
  for (const s of w.tables.plan_slots) if (s.main_id === 'tomatsuppe') s.topping_id = 'bacon'
}

function withToppingNoDietDays(w: World) {
  withTopping(w)
  for (const p of w.tables.plans) if (p.id === 'p-uge51') p.settings = { ...(p.settings as Row), vegDays: 0, veganDays: 0 }
}

test('the badge counts the bacon on a soup, and a vegetarian day warns about it', async ({ page }) => {
  const { unknown, errors } = await boot(page, { tweak: withTopping, hash: '#madplan/p-uge51' }, false)
  const evening = card(page, '2026-12-16')
  await expect(evening.locator('.cat-badge')).toHaveText('Gris')
  await expect(evening.locator('.diet-note')).toHaveText('(vegetardag)')
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a vegetable soup shows its topping beside the bread, and opens it as a recipe', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled, tables } = await boot(page, { tweak: withToppingNoDietDays, hash: '#madplan/p-uge51' }, false)
  const evening = card(page, '2026-12-16')
  await expect(evening.locator('.staple-line')).toHaveText(['TilbehørGroft brød', 'Sprøde baconterninger'])
  await expect(evening.locator('.side-label')).toHaveCount(1)
  await expect(evening.locator('.cat-badge')).toHaveText('Gris')
  await expect(evening.locator('.diet-note')).toHaveCount(0)
  await shot(page, 'topping-card', dark, evening)

  await evening.locator('.staple-line').nth(1).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { level: 2, name: 'Sprøde baconterninger' })).toBeVisible()
  await expect(sheet.getByRole('tab', { selected: true })).toHaveAccessibleName('Topping: Sprøde baconterninger')
  await expect(sheet.locator('.ing tr').first()).toContainText('100 g')
  await expect(sheet.locator('.method')).toContainText('Steg dem sprøde')
  await expect(sheet.getByRole('button', { name: 'Byt tilbehør' })).toHaveCount(0)
  await shot(page, 'topping-sheet', dark)
  await sheet.getByRole('button', { name: 'Mere' }).click()
  await page.getByRole('menuitem', { name: 'Fjern' }).click()
  await expect(evening.locator('.staple-line')).toHaveText(['TilbehørGroft brød'])
  await expect(evening.locator('.cat-badge')).toHaveText('Vegetar')
  await shot(page, 'topping-card-without', dark, evening)
  await settled()
  expect(tables.plan_slots.find((s) => s.date === '2026-12-16')?.topping_id).toBeNull()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('the shopping list buys the topping as its ingredient, under the soup', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, tables } = await boot(page, { tweak: withTopping, hash: '#lister/l-indkob' }, false)
  const fed = () => tables.list_items.filter((i) => i.plan_id === 'p-uge50' && i.name === 'bacon').map((i) => [i.name, i.qty, i.unit, i.plan_date])
  await expect.poll(fed, { timeout: 15_000, message: errors.join('\n') }).toEqual([['bacon', 100, 'g', '2026-12-10']])
  const notice = page.getByRole('status').filter({ hasText: /fra madplanen/ })
  await notice.getByRole('button', { name: 'Tjek hvad I har' }).click()
  while (await page.getByRole('button', { name: /^Næste: / }).count()) await page.getByRole('button', { name: /^Næste: / }).click()
  await page.getByRole('button', { name: /^Tilføj \d+ til listen$/ }).click()
  await page.getByRole('button', { name: 'Færdig' }).click()

  const row = page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: 'bacon', exact: true }) })
  await expect(row).toContainText('100 g')
  await expect(row.getByRole('button').first()).toHaveAccessibleName('bacon tor 10.: Tomatsuppe med basilikum')
  await row.scrollIntoViewIfNeeded()
  await shot(page, 'topping-list', dark)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
