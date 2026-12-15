import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.OWN_SHOTS

const STEPS = ['Rist løg og hvidløg i olien i fem minutter.', 'Tilsæt linser, tomat og vand, og kog i tyve minutter.']
const line = (quantity: number | null, unit: string | null, ingredient: string, extra: Row = {}) =>
  ({ item: unit === 'efter smag' ? `${ingredient}, efter smag` : `${quantity ?? ''} ${unit ?? ''} ${ingredient}`.replace(/\s+/g, ' ').trim(), quantity, unit, ingredient, ...extra })
const own = (id: string, name: string, own_status: string, extra: Row = {}): Row => ({
  id, name, own_status, meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 20, pre_prep_minutes: null, pre_prep_note: null,
  ingredients: [line(250, 'g', 'røde linser'), line(1, null, 'løg'), line(2, 'fed', 'hvidløg'), line(null, 'efter smag', 'salt')],
  instructions: STEPS, updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'plant', replaces_id: null, ...extra,
})

const OWN = [
  own('u-draft', 'Farmors boller i karry', 'draft', { main_protein: 'pork', ingredients: [line(500, 'g', 'hakket svinekød'), { item: 'karrypasta', quantity: 2, unit: 'spsk', request: 'q-1', request_status: 'open', request_name: 'karrypasta' }] }),
  own('u-ready', 'Linsedal', 'ready'),
  own('u-review', 'Tirsdagssuppe', 'in_review'),
  own('u-tagged', 'Mormors frikadeller', 'tagged', { main_protein: 'pork', ingredients: [line(500, 'g', 'hakket svinekød'), line(1, null, 'løg')] }),
  own('u-copy', 'Fiskefrikadeller', 'draft', { main_protein: 'fish', replaces_id: 'u-fisk', ingredients: [line(500, 'g', 'torsk')] }),
]

const CATALOGUE = ['røde linser', 'løg', 'hvidløg', 'salt', 'tomat', 'hakket tomat', 'tomatpuré', 'kokosmælk', 'karry', 'spidskommen']

function withOwn(w: World, opts: { admin?: boolean } = {}) {
  const sent: Row[] = []
  w.rpc.own_recipes = () => structuredClone(OWN)
  w.rpc.recipe_sources = [{ host: 'valdemarsro.dk', recipes: 812 }, { host: 'arla.dk', recipes: 640 }, { host: 'egne', recipes: OWN.length }]
  w.rpc.ingredient_pick = (args: Row) => {
    const q = String(args.p_query ?? '').toLowerCase()
    return CATALOGUE.filter((n) => n.includes(q)).slice(0, 8).map((name) => ({ name }))
  }
  w.rpc.request_ingredient = (args: Row) => {
    sent.push({ request: args.p_name })
    return 'q-new'
  }
  w.rpc.save_recipe = (args: Row) => {
    const p = args.p as Row
    sent.push({ save: p })
    return { id: (p.id as string | null) ?? 'u-new', own_status: p.ready ? 'ready' : 'draft', updated_at: '2026-12-09T15:00:00Z' }
  }
  w.rpc.request_recipe_change = (args: Row) => {
    sent.push({ change: args })
    return null
  }
  w.rpc.send_for_review = null
  w.tables.recipes.push(...OWN.map((r) => ({
    id: r.id, name: r.name, source_url: null, servings: r.servings, prep_minutes: 30, cook_minutes: 0, passive_minutes: 20, ingredients: r.ingredients,
    instructions: r.instructions, step_groups: null, image_url: null, pre_prep_minutes: null, pre_prep_note: null,
  })))
  if (opts.admin) {
    w.rpc.is_admin = true
    w.rpc.admin_allowlist = [{ email: 'anna@example.test', added_at: '2026-12-01T09:00:00Z', has_account: true }]
    w.rpc.admin_user_stats = []
    w.rpc.admin_family_stats = []
    w.rpc.admin_ingredient_requests = [
      { id: 'q-1', name: 'karrypasta', family: 'Familien Prøve', recipe: 'Farmors boller i karry', requested_at: '2026-12-09T12:00:00Z', status: 'open', ingredient: null },
      { id: 'q-2', name: 'gochujang', family: 'Testesen', recipe: 'Koreansk kylling', requested_at: '2026-12-08T19:00:00Z', status: 'open', ingredient: null },
      { id: 'q-3', name: 'tahini', family: 'Testesen', recipe: 'Hummus', requested_at: '2026-12-05T10:00:00Z', status: 'resolved', ingredient: 'tahin' },
      { id: 'q-4', name: 'mormors krydderi', family: 'Demo', recipe: null, requested_at: '2026-12-03T10:00:00Z', status: 'declined', ingredient: null },
    ]
    w.rpc.admin_change_requests = [
      { id: 'c-1', recipe_id: 'u-x', recipe: 'Mormors frikadeller', family: 'Familien Prøve', kind: 'edit', requested_at: '2026-12-09T09:00:00Z', status: 'open' },
      { id: 'c-2', recipe_id: 'u-y', recipe: 'Gammel lasagne', family: 'Testesen', kind: 'delete', requested_at: '2026-12-07T09:00:00Z', status: 'open' },
      { id: 'c-3', recipe_id: 'u-z', recipe: 'Fiskefrikadeller', family: 'Demo', kind: 'edit', requested_at: '2026-12-02T09:00:00Z', status: 'done' },
    ]
    w.rpc.admin_review_queue = [
      { recipe_id: 'u-review', recipe: 'Tirsdagssuppe', family: 'Familien Prøve', lines: 9, requested_at: '2026-12-09T08:00:00Z', replaces: null },
      { recipe_id: 'u-q', recipe: 'Bedstes æblekage med en meget lang titel', family: 'Hansen-Eksempel og børn', lines: 14, requested_at: '2026-12-06T08:00:00Z', replaces: null },
      { recipe_id: 'u-copy', recipe: 'Fiskefrikadeller', family: 'Demo', lines: 6, requested_at: '2026-12-05T08:00:00Z', replaces: 'Fiskefrikadeller' },
    ]
    w.rpc.admin_resolve_ingredient_request = null
  }
  return sent
}

async function shot(page: Page, name: string, dark: boolean, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `412-${dark ? 'dark' : 'light'}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

const scrollSheet = (page: Page, to: number | 'end') =>
  page.locator('.sheet-scroll').last().evaluate((e, t) => e.scrollTo({ top: t === 'end' ? e.scrollHeight : t, behavior: 'instant' }), to)

test.use({ viewport: { width: 412, height: 915 } })

test('the Egne shelf shows each own recipe with where it stands', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  const { errors } = await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  const shelf = page.locator('.own-shelf')
  await expect(shelf.getByRole('heading', { name: 'Egne opskrifter' })).toBeVisible()
  await expect(shelf.locator('.recipe-card.draft', { hasText: 'Farmors boller i karry' })).toContainText('Afventer ingrediens')
  await expect(shelf.locator('.recipe-card', { hasText: 'Tirsdagssuppe' })).toContainText('Til gennemgang')
  await expect(shelf.locator('.recipe-card', { hasText: 'Mormors frikadeller' })).toContainText('Gris')
  await expect(shelf.locator('.recipe-card.draft', { hasText: 'Fiskefrikadeller' })).toContainText('Ny udgave')
  await shot(page, '01-shelf', dark)
  await shelf.locator('.shelf-row').evaluate((e) => e.scrollTo({ left: e.scrollWidth, behavior: 'instant' }))
  await shot(page, '01b-shelf-end', dark)
  await shelf.locator('.shelf-row').evaluate((e) => e.scrollTo({ left: 0, behavior: 'instant' }))

  await shelf.locator('.recipe-card', { hasText: 'Linsedal' }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('button', { name: 'Send til gennemgang' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Redigér', exact: true })).toBeVisible()
  await expect(sheet.getByText('Rist løg og hvidløg i olien i fem minutter.')).toBeVisible()
  await shot(page, '02-sheet-ready', dark)
  await page.keyboard.press('Escape')
  await page.locator('.filter-btn').click()
  const source = dialog(page).getByRole('combobox', { name: 'Kilde' })
  await expect(source.locator('option', { hasText: 'Egne opskrifter' })).toHaveCount(1)
  await source.selectOption('egne')
  await source.scrollIntoViewIfNeeded()
  await expect(dialog(page).getByText('Søger…')).toHaveCount(0)
  await shot(page, '12-filter-egne', dark)
  expect(sent).toEqual([])
  expect(errors).toEqual([])
})

test('a tagged recipe is locked and changes only by asking the owner', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  await page.locator('.own-shelf .recipe-card', { hasText: 'Mormors frikadeller' }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('button', { name: 'Redigér', exact: true })).toHaveCount(0)
  await expect(sheet.getByText('Rist løg og hvidløg i olien i fem minutter.')).toBeVisible()
  await shot(page, '03a-sheet-tagged', dark)
  await sheet.getByRole('button', { name: 'Bed om ændring' }).click()
  const ask = dialog(page)
  await expect(ask.getByRole('heading', { name: 'Bed om ændring' })).toBeVisible()
  await shot(page, '03b-sheet-tagged-ask', dark)
  await ask.getByRole('button', { name: 'Slet opskriften' }).click()
  await ask.getByRole('button', { name: 'Send' }).click()
  await expect.poll(() => sent).toEqual([{ change: { p_recipe: 'u-tagged', p_kind: 'delete' } }])
})

test('a new recipe asks for a missing ingredient and saves once everything is filled in', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  await expect(form.getByRole('heading', { name: 'Ny opskrift' })).toBeVisible()
  const save = form.getByRole('button', { name: 'Gem' })
  await expect(save).toBeDisabled()
  await shot(page, '04-form-empty', dark)

  await form.getByLabel('Navn').fill('Linsedal med kokos')
  const add = async (amount: string, unit: string, query: string, pick: string) => {
    const trailing = form.locator('.own-line.trailing')
    await trailing.getByRole('combobox').fill(query)
    await form.getByRole('button', { name: new RegExp(`^Tilføj ${pick}$`, 'i') }).click()
    const row = form.locator('.own-line:not(.trailing)').last()
    await row.getByLabel('Mængde').fill(amount)
    await row.getByLabel('Enhed').selectOption(unit)
  }
  await add('250', 'g', 'linser', 'røde linser')
  await add('1', '', 'løg', 'løg')
  await add('1', 'dåse', 'kokos', 'kokosmælk')

  await form.locator('.own-line.trailing').getByRole('combobox').fill('garam masala')
  const ask = form.getByRole('button', { name: 'Bed om garam masala' })
  await expect(ask).toBeVisible()
  await shot(page, '05-form-ask', dark)
  await ask.click()
  const waiting = form.locator('.own-line.waiting')
  await expect(waiting).toContainText('Afventer')
  await waiting.getByLabel('Mængde').fill('2')
  await waiting.getByLabel('Enhed').selectOption('tsk')
  await form.getByLabel('Trin 1').fill(STEPS[0])
  await form.getByLabel('Trin 2').fill(STEPS[1])
  await expect(save).toBeDisabled()
  await scrollSheet(page, 'end')
  await shot(page, '06-form-waiting', dark)
  expect(sent.find((x) => x.request)).toEqual({ request: 'garam masala' })
  expect((sent.find((x) => x.save)!.save as Row).ready).toBe(false)

  await waiting.getByRole('button', { name: /Fjern ingrediens/ }).click()
  await expect(save).toBeEnabled()
  await save.click()
  await expect.poll(() => sent.some((x) => x.save && (x.save as Row).ready === true)).toBe(true)
  const ready = sent.filter((x) => x.save && (x.save as Row).ready).at(-1)!.save as Row
  expect(ready).toMatchObject({ name: 'Linsedal med kokos', meal_type: 'main', steps: STEPS, lines: [
    { quantity: 250, unit: 'g', ingredient: 'røde linser' }, { quantity: 1, unit: null, ingredient: 'løg' }, { quantity: 1, unit: 'dåse', ingredient: 'kokosmælk' },
  ] })
})

test('a half-filled recipe marks what is missing', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  await boot(page, { tweak: (w) => { withOwn(w) }, hash: '#opskrifter' }, false)
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  await form.getByLabel('Navn').fill('Halv suppe')
  await form.locator('.own-line.trailing').getByRole('combobox').fill('tomat')
  await form.getByRole('button', { name: /^Tilføj hakket tomat$/i }).click()
  await form.getByLabel('Trin 1').fill('Kog.')
  await expect(form.locator('.own-amount[aria-invalid="true"]')).toHaveCount(1)
  await scrollSheet(page, 'end')
  await shot(page, '07-form-flagged', dark)
})

test('the owner sees requests, change requests and the review queue in Admin', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors } = await boot(page, { tweak: (w) => { withOwn(w, { admin: true }) }, hash: '#indstillinger/admin' }, false)
  const requests = page.locator('section[aria-labelledby="admin-requests"]')
  await expect(requests.getByRole('heading', { name: 'Ingrediensønsker' })).toBeVisible()
  await requests.scrollIntoViewIfNeeded()
  await shot(page, '08-admin-requests', dark)
  await requests.getByRole('button', { name: 'Brug karrypasta' }).click()
  await requests.getByRole('combobox').fill('karry')
  await expect(requests.getByRole('button', { name: /^Tilføj karry$/i })).toBeVisible()
  await shot(page, '09-admin-use', dark)
  await page.keyboard.press('Escape')
  const changes = page.locator('section[aria-labelledby="admin-changes"]')
  await changes.scrollIntoViewIfNeeded()
  await shot(page, '10-admin-changes', dark)
  await changes.getByRole('button', { name: 'Lav kopi af Mormors frikadeller' }).click()
  await expect(dialog(page).getByRole('heading', { name: 'Redigér Mormors frikadeller?' })).toBeVisible()
  await shot(page, '11-admin-copy-confirm', dark)
  await page.keyboard.press('Escape')
  const queue = page.locator('section[aria-labelledby="admin-queue"]')
  await queue.scrollIntoViewIfNeeded()
  await expect(queue).toContainText('ny udgave')
  await shot(page, '13-admin-queue', dark)
  expect(errors).toEqual([])
})
