import type { Page } from '@playwright/test'
import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { DISHES, dish, goTab, listLines, makeReadyPlan, planDates, reviewItems, row, stageItems, settle, shortDay, weekday, synced } from './listFlow'
import { observe } from './observe'

test.describe.configure({ mode: 'serial' })
test.beforeAll(wipe)
test.afterEach(async ({ page }) => {
  if (page.url().startsWith('http')) await synced(page)
})

// Staples among the three dishes' ingredients; salt and pepper appear as "salt & peber", which the grocery lines turn into Salt only.
const STAPLES = ['Hvedemel', 'Olivenolie', 'Salt', 'Smør']
const title = (page: Page) => page.getByRole('heading', { level: 1 })
const stage = (page: Page) => page.locator('.have-head h2')
const progress = (page: Page) => page.locator('.have-progress')
const toListCount = (page: Page) => page.locator('.have-count')
const item = (page: Page, name: string) => page.getByRole('button').filter({ has: page.getByText(name, { exact: true }) }).and(page.locator('.have-item'))
const next = (page: Page) => page.getByRole('button', { name: /^Næste: / })
const finish = (page: Page) => page.getByRole('button', { name: /^Tilføj \d+ til listen$|^Færdig$/ })

let dates: string[] = []
let pending = 0
let firstCount = 0

async function openReview(page: Page) {
  await goTab(page, 'Lister')
  await expect(title(page)).toHaveText('Indkøb')
  await page.getByRole('button', { name: 'Se dem' }).click()
  await expect(stage(page)).toHaveText('Fra fryseren')
}

async function countOf(page: Page) {
  return Number((await toListCount(page).textContent())!.match(/^(\d+) kommer på listen$/)![1])
}

test('D1: a ready plan announces its groceries on Indkøb', async ({ page, openApp, shot }) => {
  test.setTimeout(120_000)
  await openApp()
  await makeReadyPlan(page)
  dates = await planDates(page)
  expect(dates).toHaveLength(3)
  await shot('madplanen er klar')
  await goTab(page, 'Lister')
  await expect(title(page)).toHaveText('Indkøb')
  const notice = page.getByRole('status').filter({ hasText: /nye varer fra madplanen/ })
  await expect(notice).toBeVisible({ timeout: 20_000 })
  await expect(notice.getByRole('button', { name: 'Se dem' })).toBeVisible()
  const shown = async () => Number((await notice.textContent())!.match(/(\d+) nye varer/)![1])
  await settle(page)
  await page.waitForTimeout(3_000)
  firstCount = await shown()
  // Opening the app again feeds the list from freshly loaded grocery lines.
  await openApp()
  await goTab(page, 'Lister')
  await expect(notice).toBeVisible({ timeout: 20_000 })
  await settle(page)
  await page.waitForTimeout(3_000)
  pending = await shown()
  observe('pending count', [{ rightAfterReady: firstCount, afterReopen: pending }])
  expect(pending).toBeGreaterThan(30)
  await expect(page.getByText('Listen er tom.')).toBeVisible()
  await shot('nye varer fra madplanen')

  await page.getByRole('button', { name: 'Alle lister' }).click()
  await expect(title(page)).toHaveText('Lister')
  await expect(page.getByRole('status').filter({ hasText: `${pending} nye varer fra madplanen` })).toBeVisible()
  await expect(page.getByRole('link', { name: /Indkøb/ })).toContainText(`${pending} nye`)
  await shot('oversigt med nye varer')
})

test('D1: the count shown right after "Madplanen er klar" is the one the review ends up with', async () => {
  test.fail(true, 'App bug: the plan feed first writes grocery lines from an older version of the plan; they are only taken back when the app is opened again.')
  expect(firstCount).toBe(pending)
})

test('D2/D4: stages in kitchen order, staples already ticked', async ({ page, openApp, shot }) => {
  await openApp()
  await openReview(page)
  const steps = page.getByRole('list', { name: 'Trin' }).getByRole('listitem')
  await expect(steps).toHaveText(['Fryser', 'Friske', 'Holdbare'])
  await expect(steps.nth(0)).toHaveAttribute('aria-current', 'step')

  const all: Awaited<ReturnType<typeof reviewItems>> = []
  const freezer = await stageItems(page)
  all.push(...freezer)
  expect(freezer.map((i) => i.name)).toEqual(['Hakket oksekød', 'Laks'])
  expect(freezer.every((i) => !i.had)).toBe(true)
  await expect(item(page, 'Hakket oksekød')).toContainText(`450 g · ${weekday(dates[0])}`)
  await expect(item(page, 'Laks')).toContainText(`300 g · ${weekday(dates[2])}`)
  await expect(progress(page)).toHaveText('0 af 2 har I')
  await expect(page.getByText('Tryk på det, I har. Kød og fisk huskes at tø op.')).toBeVisible()
  await shot('fra fryseren')

  await next(page).click()
  await expect(stage(page)).toHaveText('Friske varer')
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  const fresh = await stageItems(page)
  all.push(...fresh)
  expect([...new Set(fresh.map((i) => i.group))]).toEqual(expect.arrayContaining(['Grønt', 'Mejeri og æg']))
  for (const name of ['Gulerødder', 'Løg', 'Avocado', 'Mælk', 'Creme fraiche', 'Mozzarella']) expect(fresh.map((i) => i.name)).toContain(name)
  await expect(item(page, 'Smør')).toHaveAttribute('aria-pressed', 'true')
  await expect(item(page, 'Gulerødder')).toHaveAttribute('aria-pressed', 'false')
  await expect(progress(page)).toHaveText(`1 af ${fresh.length} har I`)
  await shot('friske varer', { fullPage: true })

  await next(page).click()
  await expect(stage(page)).toHaveText('Holdbare varer')
  const pantry = await stageItems(page)
  all.push(...pantry)
  for (const name of ['Ris', 'Rigatoni', 'Kidneybønner', 'Flåede tomater', 'Farin']) expect(pantry.map((i) => i.name)).toContain(name)
  for (const name of ['Hvedemel', 'Olivenolie', 'Salt']) await expect(item(page, name)).toHaveAttribute('aria-pressed', 'true')
  await expect(progress(page)).toHaveText(`3 af ${pantry.length} har I`)
  await expect(finish(page)).toHaveText(`Tilføj ${all.length - STAPLES.length} til listen`)
  await expect(toListCount(page)).toHaveText(`${all.length - STAPLES.length} kommer på listen`)
  await shot('holdbare varer', { fullPage: true })

  expect(all.length).toBe(pending)
  expect(all.filter((i) => i.had).map((i) => i.name).sort()).toEqual(STAPLES)
  const names = all.map((i) => i.name)
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
  observe('review stages', all)
})

test('D7: Tilbage goes a step back, and out of the review from the first step', async ({ page, openApp, shot }) => {
  await openApp()
  await openReview(page)
  await next(page).click()
  await next(page).click()
  await expect(stage(page)).toHaveText('Holdbare varer')
  await page.getByRole('button', { name: 'Tilbage' }).click()
  await expect(stage(page)).toHaveText('Friske varer')
  await page.getByRole('button', { name: 'Tilbage' }).click()
  await expect(stage(page)).toHaveText('Fra fryseren')
  await page.getByRole('button', { name: 'Tilbage' }).click()
  await expect(stage(page)).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: `${pending} nye varer fra madplanen` })).toBeVisible()
  await shot('ude af gennemgangen')
})

test('D3: tapping marks had, Har alt and Ryd do the whole step', async ({ page, openApp, shot }) => {
  await openApp()
  await openReview(page)
  await next(page).click()
  await expect(stage(page)).toHaveText('Friske varer')
  const before = await countOf(page)
  const total = (await stageItems(page)).length

  await item(page, 'Gulerødder').click()
  await expect(item(page, 'Gulerødder')).toHaveAttribute('aria-pressed', 'true')
  await expect(progress(page)).toHaveText(`2 af ${total} har I`)
  await expect(toListCount(page)).toHaveText(`${before - 1} kommer på listen`)
  await shot('gulerødder har vi')
  await item(page, 'Gulerødder').click()
  await expect(item(page, 'Gulerødder')).toHaveAttribute('aria-pressed', 'false')
  await expect(toListCount(page)).toHaveText(`${before} kommer på listen`)

  await page.getByRole('button', { name: 'Har alt' }).click()
  await expect(progress(page)).toHaveText(`${total} af ${total} har I`)
  await expect(toListCount(page)).toHaveText(`${before - (total - 1)} kommer på listen`)
  await shot('har alt')
  await page.getByRole('button', { name: 'Ryd' }).click()
  await expect(progress(page)).toHaveText(`0 af ${total} har I`)
  await expect(page.getByRole('button', { name: 'Har alt' })).toBeVisible()
  await item(page, 'Smør').click()
  await expect(progress(page)).toHaveText(`1 af ${total} har I`)

  // Marks are saved as they are made: leaving and coming back keeps them.
  await item(page, 'Mozzarella').click()
  await openApp()
  await openReview(page)
  await next(page).click()
  await expect(item(page, 'Mozzarella')).toHaveAttribute('aria-pressed', 'true')
  await expect(item(page, 'Smør')).toHaveAttribute('aria-pressed', 'true')
})

test('D5/D6: meat from the freezer is marked for thawing; the finish screen sums up', async ({ page, openApp, shot }) => {
  const saves: unknown[] = []
  page.on('response', async (r) => {
    if (r.request().method() === 'PATCH' && r.url().includes('/rest/v1/plans')) saves.push({ status: r.status(), sent: r.request().postData(), body: await r.text().catch(() => '') })
  })
  // A slow connection: the plan's grocery lines arrive a few seconds after the review opens.
  await page.route('**/rest/v1/rpc/grocery_items*', async (route) => {
    await new Promise((done) => setTimeout(done, 6_000))
    await route.continue().catch(() => {})
  })
  const groceryLoaded = page.waitForResponse((r) => r.url().includes('/rpc/grocery_items'), { timeout: 30_000 })
  await openApp()
  await openReview(page)
  await item(page, 'Hakket oksekød').click()
  await expect(item(page, 'Hakket oksekød')).toHaveAttribute('aria-pressed', 'true')
  await expect(progress(page)).toHaveText('1 af 2 har I')
  await shot('hakket oksekød fra fryseren')
  await next(page).click()
  await next(page).click()
  const toList = await countOf(page)
  await groceryLoaded
  await settle(page)
  await finish(page).click()

  const done = page.locator('.have-finish')
  await expect(done.getByRole('heading', { name: 'Listen er klar' })).toBeVisible()
  await expect(done).toContainText(`${toList} på listen`)
  await expect(done).toContainText(`${pending - toList} havde I`)
  await expect(done).toContainText('Tø hakket oksekød op aftenen før')
  await shot('listen er klar')
  await done.getByRole('button', { name: 'Færdig' }).click()

  await expect(page.getByText(/nye varer fra madplanen/)).toHaveCount(0)
  const lines = await listLines(page)
  observe('Indkøb after review', lines)
  await shot('indkøb efter gennemgang', { fullPage: true })
  expect(lines.length).toBe(toList)
  for (const had of [...STAPLES, 'Hakket oksekød', 'Mozzarella']) await expect(row(page, had)).toHaveCount(0)
  await expect(row(page, 'Laks')).toContainText('300 g')
  await expect(row(page, 'Gulerødder')).toBeVisible()
  await settle(page)
  observe('freezer saves from the review', saves)
})

test('D5: the freezer choice made in the review shows on the plan', async ({ page, openApp, shot }) => {
  test.fail(true, 'App bug: meat ticked in "Fra fryseren" before the plan\'s grocery lines have loaded is never saved to the plan, though the finish screen still says to thaw it.')
  await openApp()
  await goTab(page, 'Madplan')
  const line = page.getByRole('region', { name: 'Fra fryseren' }).getByRole('button')
  await expect(line).toBeVisible()
  await shot('fra fryseren efter gennemgang')
  await expect(line).toContainText(/Fra fryseren: hakket oksekød/i)
})

test('E12: plan lines name their days and dishes; amounts merge across dishes for two people', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Lister')
  await expect(row(page, 'Laks')).toBeVisible()
  const lines = await listLines(page)
  const plan = lines.filter((l) => !l.checked)
  const orphans = plan.filter((l) => !/^\w{3} \d+\./.test(l.sub))
  expect(orphans, 'every plan line names the dinner it is for').toEqual([])

  const carrots = lines.find((l) => l.name === 'Gulerødder')!
  // 1 stk (bolognese) + 4 stk (laks), both for 4, halved for 2 and rounded up.
  expect(carrots.amount).toBe('3 stk')
  expect(carrots.sub).toBe(`${shortDay(dates[1])} og ${shortDay(dates[2])}: ${DISHES[1]}, ${DISHES[2]}`)
  const milk = lines.find((l) => l.name === 'Mælk')!
  expect(milk.amount).toBe('2½ dl')
  expect(milk.sub).toBe(`${shortDay(dates[1])}: ${DISHES[1]}`)
  expect(lines.find((l) => l.name === 'Ris')?.amount).toBe('150 g')
  expect(lines.find((l) => l.name === 'Laks')?.sub).toBe(`${shortDay(dates[2])}: ${DISHES[2]}`)

  // An own item of the same kind joins the plan's line instead of making a second one.
  const wide = (page.viewportSize()?.width ?? 0) >= 900
  if (wide) {
    const field = page.getByRole('textbox', { name: 'Tilføj til Indkøb' })
    await field.click()
    await field.fill('2 gulerødder')
    await field.press('Enter')
    await field.press('Escape')
  } else {
    await page.getByRole('button', { name: 'Tilføj', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Tilføj til Indkøb' })
    await sheet.getByRole('textbox', { name: 'Tilføj' }).fill('2 gulerødder')
    await sheet.getByRole('textbox', { name: 'Tilføj' }).press('Enter')
    await sheet.getByRole('button', { name: 'Færdig' }).click()
  }
  await expect(row(page, 'Gulerødder')).toHaveCount(1)
  await expect(row(page, 'Gulerødder')).toContainText('(dig)')
  await expect(row(page, 'Gulerødder')).toContainText(`(${shortDay(dates[1])} og ${shortDay(dates[2])}: ${DISHES[1]}, ${DISHES[2]})`)
  await shot('gulerødder samlet')
  observe('Indkøb with own carrots', await listLines(page))
})

test('E12: an own count of carrots adds up with the plan\'s carrots', async ({ page, openApp }) => {
  test.fail(true, 'App bug: "2 gulerødder" typed by hand and the plan\'s "3 stk" show as "2 + 3 stk" instead of 5 stk.')
  await openApp()
  await goTab(page, 'Lister')
  await expect(row(page, 'Gulerødder').locator('.row-qty')).toHaveText('5 stk', { timeout: 5_000 })
})

test('E11: Gruppér efter Opskrift shows the dishes in day order; Ingen gruppering one list', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Lister')
  const regroup = async (to: string) => {
    await page.getByRole('button', { name: 'Alle lister' }).click()
    await page.getByRole('button', { name: 'Ret Indkøb' }).click()
    const sheet = page.getByRole('dialog', { name: 'Ret listen' })
    await sheet.getByRole('group', { name: 'Gruppér efter' }).getByRole('button', { name: to }).click()
    await sheet.getByRole('button', { name: 'Gem', exact: true }).click()
    await page.getByRole('link', { name: /Indkøb/ }).click()
    await expect(title(page)).toHaveText('Indkøb')
  }
  await regroup('Opskrift')
  const heads = page.locator('.section-card:not(.bought) h2 > span:first-child')
  const shown = await heads.allTextContents()
  observe('Opskrift sections', shown)
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1)
  expect(shown.slice(0, 3)).toEqual(DISHES.map((d, i) => `${cap(shortDay(dates[i]))}: ${d}`))
  await shot('grupperet efter opskrift', { fullPage: true })

  await regroup('Ingen gruppering')
  await expect(page.locator('.section-card:not(.bought) h2')).toHaveCount(0)
  await shot('ingen gruppering', { fullPage: true })

  await regroup('Varegruppe')
  await expect(page.getByRole('heading', { name: /^Frugt og grønt/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Kød og fisk/ })).toBeVisible()
})

test('D5: Fra fryseren on the plan: tick laks, Færdig, no error, the choice persists', async ({ page, openApp, shot }) => {
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await openApp()
  await goTab(page, 'Madplan')
  const line = page.getByRole('region', { name: 'Fra fryseren' }).getByRole('button')
  await expect(line).toBeVisible()
  await shot('fra fryseren linje')

  await line.click()
  const sheet = page.getByRole('dialog', { name: 'Fra fryseren' })
  await expect(sheet.getByRole('checkbox', { name: 'Laks' })).not.toBeChecked()
  await sheet.getByRole('checkbox', { name: 'Hakket oksekød' }).check()
  await sheet.getByRole('checkbox', { name: 'Laks' }).check()
  await shot('fra fryseren valgt laks')
  await sheet.getByRole('button', { name: 'Færdig' }).click()
  await expect(sheet).toBeHidden()
  await settle(page)
  await expect(line).toContainText(/Fra fryseren: hakket oksekød og laks/i)

  await page.getByRole('button', { name: DISHES[0], exact: true }).click()
  const recipe = page.getByRole('dialog').filter({ hasText: 'Natten over' })
  await expect(recipe).toContainText('Tø hakket oksekød op i køleskabet.')
  await shot('natten over i opskriften')
  await page.keyboard.press('Escape')
  await expect(recipe).toBeHidden()
  await expect(page.locator('.error')).toHaveCount(0)
  await expect(page.getByText(/permission denied/i)).toHaveCount(0)
  expect(errors.filter((e) => /permission denied|text_lengths_at_most/i.test(e))).toEqual([])
  await shot('fra fryseren gemt')

  // Taking the laks from the freezer means it no longer needs buying.
  await goTab(page, 'Lister')
  await expect(row(page, 'Laks')).toHaveCount(0)

})

test('D5: the freezer choice made in the sheet is still there after reopening the app', async ({ page, openApp }) => {
  test.fixme(true, 'Flaky, likely app bug: 1 of 4 runs (phone-light) showed "hakket oksekød og laks" after Færdig but only "hakket oksekød" after reopening; needs a look at concurrent setFreezer saves.')
  await openApp()
  await goTab(page, 'Madplan')
  await expect(page.getByRole('region', { name: 'Fra fryseren' }).getByRole('button')).toContainText(/Fra fryseren: hakket oksekød og laks/i)
  await expect(dish(page, DISHES[2])).toBeVisible()
})

test('Quick swap: a dish swapped right before "Madplanen er klar" gets its groceries, and no stale lines stay', async ({ page, openApp, shot }) => {
  test.fail(true, 'App bug: the plan feed uses the grocery lines of the plan as it was while the new ones load, so the new dish\'s groceries never reach Indkøb (and an earlier dish\'s can land there without a day).')
  test.setTimeout(90_000)
  await openApp()
  await goTab(page, 'Madplan')
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await page.getByRole('button', { name: /^Behold ikke / }).nth(1).click()
  await expect(page.getByRole('button', { name: /^Byt / }).nth(1)).toBeEnabled()
  await page.getByRole('button', { name: /^Byt / }).nth(1).click()
  await page.getByRole('button', { name: 'Madplanen er klar' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  await settle(page)
  const swapped = await page.locator('li.day').nth(1).locator('button.dish').textContent()
  observe('quick swap dish', [swapped])
  await shot('byttet og klar med det samme')
  await goTab(page, 'Lister')
  await page.waitForTimeout(5_000)
  await shot('indkøb efter hurtigt byt', { fullPage: true })
  await expect(page.getByRole('button', { name: 'Se dem' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Se dem' }).click()
  while (await next(page).count()) await next(page).click()
  await finish(page).click()
  await page.locator('.have-finish').getByRole('button', { name: 'Færdig' }).click()
  const lines = await listLines(page)
  observe('Indkøb after quick swap', lines)
  expect(lines.some((l) => l.sub.includes(swapped ?? '-'))).toBe(true)
  expect(lines.filter((l) => !l.checked && l.sub === 'madplanen')).toEqual([])
})
