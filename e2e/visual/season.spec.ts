import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SEASON_SHOTS

const recipe = (id: string, name: string, over: Row = {}): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 25, passive_minutes: null, tags: [], dish_type: [],
  needs_side: false, is_vegetarian: true, is_vegan: false, is_pescetarian: false, main_protein: 'plant', proteins: [], heroes: [],
  season_hits: [], rating: null, meal_type: 'main', pre_prep_minutes: null, hidden: false, hidden_reason: null, pairing: null, off_season: null,
  image_url: null, ...over,
})
const MORE = [
  recipe('graeskarsuppe', 'Græskarsuppe med ingefær', { passive_minutes: 30, heroes: ['græskar'], season_hits: ['græskar'] }),
  recipe('pastinaksuppe', 'Pastinaksuppe med hasselnødder', { passive_minutes: 25, heroes: ['pastinak'], season_hits: ['pastinak'] }),
]

const row = (month: number, category: string, fresh: boolean, imported = false) => (name: string) => ({ month, name, fresh, category, varieties: [], members: [name], imported })
const year: Record<number, Row[]> = {
  12: [
    ...['endivie', 'feldsalat', 'grønkål', 'jordskok', 'julesalat', 'palmekål', 'pastinak', 'peberrod', 'persillerod', 'rosenkål', 'savojkål', 'skorzonerrødder'].map(row(12, 'vegetable', true)),
    ...['græskar', 'hvidkål', 'kartoffel', 'kinakål', 'knoldselleri', 'rødbede', 'rødkål', 'ræddike'].map(row(12, 'vegetable', false)),
    ...['appelsin', 'bergamotte', 'blodappelsin', 'clementin', 'granatæble', 'kaki', 'mandarin', 'pomelo', 'tranebær'].map(row(12, 'fruit', true, true)),
    ...['pære', 'æble'].map(row(12, 'fruit', false)),
    ...['blåmuslinger', 'sej', 'sild', 'skrubbe', 'torsk', 'østers'].map(row(12, 'fish', true)),
    ...['dådyr', 'fasan', 'gråand', 'hjort', 'vildsvin'].map(row(12, 'meat', true)),
  ],
  1: [
    ...['endivie', 'feldsalat', 'grønkål', 'jordskok', 'julesalat', 'palmekål', 'pastinak', 'peberrod', 'persillerod', 'rosenkål', 'skorzonerrod'].map(row(1, 'vegetable', true)),
    ...['hvidkål', 'kartoffel', 'knoldselleri', 'rødbede', 'rødkål'].map(row(1, 'vegetable', false)),
    ...['æble'].map(row(1, 'fruit', false)),
    ...['blåmuslinger', 'sej', 'torsk', 'østers'].map(row(1, 'fish', true)),
    ...['dådyr', 'fasan', 'vildsvin'].map(row(1, 'meat', true)),
  ],
}

function world(w: World, asked: number[]) {
  const all = [...RECIPES, ...MORE]
  w.rpc.plan_candidates = all
  w.rpc.recipe_cards = (args: Row) => all.filter((r) => (args.p_ids as string[]).includes(r.id as string))
  w.rpc.in_season_now = year[12]
  w.rpc.in_season = (args: Row) => {
    asked.push(Number(args.p_month))
    return year[Number(args.p_month)] ?? []
  }
}

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  if (!info.project.use.hasTouch) await page.mouse.move(0, 0)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.use.hasTouch ? '412' : '1280'
  await page.screenshot({ path: join(SHOTS, `${name}-${size}-${info.project.use.colorScheme}.png`), animations: 'disabled', caret: 'hide' })
}

async function openPlan(page: Page, info: TestInfo) {
  if (info.project.use.hasTouch) await page.setViewportSize({ width: 412, height: 915 })
  const hits: Record<string, string[]> = { frikadeller: ['rødkål'], 'chili-sin-carne': ['æble'] }
  const tweak = (w: World) => {
    const cards = w.rpc.recipe_cards as (args: Row) => Row[]
    w.rpc.recipe_cards = (args: Row) => cards(args).map((r) => ({ ...r, season_hits: hits[r.id as string] ?? r.season_hits }))
    w.rpc.in_season_now = year[12]
  }
  const { errors } = await boot(page, { hash: '#madplan/p-uge51', tweak }, !info.project.use.hasTouch)
  const line = page.locator('.season-line')
  await expect(line).toBeVisible()
  return { errors, line }
}

async function open(page: Page, info: TestInfo, asked: number[] = []) {
  if (info.project.use.hasTouch) await page.setViewportSize({ width: 412, height: 915 })
  const { errors } = await boot(page, { hash: '#opskrifter', tweak: (w) => world(w, asked) }, !info.project.use.hasTouch)
  await recipesTab(page, 'Forslag')
  const shelf = page.locator('.shelf', { has: page.getByRole('heading', { name: 'I sæson', exact: true }) })
  await expect(shelf).toBeVisible()
  return { errors, shelf, pill: shelf.getByRole('button', { name: 'Sæsonvarer' }) }
}

const sheet = (page: Page) => dialog(page)

test('the Sæsonvarer pill sits centred on the I sæson heading and names no produce', async ({ page }, info) => {
  const { shelf, pill } = await open(page, info)
  await expect(pill).toBeVisible()
  await expect(shelf.locator('.shelf-note')).toHaveCount(0)
  const title = (await shelf.locator('.shelf-title').boundingBox())!
  const box = (await pill.boundingBox())!
  expect(Math.abs((title.y + title.height / 2) - (box.y + box.height / 2))).toBeLessThanOrEqual(1)
  expect(box.height).toBeGreaterThanOrEqual(40)
  await shelf.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 140))
  await shot(page, info, '1-forslag')
})

test('the season list shows the whole month in one list, imported produce marked, stored crops last, and picking one shows its recipes', async ({ page }, info) => {
  const { pill, errors } = await open(page, info)
  await pill.click()
  const s = sheet(page)
  await expect(s).toHaveAccessibleName('I sæson i december')
  await expect(s.getByRole('heading', { name: 'December', exact: true })).toBeVisible()
  await expect(s.locator('.seg')).toHaveCount(0)
  await expect(s.getByRole('heading', { level: 3 })).toHaveText(['Grønt', 'Frugt', 'Fisk og skaldyr', 'Kød og vildt'])
  const fruit = s.locator('.season-kind', { has: page.getByRole('heading', { name: 'Frugt', exact: true }) })
  await expect(fruit.locator('.season-sub')).toHaveCount(0)
  await expect(fruit.getByRole('button', { name: 'Clementin, importeret', exact: true })).toHaveText('Clementinimporteret')
  await expect(fruit.locator('.season-item').first()).toHaveAccessibleName('Appelsin, importeret')
  await expect(fruit.locator('.season-item').last()).toHaveAccessibleName('Æble, fra lager')
  await expect(fruit.getByRole('button', { name: 'Æble, fra lager', exact: true })).toBeVisible()
  await expect(fruit.getByRole('button', { name: 'Æble, fra lager', exact: true })).toHaveText('Æble · lager')
  const greens = s.locator('.season-kind').first().locator('.season-item')
  await expect(greens.first()).toHaveText('Endivie')
  await expect(greens.last()).toHaveAccessibleName('Rødkål, fra lager')
  const long = s.locator('.season-item', { hasText: 'Skorzonerrødder' }).locator('span')
  expect(await long.evaluate((el) => el.scrollWidth <= el.clientWidth), 'a long name is not cut').toBe(true)
  for (const b of await s.locator('.season-item').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(36)
  if (info.project.use.hasTouch) {
    for (const b of await s.locator('.season-item').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await shot(page, info, '2-sheet')
    const scroller = s.locator('.sheet-scroll')
    await scroller.evaluate((el) => el.scrollTo(0, 600))
    const close = (await s.getByRole('button', { name: 'Luk' }).boundingBox())!
    const box = (await s.boundingBox())!
    expect(close.y, 'the X stays whole under the pinned month').toBeGreaterThanOrEqual(box.y + 6)
    await shot(page, info, '3-sheet-scrolled')
    await scroller.evaluate((el) => el.scrollTo(0, 0))
  } else {
    const tops = await s.locator('.season-kind').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(new Set(tops).size, 'the kinds stand side by side').toBe(1)
    await shot(page, info, '2-sheet-columns')
  }
  await s.locator('.season-item', { hasText: 'Grønkål' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Alle', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: /^Fjern grønkål$/i })).toBeVisible()
  expect(errors).toEqual([])
})

test('the list steps to other months, back to this one, and an item there still shows its recipes', async ({ page }, info) => {
  const asked: number[] = []
  const { pill, errors } = await open(page, info, asked)
  await pill.click()
  await sheet(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const height = (await sheet(page).boundingBox())!.height
  await sheet(page).getByRole('button', { name: 'Vis januar' }).click()
  await expect(sheet(page).getByRole('heading', { name: 'Januar', exact: true })).toBeVisible()
  await expect(sheet(page).locator('.season-item', { hasText: 'Rosenkål' })).toBeVisible()
  await expect(sheet(page).locator('.season-item', { hasText: 'Savojkål' })).toHaveCount(0)
  if (info.project.use.hasTouch) expect((await sheet(page).boundingBox())!.height, 'the sheet keeps its height across months on a phone').toBe(height)
  else {
    const scroller = sheet(page).locator('.sheet-scroll')
    expect(await scroller.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'on desktop the sheet fits its content').toBe(true)
    expect(height, 'December is taller than January on desktop').toBeGreaterThan((await sheet(page).boundingBox())!.height)
  }
  expect(asked).toEqual([1])
  await shot(page, info, info.project.use.hasTouch ? '5-sheet-januar' : '3-sheet-januar')
  const back = sheet(page).getByRole('button', { name: 'Til december' })
  await back.click()
  await expect(sheet(page).getByRole('heading', { name: 'December', exact: true })).toBeVisible()
  await expect(back).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Vis november' }).click()
  await expect(sheet(page).getByRole('heading', { name: 'November', exact: true })).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Vis december' }).click()
  await expect(sheet(page).getByRole('heading', { name: 'December', exact: true })).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Vis januar' }).click()
  await sheet(page).locator('.season-item', { hasText: 'Rosenkål' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: /^Fjern rosenkål$/i })).toBeVisible()
  expect(asked).toEqual([1, 11])
  expect(errors).toEqual([])
})

test('the plan line opens the same season list, on this month with its steps', async ({ page }, info) => {
  const { line, errors } = await openPlan(page, info)
  await expect(line.locator('p')).toHaveText(/^I sæson i planen: /)
  const link = line.getByRole('button', { name: 'Se alt i sæson' })
  await expect(link).toHaveAttribute('aria-haspopup', 'dialog')
  await expect(link.locator('svg')).toHaveCount(0)
  await expect(line.locator('.season-kind')).toHaveCount(0)
  await line.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await shot(page, info, '6-plan-line')
  await link.click()
  await expect(sheet(page)).toHaveAccessibleName('I sæson i december')
  await expect(sheet(page).getByRole('heading', { name: 'December', exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Vis januar' })).toBeVisible()
  await shot(page, info, '7-plan-sheet')
  await sheet(page).getByRole('button', { name: 'Luk' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(link).toBeFocused()
  await link.click()
  await sheet(page).locator('.season-item', { hasText: 'Grønkål' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Valgte filtre' }).getByRole('button', { name: /^Fjern grønkål$/i })).toBeVisible()
  expect(errors).toEqual([])
})

test('picking from the season list clears the search and every filter, then filters on that one ingredient', async ({ page }, info) => {
  const wide = !info.project.use.hasTouch
  const { errors } = await boot(page, { hash: '#opskrifter', tweak: (w) => world(w, []) }, wide)
  await page.getByRole('searchbox').fill('suppe')
  const filters = wide ? page.getByRole('complementary', { name: 'Filtre' }) : (await page.locator('.filter-btn').click(), dialog(page))
  await filters.getByLabel('Kost', { exact: true }).selectOption('vegetar')
  await filters.getByLabel('Tid', { exact: true }).selectOption('30')
  await filters.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Tilbehør', exact: true }).click()
  if (!wide) await filters.getByRole('button', { name: /^Vis / }).click()
  const chosen = page.getByRole('list', { name: 'Valgte filtre' })
  await expect(chosen.getByRole('button', { name: /^Fjern / })).toHaveCount(3)

  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await dialog(page).getByRole('button', { name: 'Sæsonvarer' }).click()
  await dialog(page).locator('.season-item', { hasText: 'Grønkål' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(chosen.getByRole('button', { name: /^Fjern / })).toHaveText([/grønkål/i])
  await expect(page.getByRole('searchbox')).toHaveValue('')
  expect(errors).toEqual([])
})
