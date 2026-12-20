import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SUBSTITUTE_SHOTS

const LAKS_NOTE = 'Mildere, lysere og lidt mindre fed; mindre fileter, kortere tid.'
const SHEETS_NOTE = 'Kog få plader ad gangen i rigeligt vand med lidt olie, og læg dem side om side på en smurt plade. Giv lidt mere sauce.'
const PECORINO_NOTE = 'Fåremælk; saltere og skarpere, så smag til med salt.'

function withSubstitutes(w: World) {
  w.rpc.recipe_substitutes = [{ idx: 0, ingredient: 'laks', substitute: 'ørred', name: 'ørred', note: LAKS_NOTE }]
  w.rpc.substitute_options = [
    { ingredient: 'parmesan', substitute: 'pecorino', name: 'pecorino', list_name: 'pecorino', note: PECORINO_NOTE, ratio: null, from_units: null, to_unit: null },
    { ingredient: 'parmesan', substitute: 'grana padano', name: 'grana padano', list_name: 'grana padano', note: 'Mildere og kortere lagret; samme brug.', ratio: null, from_units: null, to_unit: null },
    { ingredient: 'gær', substitute: 'tørgær', name: 'tørgær', list_name: 'tørgær', note: null, ratio: 0.24, from_units: ['g'], to_unit: null },
    { ingredient: 'friske lasagneplader', substitute: 'lasagneplader', name: 'lasagneplader', list_name: 'lasagneplader', note: SHEETS_NOTE, ratio: 0.75, from_units: ['g'], to_unit: null, unit_g: { stk: 42, pakke: 250 }, category: 'grain', ingredient_category: 'chilled' },
  ]
  const first = w.tables.list_items.find((i) => i.list_id === 'l-indkob')!
  w.tables.list_items.push({ ...first, id: 'i-parmesan', name: 'parmesan', key: 'parmesan', category: 'dairy', qty: 100, unit: 'g', position: 0.5 })
  w.tables.list_items.push({ ...first, id: 'i-gaer', name: 'gær', key: 'gær', category: 'dairy', qty: 50, unit: 'g', position: 0.6 })
  w.tables.list_items.push({ ...first, id: 'i-sheets', name: 'friske lasagneplader', key: 'friske lasagneplader', category: 'chilled', qty: 1, unit: 'pakke', position: 0.7 })
}

async function phone(page: Page, info: TestInfo) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
}

async function shot(page: Page, info: TestInfo, name: string, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? '412' : '1280'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('a recipe line offers its substitute and shows the note on tap', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withSubstitutes, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  const swap = sheet.getByRole('button', { name: 'eller ørred' })
  await expect(swap).toBeVisible()
  await expect(sheet.locator('.ing-swap')).toHaveCount(1)
  await expect(sheet.getByText(LAKS_NOTE)).toHaveCount(0)
  await swap.click()
  await expect(swap).toHaveAttribute('aria-expanded', 'true')
  await expect(sheet.getByText(LAKS_NOTE)).toBeVisible()
  await settled()
  await shot(page, info, 'recipe-line', sheet.locator('section.ing'))
  await swap.click()
  await expect(sheet.getByText(LAKS_NOTE)).toHaveCount(0)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

const FISH = [
  ['kuller', 'Lidt fastere kød og mindre flager.'],
  ['kulmule', 'Mild; kødet bliver fastere end torskens.'],
  ['lange', 'Fast, hvidt kød; samme brug som torsk.'],
  ['lyssej', 'Lyst, fast kød og mild smag; god i fiskefrikadeller.'],
  ['mørksej', 'Mørkere og blødere kød med mere smag.'],
  ['hvilling', 'Mild; små, tynde fileter, kortere tid.'],
  ['brosme', 'Fast, hvidt kød; mild smag.'],
] as const
const THYME_NOTE = 'Brug en tredjedel; tilsæt tidligt i retter der simrer.'
const FRESH_NOTE = 'Brug 3 gange så meget.'

function withLines(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  const ingredients = structuredClone(laks.ingredients) as { item: string }[]
  ingredients[0].item = '600 g Torskefilet uden skind'
  ingredients[2].item = '4 stilke frisk timian'
  laks.ingredients = ingredients
  laks.corrections = [{ target: 'line', idx: 0, source: '6 kg torskefilet' }]
  const row = (idx: number, ingredient: string, name: string, note: string | null) => ({ idx, ingredient, substitute: name, name, note })
  w.rpc.recipe_substitutes = [
    ...FISH.map(([name, note]) => row(0, 'torsk', name, note)),
    row(2, 'frisk timian', 'tørret timian', THYME_NOTE),
    row(5, 'creme fraiche', 'skyr', 'Syrligere; koges ikke.'),
    row(5, 'creme fraiche', 'græsk yoghurt', null),
    row(6, 'hvidløg', 'hvidløgspulver', null),
  ]
}

/** The line with the rows around it, so the shot shows how it sits in the list. */
async function lineShot(page: Page, info: TestInfo, name: string, line: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  const section = dialog(page).locator('section.ing')
  if (!info.project.name.startsWith('phone')) return section.screenshot({ path: join(SHOTS, `${name}-pc-${dark}.png`), animations: 'disabled', caret: 'hide' })
  const at = await line.evaluate((tr) => [...tr.parentElement!.children].indexOf(tr))
  const rows = section.locator('tbody > tr')
  const from = (await rows.nth(Math.max(0, at - 1)).boundingBox())!
  const to = (await rows.nth(at + 1).boundingBox())!
  const box = (await section.boundingBox())!
  await page.screenshot({ path: join(SHOTS, `${name}-${dark}.png`), clip: { x: box.x - 12, y: from.y - 8, width: box.width + 24, height: to.y + to.height - from.y + 16 }, animations: 'disabled', caret: 'hide' })
}

test('a line with many substitutes names two, and opens one row per alternative with its note', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withLines, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const sheet = dialog(page)
  const ing = sheet.locator('section.ing')
  const line = (text: string) => ing.locator('tbody > tr').filter({ hasText: text }).first()
  const fish = line('Torskefilet')
  const fishSwap = fish.getByRole('button', { name: 'eller kuller, kulmule, lange, lyssej, mørksej, hvilling, brosme' })
  await expect(fishSwap).toHaveText('eller kuller, kulmule +5')
  await expect(fish.getByRole('button', { name: 'Rettet. Vis kildens tekst' })).toBeVisible()
  await expect(line('timian').getByRole('button', { name: 'eller tørret timian' })).toHaveText('eller tørret timian')
  await expect(line('Creme fraiche').getByRole('button', { name: 'eller skyr, græsk yoghurt' })).toBeVisible()
  await expect(line('Hvidløg').getByRole('button')).toHaveCount(0)
  await expect(line('Hvidløg')).toContainText('eller hvidløgspulver')
  await expect(ing.locator('.ing-swap-list')).toHaveCount(0)
  await settled()
  await ing.scrollIntoViewIfNeeded()
  if (info.project.name.startsWith('phone')) await lineShot(page, info, 'final-closed-five', fish)

  await fishSwap.click()
  await fish.getByRole('button', { name: 'Rettet. Vis kildens tekst' }).click()
  await expect(fishSwap).toHaveAttribute('aria-expanded', 'true')
  await expect(fishSwap).toHaveText('eller')
  const rows = fish.locator('.ing-swap-list li')
  await expect(rows).toHaveText(FISH.map(([name, note]) => `${name[0].toUpperCase()}${name.slice(1)} ${note}`))
  await expect(fish).toContainText('Kilden: 6 kg torskefilet')
  await lineShot(page, info, 'final-open-five', fish)
  await sheetShot(page, info, 'family-fish', fish)

  await line('timian').getByRole('button', { name: 'eller tørret timian' }).click()
  await expect(sheet.getByText(THYME_NOTE)).toBeVisible()
  await expect(rows).toHaveCount(0)
  await line('Creme fraiche').getByRole('button', { name: 'eller skyr, græsk yoghurt' }).click()
  await expect(line('Creme fraiche').locator('.ing-swap-list li')).toHaveText(['Skyr Syrligere; koges ikke.', 'Græsk yoghurt'])

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

function withDriedHerb(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  const ingredients = structuredClone(laks.ingredients) as { item: string }[]
  ingredients[2].item = '2 tsk tørret dild'
  laks.ingredients = ingredients
  w.rpc.recipe_substitutes = [
    { idx: 0, ingredient: 'laks', substitute: 'ørred', name: 'ørred', note: 'Mildere, lysere og lidt mindre fed; mindre fileter, kortere tid.' },
    { idx: 0, ingredient: 'laks', substitute: 'havørred', name: 'havørred', note: 'Vild ørred; mildere end laks.' },
    { idx: 2, ingredient: 'tørret dild', substitute: 'dild', name: 'dild', note: FRESH_NOTE },
  ]
}

/** The whole phone screen with the line in view. */
async function sheetShot(page: Page, info: TestInfo, name: string, line: Locator) {
  if (!SHOTS || !info.project.name.startsWith('phone')) return
  mkdirSync(SHOTS, { recursive: true })
  await line.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${name}-412-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

test('a dried herb offers the fresh herb, and a family adds its other members', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withDriedHerb, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const ing = dialog(page).locator('section.ing')
  const line = (text: string) => ing.locator('tbody > tr').filter({ hasText: text }).first()
  await expect(line('laksefilet').getByRole('button', { name: 'eller ørred, havørred' })).toBeVisible()
  const herb = line('tørret dild')
  const swap = herb.getByRole('button', { name: 'eller dild' })
  await swap.click()
  await expect(herb.locator('.ing-swap-list li')).toHaveText([`Dild ${FRESH_NOTE}`])
  await settled()
  await sheetShot(page, info, 'family-herb', herb)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

/** Ratatouille-tærte (spisbedre.dk) as stored, with the substitutes recipe_substitutes returns for it. */
const RATATOUILLE = [
  ['1 stk. løg', 'Tomatsauce'], ['2 fed hvidløg', 'Tomatsauce'], ['1 spsk. olivenolie til stegning', 'Tomatsauce'],
  ['1 dåse hakkede tomater', 'Tomatsauce'], ['140 g koncentreret tomatpuré', 'Tomatsauce'],
  ['0,5 spsk. frisk eller tørret timian', 'Tomatsauce'], ['0,5 tsk. frisk eller tørret rosmarin', 'Tomatsauce'],
  ['salt og peber', 'Tomatsauce'], ['250 g havregryn', 'Tærtebund'], ['1 tsk. salt', 'Tærtebund'],
  ['1 tsk. bagepulver', 'Tærtebund'], ['1 stk. æg', 'Tærtebund'], ['1 stk. æggehvider', 'Tærtebund'],
  ['0,5 dl olivenolie', 'Tærtebund'], ['0,5 dl vand', 'Tærtebund'], ['1 stk. æggeblommer til pensling', 'Tærtebund'],
  ['1 stk. squash', 'Fyld'], ['1 stk. auberginer', 'Fyld'], ['1 stk. rød peberfrugter', 'Fyld'], ['1 spsk. olivenolie', 'Fyld'],
  ['salt og peber', 'Fyld'], ['1 håndfuld frisk timian', 'Til servering'], ['0,5 dl havregryn', 'Til servering'],
] as const

function withOwnOption(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  laks.ingredients = RATATOUILLE.map(([item, group]) => ({ item, group, unit: null, quantity: null }))
  w.rpc.recipe_substitutes = [{ idx: 21, ingredient: 'frisk timian', substitute: 'timian', name: 'tørret timian', note: THYME_NOTE }]
}

test('a line that already offers the dried herb gets no alternative row', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withOwnOption, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const ing = dialog(page).locator('section.ing')
  const line = (text: string) => ing.locator('tbody > tr').filter({ hasText: text }).first()
  await expect(line('frisk eller tørret timian').locator('.ing-swap')).toHaveCount(0)
  await expect(line('frisk eller tørret rosmarin').locator('.ing-swap')).toHaveCount(0)
  await expect(line('håndfuld').getByRole('button', { name: 'eller tørret timian' })).toBeVisible()
  await expect(ing.locator('.ing-swap')).toHaveCount(1)
  await settled()
  await sheetShot(page, info, 'own-option', line('frisk eller tørret rosmarin'))

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a list line with a substitute is marked, and Ret vare swaps it and back', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withSubstitutes, hash: '#lister/l-indkob' }, false)
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) })
  await expect(row('parmesan').getByRole('img', { name: 'Kan erstattes' })).toBeVisible()
  await expect(row('Mælk').getByRole('img', { name: 'Kan erstattes' })).toHaveCount(0)
  await expect(page.locator('.row-swap')).toHaveCount(3)
  await shot(page, info, 'list-mark')

  await row('parmesan').locator('.item-text').click()
  const sheet = dialog(page)
  await expect(sheet.getByText('Kan erstattes med')).toBeVisible()
  await expect(sheet.getByText(PECORINO_NOTE)).toBeVisible()
  await shot(page, info, 'ret-vare')
  await sheet.getByRole('button', { name: 'Byt til pecorino' }).click()
  await expect(page.getByText('Køber 100 g pecorino.')).toBeVisible()
  await expect(row('pecorino')).toContainText('100 g')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-parmesan')?.merged_into_key).toBe('pecorino')

  await row('pecorino').locator('.item-text').click()
  await expect(dialog(page).getByRole('button', { name: 'Byt til parmesan' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Byt til pecorino' })).toHaveCount(0)
  await dialog(page).getByRole('button', { name: 'Byt til parmesan' }).click()
  await expect(row('parmesan')).toBeVisible()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-parmesan')?.merged_into_key).toBeNull()
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a swap with a sourced amount buys the substitute amount', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withSubstitutes, hash: '#lister/l-indkob' }, false)
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) })
  await row('gær').locator('.item-text').click()
  await dialog(page).getByRole('button', { name: 'Byt til tørgær' }).click()
  await expect(page.getByText('Køber 12 g tørgær.')).toBeVisible()
  await expect(row('tørgær')).toContainText('12 g')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-gaer')?.qty).toBe(50)
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a pack swaps through its weight into the substitute and its section', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withSubstitutes, hash: '#lister/l-indkob' }, false)
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name, exact: true }) })
  const section = (name: string) => page.locator('section').filter({ has: row(name) }).first()
  await expect(section('friske lasagneplader')).toContainText('Køl')
  await row('friske lasagneplader').locator('.item-text').click()
  await expect(dialog(page).getByText(SHEETS_NOTE)).toBeVisible()
  await settled()
  await shot(page, info, 'pack-ret-vare')
  await dialog(page).getByRole('button', { name: 'Byt til lasagneplader' }).click()
  await expect(page.getByText('Køber 190 g lasagneplader.')).toBeVisible()
  await expect(row('lasagneplader')).toContainText('190 g')
  await expect(section('lasagneplader')).toContainText('Kolonial')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-sheets')?.category).toBe('grain')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-sheets')?.qty).toBe(1)
  await settled()
  await shot(page, info, 'pack-swap')
  await shot(page, info, 'pack-swap-row', row('lasagneplader'))

  await row('lasagneplader').locator('.item-text').click()
  await dialog(page).getByRole('button', { name: 'Byt til friske lasagneplader' }).click()
  await expect(section('friske lasagneplader')).toContainText('Køl')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'i-sheets')?.category).toBe('chilled')

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
