import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.TEXT_AUDIT_SHOTS

async function shot(page: Page, name: string, dark: boolean, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-after-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

/** Saves plans as the database would, and fills list items with the columns it defaults. */
function writable(w: World) {
  w.rpc.plan_candidates = (args: Row) => {
    const ids = args.p_ids as string[] | undefined
    return RECIPES.filter((r) => r.meal_type === (args.p_meal_type ?? 'main') && (!ids || ids.includes(r.id as string)))
  }
  w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
    const id = args.p_plan as string
    tables.plan_slots = [...tables.plan_slots.filter((s) => s.plan_id !== id), ...(args.p_slots as Row[]).map((s) => ({ plan_id: id, ...s }))]
    const plan = tables.plans.find((p) => p.id === id)
    if (plan && args.p_settings) plan.settings = args.p_settings
    if (plan && args.p_status) plan.status = args.p_status
    return id
  }
  w.defaults = { list_items: { cleared_at: null, checked_at: null, checked_by: null, note: null, family: null, merged_into_key: null, merged_into_name: null, kept_apart: false, position: 500 } }
}

/** The draft asks for porre and pastinak; the porretærte uses porre, no dish uses pastinak. */
function withUnmet(w: World) {
  writable(w)
  const draft = w.tables.plans.find((p) => p.id === 'p-uge51')!
  draft.settings = { ...(draft.settings as Row), include: ['porre', 'pastinak'] }
  const porre = (r: Row) => (r.id === 'porretaerte' ? { ...r, ingredient_names: ['porre', 'gedeost'] } : r)
  w.tables.recipes = w.tables.recipes.map(porre)
  const cards = w.rpc.recipe_cards as (args: Row, tables: Record<string, Row[]>) => Row[]
  w.rpc.recipe_cards = (args: Row, tables: Record<string, Row[]>) => cards(args, tables).map(porre)
}

const dark = (info: { project: { use: { colorScheme?: string | null } } }) => info.project.use.colorScheme === 'dark'
const settings = (page: Page) => page.getByRole('button', { name: /^Konfigurér madplan/ }).first()

test.use({ viewport: { width: 412, height: 915 } })

test('01 04 18 Konfigurér madplan: Opdatér swaps, flashes and counts with Fortryd', async ({ page }, info) => {
  const { settled } = await boot(page, { tweak: writable, hash: '#madplan/p-uge51' }, false)
  await settings(page).click()
  const sheet = dialog(page)
  await expect(sheet.getByText('Kun retter der ikke passer, byttes.')).toHaveCount(0)
  await expect(sheet.getByRole('button', { name: 'Opdatér', exact: true })).toBeVisible()
  const sides = sheet.getByRole('group', { name: 'Tilbehør' })
  await expect(sides.getByRole('button')).toHaveText(['Når retten mangler noget', 'Til alle retter'])
  await expect(sheet.getByRole('button', { name: 'Om tilbehør' })).toHaveCount(0)
  await sides.scrollIntoViewIfNeeded()
  await shot(page, '04', dark(info))
  const minimum = sheet.locator('.field', { has: page.locator('.field-label', { hasText: /^Minimum$/ }) })
  await expect(minimum.locator('.diet-row > span:first-child')).toHaveText(['Vegetardage', 'Veganske dage', 'Fiskedage', 'Favoritdage'])
  await expect(sheet.getByRole('button', { name: 'Om favoritdage' })).toHaveCount(0)
  await minimum.scrollIntoViewIfNeeded()
  await shot(page, '18', dark(info))

  await sheet.getByRole('button', { name: 'Flere vegetardage' }).click()
  await sheet.getByRole('button', { name: 'Opdatér', exact: true }).click()
  const toast = page.locator('.toast.plan-swaps')
  await expect(toast).toHaveText(/^(1 ret|\d+ retter) byttet\.Fortryd$/)
  await shot(page, '01', dark(info))
  await toast.getByRole('button', { name: 'Fortryd' }).click()
  await settled()
  await expect(toast).toHaveCount(0)
})

test('10 an unmet wish is a warning icon on the summary and on its chip', async ({ page }, info) => {
  await boot(page, { tweak: withUnmet, hash: '#madplan/p-uge51' }, false)
  await expect(page.getByRole('status').filter({ hasText: 'passer til kravene' })).toHaveCount(0)
  const summary = page.getByRole('button', { name: /^Konfigurér madplan: .*med porre og pastinak \(pastinak passer ikke\)/ })
  await expect(summary.locator('.summary-warn')).toHaveCount(1)
  await shot(page, '10', dark(info), summary)
  await summary.click()
  const sheet = dialog(page)
  const chips = sheet.getByRole('list', { name: 'Skal med i ugen' })
  await expect(chips.getByRole('img', { name: 'pastinak passer ikke' })).toBeVisible()
  await expect(chips.getByRole('img')).toHaveCount(1)
  await chips.scrollIntoViewIfNeeded()
  await shot(page, '10-sheet', dark(info), sheet)
})

test('02 the empty Madplan shows the coming week', async ({ page }, info) => {
  await boot(page, { world: 'empty', hash: '#madplan' }, false)
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await expect(page.locator('.empty-week .day.gap')).toHaveCount(7)
  await expect(page.locator('.empty-week .day.gap').first()).toContainText('Ons 9.')
  await expect(page.getByRole('button', { name: 'Ny madplan', exact: true })).toBeVisible()
  await shot(page, '02', dark(info))
})

test('05 03 the plan notice, the review with checkboxes and the thaw evening', async ({ page }, info) => {
  const { tables } = await boot(page, { tweak: writable, hash: '#lister/l-indkob' }, false)
  const notice = page.getByRole('status').filter({ hasText: /fra madplanen/ })
  await expect(notice).toBeVisible({ timeout: 15_000 })
  await expect(notice).toHaveText(/^\d+ varer fra madplanenTjek hvad I har$/)
  await shot(page, '05', dark(info), notice)
  await notice.getByRole('button', { name: 'Tjek hvad I har' }).click()
  await expect(page.locator('.have-head h2')).toHaveText('Fra fryseren')
  const meat = page.locator('.have-item', { hasText: 'Hakket oksekød' })
  await expect(meat).toContainText('fre 11.')
  await meat.getByRole('checkbox').check()
  await expect(meat.locator('.thaw-note')).toHaveText('tø op tor.')
  await expect(meat).not.toContainText('fre 11.')
  await shot(page, '03', dark(info))

  await expect.poll(() => (tables.plans.find((p) => p.id === 'p-uge50')?.freezer as string[] | undefined) ?? []).toContain('hakket oksekød')
  await page.goto('./#madplan/p-uge50')
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await page.locator('.draft-tools .freezer-line').click()
  const freezer = page.getByRole('dialog', { name: 'Fra fryseren' })
  await expect(freezer.getByText(/Mærkes på listen/)).toHaveCount(0)
  await expect(freezer.locator('label', { hasText: 'Hakket oksekød' }).locator('.thaw-note')).toHaveText('tø op tor.')
  await shot(page, '03-fryseren', dark(info), freezer)
})

test('07 Skub en dag names the range that moves', async ({ page }, info) => {
  await boot(page, { tweak: writable, hash: '#madplan/p-uge51' }, false)
  await page.locator('.day-more').nth(1).click()
  const menu = page.getByRole('menu')
  await expect(menu.getByRole('menuitem', { name: 'Skub en dag' })).toContainText('tir-tor → ons-fre')
  await shot(page, '07', dark(info))
})

test('09 leaving a changed edit asks Gem ændringer? with Gem and Kassér ændringer', async ({ page }, info) => {
  const { settled } = await boot(page, { tweak: writable, hash: '#madplan/planer' }, false)
  await page.locator('a.plan-row-head').first().click()
  await page.getByRole('button', { name: 'Redigér madplanen' }).click()
  await expect(page.locator('.draft-actions')).toBeVisible()
  await expect(page.locator('li.day', { hasText: 'Lasagne' })).toHaveCount(1)
  await page.locator('li.day', { hasText: 'Lasagne' }).locator('.day-more').click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Fjern middagen' }).click()
  await settled()
  await expect(page.locator('li.day', { hasText: 'Lasagne' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Tilbage til Madplaner', exact: true }).click()
  const ask = page.getByRole('dialog', { name: 'Gem ændringer?' })
  await expect(ask).toBeVisible()
  await expect(ask.getByRole('button')).toHaveText(['Kassér ændringer', 'Gem'])
  await shot(page, '09', dark(info))
})

test('16 list privacy reads Kun mig / Familien, and a locked choice shows a lock', async ({ page }, info) => {
  await boot(page, { hash: '#lister/alle' }, false)
  await page.getByRole('button', { name: 'Ny liste' }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('group', { name: 'Hvem kan se listen' }).getByRole('button')).toHaveText(['Kun mig', 'Familien'])
  await expect(sheet.getByText('Kun for dig.')).toHaveCount(0)
  await shot(page, '16', dark(info), sheet)
  await sheet.getByRole('button', { name: 'Annuller' }).click()
  await page.getByRole('button', { name: 'Ret Indkøb' }).click()
  const own = dialog(page)
  await expect(own.locator('.locked-value')).toHaveText('Familien')
  await expect(own.getByRole('img', { name: 'Låst' })).toBeVisible()
  await shot(page, '16-locked', dark(info), own)
})
