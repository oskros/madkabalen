import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.FEST_SHOTS

type Row = Record<string, unknown>

const TYPES: Row[] = [
  ['snacks', 'Snacks', false, true, 'never'], ['forret', 'Forret', true, true, 'never'], ['mellemret', 'Mellemret', true, true, 'never'],
  ['hovedret', 'Hovedret', true, true, 'always'], ['ost', 'Ost', false, false, 'light_main'], ['dessert', 'Dessert', false, true, 'light_main'],
  ['petit_four', 'Petit four', false, false, 'always'],
].map(([course, label, focus, kitchen, heavy], i) => ({ course, position: i + 1, label, focus_applies: focus, kitchen_applies: kitchen, heavy, max_count: 3 }))

const FOCUSES: Row[] = [
  { focus: 'blandet', position: 1, label: 'Blandet', main_proteins: null, vegetarian: false },
  { focus: 'fisk', position: 2, label: 'Fisk og skaldyr', main_proteins: ['fish'], vegetarian: false },
  { focus: 'koed', position: 3, label: 'Kød', main_proteins: ['poultry', 'pork', 'red_meat'], vegetarian: false },
  { focus: 'vegetar', position: 4, label: 'Vegetar', main_proteins: null, vegetarian: true },
]

const PORTIONS: Row[] = [
  ...['forret', 'mellemret'].flatMap((course) => [['soup', 0.56], ['pasta', 0.8], ['shellfish', 0.5], ['fish', 0.43]].map(([kind, factor]) => ({ course, kind, factor, per_guest: null }))),
  ...TYPES.map((t) => ({ course: t.course, kind: 'split', factor: null, per_guest: null })),
  { course: 'snacks', kind: 'snack_pieces', factor: null, per_guest: 5 },
]

type Dish = { id: string; name: string; heroes: string[]; protein?: string; tyngde?: 'heavy' | 'light'; yield?: string; kind?: string; meal?: string; minutes?: number }

const POOLS: Record<string, Dish[]> = {
  snacks: [
    { id: 'rugchips-rogn', name: 'Rugbrødschips med stenbiderrogn', heroes: ['stenbiderrogn'], protein: 'fish', yield: 'stk' },
    { id: 'graeskar-chips', name: 'Sprøde grønkålschips', heroes: ['grønkål'], yield: 'personer' },
  ],
  forret: [
    { id: 'jomfruhummer-dild', name: 'Jomfruhummer med dildmayo', heroes: ['jomfruhummer', 'dild'], protein: 'fish' },
    { id: 'roeget-laks-rugbroed', name: 'Røget laks på rugbrød med peberrod', heroes: ['røget laks', 'peberrod'], protein: 'fish' },
    { id: 'rodbede-carpaccio', name: 'Rødbedecarpaccio med gedeost', heroes: ['rødbede'] },
  ],
  mellemret: [
    { id: 'kammusling-blomkaal', name: 'Kammuslinger på blomkålspuré', heroes: ['kammusling', 'blomkål'], protein: 'fish' },
    { id: 'fiskesuppe', name: 'Klar fiskesuppe med fennikel', heroes: ['torsk', 'fennikel'], protein: 'fish', kind: 'soup', meal: 'main' },
  ],
  hovedret: [
    { id: 'helstegt-torsk', name: 'Helstegt torsk med sennepssauce', heroes: ['torsk', 'sennep'], protein: 'fish', meal: 'main', minutes: 50 },
    { id: 'pighvar-smoer', name: 'Pighvar med brunet smør og kapers', heroes: ['pighvar'], protein: 'fish', meal: 'main', tyngde: 'heavy' },
  ],
  ost: [
    { id: 'aeblechutney', name: 'Æblechutney med ingefær', heroes: ['æble'] },
    { id: 'knaekbroed', name: 'Knækbrød med frø', heroes: ['solsikkekerner'] },
  ],
  dessert: [
    { id: 'risalamande', name: 'Risalamande med kirsebærsauce', heroes: ['ris', 'mandler'], tyngde: 'heavy' },
    { id: 'citron-fromage', name: 'Citronfromage', heroes: ['citron'] },
    { id: 'havtorn-sorbet', name: 'Havtornsorbet', heroes: ['havtorn'] },
  ],
  petit_four: [
    { id: 'romkugler', name: 'Romkugler', heroes: ['kakao'], tyngde: 'heavy', yield: 'stk' },
    { id: 'marcipan-konfekt', name: 'Marcipankonfekt med pistacie', heroes: ['marcipan'], tyngde: 'heavy', yield: 'stk' },
  ],
}

const WAITS: Record<string, Row> = {
  'risalamande': { post_prep_minutes: 720, post_prep_note: 'Kog risengrøden, og stil den på køl.' },
  'citron-fromage': { post_prep_minutes: 360, post_prep_note: 'Lav fromagen, og lad den stivne på køl.' },
  'romkugler': { post_prep_minutes: 2 * 1440, post_prep_note: 'Rul romkuglerne, og gem dem i en dåse.' },
  'aeblechutney': { post_prep_minutes: 3 * 1440, post_prep_note: 'Kog chutneyen, og hæld den på glas.' },
  'jomfruhummer-dild': { pre_prep_minutes: 120, pre_prep_note: 'Rør dildmayoen, og lad den trække.' },
  'helstegt-torsk': { pre_prep_minutes: 60, pre_prep_note: 'Tag torsken ud af køleskabet.' },
}

const ALL = Object.values(POOLS).flat()
const byId = new Map(ALL.map((d) => [d.id, d]))

function candidate(d: Dish, course: string): Row {
  return {
    id: d.id, name: d.name, source_url: `https://www.valdemarsro.dk/${d.id}/`, active_minutes: d.minutes ?? 30, passive_minutes: 0, tags: [], dish_type: [],
    needs_side: false, is_vegetarian: !d.protein, is_vegan: false, proteins: d.protein ? [d.heroes[0]] : [], heroes: d.heroes, season_hits: [], rating: null,
    main_protein: d.protein ?? 'none', off_season: 0, protein_groups: d.protein ? [d.protein] : [],
    pairing: { course_fit: 'classic', menu_match: true, tyngde: d.tyngde ?? 'light', cuisine: 'nordisk', meal_type: d.meal ?? 'appetizer', yield_unit: d.yield ?? null, portion_kind: course !== 'hovedret' ? d.kind ?? null : null },
  }
}

function groceryLines(args: Row, tables: Record<string, Row[]>): Row[] {
  const ids = new Set(tables.menu_courses.filter((c) => c.menu_id === args.p_menu && c.recipe_id).map((c) => String(c.recipe_id)))
  return [...ids].flatMap((id) => byId.get(id)!.heroes.map((h, i) => ({
    recipe_id: id, ingredient_index: i, raw: `200 g ${h}`, name: h, category: ['torsk', 'pighvar', 'jomfruhummer', 'kammusling', 'røget laks', 'stenbiderrogn'].includes(h) ? 'fish' : h === 'dild' ? 'vegetable' : 'other',
    parsed_item: h, parsed_quantity: 200, parsed_unit: 'g', quantity_basis: null, recipe_servings: '4', list_name: h, extra: false, shop: null, buy: null, staple: false,
    fresh: ['torsk', 'pighvar', 'jomfruhummer', 'kammusling', 'dild'].includes(h),
  })))
}

const MENUS: Row[] = [
  { id: 'm-fars', name: 'Fars 60 år', date: '2027-01-09', serve_at: '18:00:00', people: 12, focus: 'koed', cuisine: null, courses: { forret: 1, hovedret: 1, dessert: 1 }, avoid_groups: [], allergies: [], avoid: [], list_id: null },
  { id: 'm-jul', name: 'Julefrokost', date: '2026-12-05', serve_at: '12:30:00', people: 10, focus: 'blandet', cuisine: 'nordisk', courses: { snacks: 1, forret: 2, hovedret: 1, ost: 1, dessert: 1 }, avoid_groups: [], allergies: [], avoid: [], list_id: null },
]

function festWorld(w: World) {
  w.rpc.is_admin = true
  Object.assign(w.tables, {
    menus: structuredClone(MENUS), menu_courses: [], menu_course_types: TYPES, menu_focuses: FOCUSES, course_portion_rules: PORTIONS,
  })
  for (const d of ALL) w.tables.recipes.push({ id: d.id, name: d.name, pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: null, post_prep_note: null, ...WAITS[d.id] })
  const week = w.rpc.plan_candidates
  w.rpc.plan_candidates = (args: Row, tables: Record<string, Row[]>) => {
    const course = args.p_course as string | undefined
    if (!course) return typeof week === 'function' ? week(args, tables) : week
    const ids = args.p_ids as string[] | undefined
    return (POOLS[course] ?? []).filter((d) => !ids || ids.includes(d.id)).map((d) => candidate(d, course))
  }
  w.rpc.menu_grocery_items = groceryLines
}

async function shot(page: Page, info: TestInfo, name: string, part?: Locator) {
  if (!SHOTS || !info.project.name.startsWith('phone')) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const path = join(SHOTS, `${name}-412-${dark}.png`)
  if (part) await part.screenshot({ path, animations: 'disabled', caret: 'hide' })
  else await page.screenshot({ path, animations: 'disabled', caret: 'hide' })
}

/** A tall window, so a long sheet is shot whole. */
async function tall(page: Page, info: TestInfo, height: number) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height })
}

test('Festmenuer: a seven-course menu from Ny menu, Byt, the do-ahead list and its own shopping list', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  if (phone) await page.setViewportSize({ width: 412, height: 915 })
  const { unknown, errors, settled, tables } = await boot(page, { tweak: festWorld, hash: '#madplan' }, !phone)

  await page.locator('.menu-tab').click()
  await dialog(page).getByRole('link', { name: 'Festmenuer' }).click()
  await expect(page).toHaveURL(/#festmenuer$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Festmenuer' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Kommende' }).getByRole('link', { name: /Fars 60 år/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tidligere' }).getByRole('link', { name: /Julefrokost/ })).toBeVisible()
  await settled()
  await shot(page, info, 'festmenuer-list')

  await page.getByRole('button', { name: 'Ny menu' }).click()
  const form = dialog(page)
  await expect(form.getByRole('heading', { name: 'Ny menu' })).toBeVisible()
  await expect(form.locator('output[aria-label="Gæster: ikke valgt"]')).toHaveText('Vælg')
  const starts = { Snacks: '0', Forret: '1', Mellemret: '0', Hovedret: '1', Ost: '0', Dessert: '1', 'Petit four': '0' }
  for (const [course, n] of Object.entries(starts)) await expect(form.locator(`output[aria-label="${course}"]`)).toHaveText(n)
  await expect(form.getByRole('group', { name: 'Tema' }).getByRole('button')).toHaveText(['Blandet', 'Fisk og skaldyr', 'Kød'])
  await form.getByRole('button', { name: 'Lav menu' }).click()
  await expect(form.getByRole('alert')).toHaveText('Udfyld navn, dato og gæster.')
  await expect(form.getByLabel('Navn')).toBeFocused()
  await form.getByLabel('Navn').fill('Nytår')
  await form.getByLabel('Dato').fill('2026-12-31')
  await form.getByLabel('Kl.').selectOption('19:00')
  for (let i = 0; i < 5; i++) await form.getByRole('button', { name: 'Flere gæster' }).click()
  await form.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Fisk og skaldyr' }).click()
  await form.getByLabel('Køkken').selectOption('nordisk')
  await expect(form.getByRole('group', { name: 'Spiser ikke' }).getByRole('button', { name: 'Ingrediens' })).toBeVisible()
  await expect(form.getByRole('group', { name: 'Allergier' }).getByRole('button', { name: 'Nødder', exact: true })).toBeVisible()
  await tall(page, info, 1500)
  await settled()
  await shot(page, info, 'festmenuer-ny-menu')
  for (const course of ['Snacks', 'Mellemret', 'Ost', 'Petit four']) await form.getByRole('button', { name: `Flere: ${course}` }).click()

  await form.getByRole('button', { name: 'Lav menu' }).click()
  await expect(page).toHaveURL(/#festmenuer\/[\w-]+$/)
  const menuId = page.url().split('/').at(-1)!
  await expect(page.getByRole('heading', { level: 1, name: 'Nytår' })).toBeVisible()
  await expect(page.getByText('8 gæster', { exact: false }).first()).toBeVisible()
  for (const label of ['Snacks', 'Forret', 'Mellemret', 'Hovedret', 'Ost', 'Dessert', 'Petit four']) await expect(page.getByRole('region', { name: label })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Ost' }).getByText('Ostebord ·')).toBeVisible()
  const forret = page.getByRole('region', { name: 'Forret' })
  await expect(forret.getByRole('button', { name: 'Jomfruhummer med dildmayo' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Hovedret' }).getByText('Helstegt torsk med sennepssauce')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Dessert' }).getByText('Risalamande med kirsebærsauce')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Mellemret' }).getByText('9 portioner')).toHaveCount(0)
  expect(tables.menu_courses.length).toBe(7)
  await tall(page, info, 2000)
  await settled()
  await shot(page, info, 'festmenuer-menu')

  await forret.getByRole('button', { name: 'Byt' }).click()
  await expect(forret.getByText('Røget laks på rugbrød med peberrod')).toBeVisible()
  await expect(forret.getByRole('button', { name: 'Byt' })).toBeEnabled()
  await settled()
  await shot(page, info, 'festmenuer-byt', forret)

  await tall(page, info, 915)
  if (phone) {
    await page.getByRole('button', { name: 'Forbered' }).click()
    await expect(dialog(page).getByRole('heading', { name: 'Forbered' })).toBeVisible()
  }
  const ahead = phone ? dialog(page) : page.getByRole('complementary', { name: 'Forbered' })
  await expect(ahead.getByRole('heading', { name: /Man 28\. dec/ })).toBeVisible()
  await expect(ahead.getByRole('heading', { name: /Ons 30\. dec/ })).toBeVisible()
  await expect(ahead.getByText('Kog chutneyen, og hæld den på glas.')).toBeVisible()
  await settled()
  await shot(page, info, 'festmenuer-forbered')
  if (phone) await dialog(page).getByRole('button', { name: 'Luk' }).first().click()

  await page.getByRole('button', { name: 'Indkøbsliste' }).click()
  await expect(page).toHaveURL(/#lister\/[\w-]+$/)
  await expect(page.getByRole('heading', { name: 'Køb tor 31. dec' })).toBeVisible()
  const made = tables.shopping_lists.find((l) => l.name === 'Nytår')
  expect(made?.kind).toBe('dagligvarer')
  expect(tables.list_items.filter((i) => i.list_id === made?.id && i.buy_on === '2026-12-31').length).toBeGreaterThan(0)
  await expect(page.getByRole('link', { name: 'Festmenu: Nytår' })).toHaveAttribute('href', `#festmenuer/${menuId}`)
  await tall(page, info, 1500)
  await settled()
  await shot(page, info, 'festmenuer-indkobsliste')
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`#festmenuer/${menuId}$`))
  await expect(page.getByRole('heading', { level: 1, name: 'Nytår' })).toBeVisible()

  await page.getByRole('button', { name: 'Mere' }).click()
  await page.getByRole('menuitem', { name: 'Redigér' }).click()
  const edit = dialog(page)
  await expect(edit.getByRole('heading', { name: 'Redigér menu' })).toBeVisible()
  await expect(edit.getByLabel('Navn')).toHaveValue('Nytår')
  await edit.getByRole('button', { name: 'Flere gæster' }).click()
  await edit.getByRole('button', { name: 'Gem' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('9 gæster').first()).toBeVisible()
  await expect(forret.getByText('Røget laks på rugbrød med peberrod')).toBeVisible()
  expect(tables.menus.find((m) => m.id === menuId)?.people).toBe(9)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Nytår' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Forret' }).getByText('Røget laks på rugbrød med peberrod')).toBeVisible()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('Festmenuer: an error offers Prøv igen, and a failed delete keeps the confirm open with its own message', async ({ page }, info) => {
  const phone = info.project.name.startsWith('phone')
  if (phone) await page.setViewportSize({ width: 412, height: 915 })
  let fail = true
  const { settled, tables } = await boot(page, { tweak: festWorld, hash: '#madplan' }, !phone)
  await page.route(/rest\/v1\/menus\?/, (route) => (fail && route.request().method() === 'GET'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"x"}' })
    : route.fallback()))
  await page.evaluate(() => {
    location.hash = '#festmenuer'
  })
  await expect(page.getByRole('alert')).toContainText('Kunne ikke hente menuerne.')
  fail = false
  await page.getByRole('button', { name: 'Prøv igen' }).click()
  await page.getByRole('link', { name: /Fars 60 år/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Fars 60 år' })).toBeVisible()
  await settled()
  await page.route(/rest\/v1\/menus\?/, (route) => (route.request().method() === 'DELETE'
    ? route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{}' })
    : route.fallback()))
  await page.getByRole('button', { name: 'Mere' }).click()
  await page.getByRole('menuitem', { name: 'Slet' }).click()
  await dialog(page).getByRole('button', { name: 'Slet', exact: true }).click()
  await expect(dialog(page).getByRole('alert')).toHaveText('Kunne ikke slette. Prøv igen.')
  await page.unroute(/rest\/v1\/menus\?/)
  await dialog(page).getByRole('button', { name: 'Slet', exact: true }).click()
  await expect(page).toHaveURL(/#festmenuer$/)
  expect(tables.menus.some((m) => m.id === 'm-fars')).toBe(false)
})
