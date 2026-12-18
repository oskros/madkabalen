import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'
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
  instructions: STEPS, updated_at: '2026-12-08T18:00:00Z', change_request: null, main_protein: 'plant', replaces_id: null, declined_reason: null, chips: null, ...extra,
})

const OWN = [
  own('u-draft', 'Farmors boller i karry', 'draft', { main_protein: 'pork', ingredients: [line(500, 'g', 'hakket svinekød'), { item: 'karrypasta', quantity: 2, unit: 'spsk', request: 'q-1', request_status: 'open', request_name: 'karrypasta' }] }),
  own('u-ready', 'Linsedal', 'ready'),
  own('u-review', 'Tirsdagssuppe', 'in_review'),
  own('u-tagged', 'Mormors frikadeller', 'tagged', { main_protein: 'pork', ingredients: [line(500, 'g', 'hakket svinekød'), line(1, null, 'løg')], chips: { suppe: false, boernevenlig: true } }),
  own('u-declined', 'Kartoffelsuppe', 'ready', { declined_reason: 'Mangler mængder på krydderierne' }),
  own('u-copy', 'Fiskefrikadeller', 'draft', { main_protein: 'fish', replaces_id: 'u-fisk', ingredients: [line(500, 'g', 'torsk')] }),
]

const REVEAL_MS = 500

const CATALOGUE = ['røde linser', 'løg', 'hvidløg', 'salt', 'tomat', 'hakket tomat', 'tomatpuré', 'kokosmælk', 'karry', 'spidskommen', 'hvide bønner i tomatsauce']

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
    const wants = Boolean(p.ready) && (p.lines as Row[]).some((l) => l.request)
    return { id: (p.id as string | null) ?? 'u-new', own_status: p.ready && !wants ? 'ready' : 'draft', updated_at: '2026-12-09T15:00:00Z', wants_ready: wants }
  }
  w.rpc.request_recipe_change = (args: Row) => {
    sent.push({ change: args })
    return null
  }
  w.rpc.send_for_review = null
  w.rpc.set_recipe_tag = (args: Row) => {
    sent.push({ tag: args })
    return null
  }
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
    const queue: Row[] = [
      { recipe_id: 'u-review', recipe: 'Tirsdagssuppe', family: 'Familien Prøve', lines: 9, requested_at: '2026-12-09T08:00:00Z', replaces: null, picked: true },
      { recipe_id: 'u-q', recipe: 'Bedstes æblekage med en meget lang titel', family: 'Hansen-Eksempel og børn', lines: 14, requested_at: '2026-12-06T08:00:00Z', replaces: null, picked: false },
      { recipe_id: 'u-copy', recipe: 'Fiskefrikadeller', family: 'Demo', lines: 6, requested_at: '2026-12-05T08:00:00Z', replaces: 'Fiskefrikadeller', picked: false },
    ]
    w.rpc.admin_review_queue = () => structuredClone(queue)
    w.rpc.admin_pick_for_tagging = (args: Row) => {
      sent.push({ pick: args })
      const ids = args.p_ids as string[]
      for (const r of queue) if (ids.includes(r.recipe_id as string)) r.picked = args.p_pick
      return ids.length
    }
    w.rpc.admin_decline_review = (args: Row) => {
      sent.push({ decline: args })
      queue.splice(queue.findIndex((r) => r.recipe_id === args.p_id), 1)
      return null
    }
    w.rpc.admin_resolve_ingredient_request = null
    w.rpc.admin_review_recipes = (args: Row) => (args.p_ids as string[]).flatMap((id) => {
      const r = OWN.find((o) => o.id === id)
      const q = queue.find((x) => x.recipe_id === id)
      return r && q ? [{ ...structuredClone(r), family: q.family, prep_minutes: 30, cook_minutes: 0, step_groups: null, picked: q.picked }] : []
    })
    w.rpc.admin_tagging_runs = [{ run_at: '2026-12-15T20:00:00Z', recipes: 3, tagged: 3, usd: 0.0108, total_usd: 0.0251 }]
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

test('Egne lists each own recipe with where it stands', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  const { errors } = await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  const list = page.locator('.own-list')
  await shot(page, '00-landing', dark)
  await expect(list.locator('.recipe-card.draft', { hasText: 'Farmors boller i karry' })).toContainText('Afventer ingrediens')
  await expect(list.locator('.recipe-card', { hasText: 'Tirsdagssuppe' })).toContainText('Til gennemgang')
  await expect(list.locator('.recipe-card', { hasText: 'Mormors frikadeller' })).toContainText('Gris')
  await expect(list.locator('.recipe-card.draft', { hasText: 'Fiskefrikadeller' })).toContainText('Ny udgave')
  await expect(list.getByRole('button', { name: 'Ny opskrift' })).toBeVisible()
  await expect(page.locator('.filter-btn')).toHaveCount(0)
  await expect(page.getByPlaceholder('Søg opskrifter')).toHaveCount(0)
  await shot(page, '01-shelf', dark)

  await list.locator('.recipe-card', { hasText: 'Linsedal' }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('button', { name: 'Send til gennemgang' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Redigér', exact: true })).toBeVisible()
  await expect(sheet.getByText('Rist løg og hvidløg i olien i fem minutter.')).toBeVisible()
  await shot(page, '02-sheet-ready', dark)
  await page.keyboard.press('Escape')
  await recipesTab(page, 'Alle')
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
  await recipesTab(page, 'Egne')
  await page.locator('.own-list .recipe-card', { hasText: 'Mormors frikadeller' }).click()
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

const sheetBox = (page: Page) => page.locator('.sheet.recipe-form').boundingBox()
const saves = (sent: Row[]) => sent.filter((x) => x.save).map((x) => x.save as Row)

async function addLine(form: Locator, query: string, pick: string, amount: string, unit?: string) {
  await form.getByRole('combobox', { name: 'Tilføj ingrediens' }).fill(query)
  await form.getByRole('button', { name: new RegExp(`^Tilføj ${pick}$`, 'i') }).click()
  const amountField = form.getByLabel(`Mængde ${pick}`, { exact: true })
  await expect(amountField).toBeFocused()
  await amountField.fill(amount)
  if (unit !== undefined) await form.getByLabel(`Enhed ${pick}`, { exact: true }).selectOption(unit)
}

test('a new recipe asks for a missing ingredient and Gem keeps it as a draft that is ready once the owner answers', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  await expect(form.getByRole('heading', { name: 'Ny opskrift' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Gem' })).toBeEnabled()
  await shot(page, '04-form-empty', dark)

  await form.getByLabel('Navn').fill('Linsedal med kokos')
  await addLine(form, 'linser', 'røde linser', '250', 'g')
  await addLine(form, 'løg', 'løg', '1')
  await addLine(form, 'kokos', 'kokosmælk', '1', 'dåse')
  await addLine(form, 'spidskommen', 'spidskommen', '', 'efter smag')

  await form.getByRole('combobox', { name: 'Tilføj ingrediens' }).fill('garam masala')
  const ask = form.getByRole('button', { name: 'Bed om garam masala' })
  await expect(ask).toBeVisible()
  await shot(page, '05-form-ask', dark)
  await ask.click()
  const waiting = form.locator('.own-line.waiting')
  await expect(waiting).toContainText('Afventer')
  await expect(form.getByLabel('Mængde garam masala')).toBeFocused()
  await form.getByLabel('Mængde garam masala').fill('2')
  await form.getByLabel('Enhed garam masala').selectOption('tsk')
  await form.getByLabel('Trin 1', { exact: true }).fill(STEPS[0])
  await form.getByRole('button', { name: 'Tilføj trin' }).click()
  await expect(form.getByLabel('Trin 2', { exact: true })).toBeFocused()
  await form.getByLabel('Trin 2', { exact: true }).fill(STEPS[1])
  await scrollSheet(page, 400)
  await shot(page, '06-form-waiting', dark)
  expect(sent.find((x) => x.request)).toEqual({ request: 'garam masala' })

  await form.getByRole('button', { name: 'Gem' }).click()
  await expect(form).toBeHidden()
  const last = saves(sent).at(-1)!
  expect(last).toMatchObject({ ready: true, name: 'Linsedal med kokos', steps: STEPS })
  expect(last.lines).toEqual([
    { quantity: 250, unit: 'g', ingredient: 'røde linser' }, { quantity: 1, unit: null, ingredient: 'løg' }, { quantity: 1, unit: 'dåse', ingredient: 'kokosmælk' },
    { quantity: null, unit: 'efter smag', ingredient: 'spidskommen' }, { quantity: 2, unit: 'tsk', request: 'q-new' },
  ])
  expect(saves(sent).filter((x) => x.ready)).toHaveLength(1)
})

test('Gem is always tappable: it says at each field what is missing, then saves a realistic recipe once', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  await boot(page, { tweak: (w) => {
    sent = withOwn(w)
    w.tables.households[0].servings = 3
  }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  const save = form.getByRole('button', { name: 'Gem' })
  await save.click()
  await expect(form.getByLabel('Navn')).toHaveAttribute('aria-invalid', 'true')
  await expect(form.getByLabel('Navn')).toBeInViewport()
  await expect(form.getByRole('status').filter({ hasText: 'Mangler' })).toHaveText('Mangler navn, ingredienser, fremgangsmåde.')
  await expect(form.getByLabel('Navn')).toHaveAccessibleDescription('Mangler navn')
  await expect(form.locator('.own-field-error')).toHaveText(['Mangler navn', 'Mangler ingrediens', 'Mangler trin'])
  await expect(form.getByLabel('Trin 1', { exact: true })).toHaveAccessibleDescription('Mangler trin')
  expect(saves(sent)).toEqual([])
  await shot(page, '07a-gem-empty', dark)
  await scrollSheet(page, 'end')
  await shot(page, '07a2-gem-empty-steps', dark)

  await form.getByLabel('Navn').fill('Dal')
  await addLine(form, 'linser', 'røde linser', '250', 'g')
  await addLine(form, 'løg', 'løg', '')
  await form.getByLabel('Trin 1', { exact: true }).fill('Tip: server med ris.')
  await save.click()
  await expect(form.getByLabel('Mængde løg')).toHaveAttribute('aria-invalid', 'true')
  await expect(form.getByLabel('Mængde løg')).toBeInViewport()
  await expect(form.getByLabel('Trin 1', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await expect(form.getByText(/tegn i alt/)).toHaveCount(0)
  await expect(form.getByLabel('Mængde løg')).toHaveAccessibleDescription('Mangler mængde')
  await expect(form.locator('.own-field-error')).toHaveText(['Mangler mængde', 'Mangler et rigtigt trin'])
  await shot(page, '07b-gem-flagged', dark)
  expect(saves(sent).some((x) => x.ready)).toBe(false)

  await form.getByLabel('Mængde løg').fill('1')
  await expect(form.locator('.own-field-error')).toHaveText(['Mangler et rigtigt trin'])
  await form.getByRole('button', { name: 'Tilføj trin' }).click()
  await form.getByLabel('Trin 2', { exact: true }).fill('Kog.')
  await save.dblclick()
  await expect(form).toBeHidden()
  const ready = saves(sent).filter((x) => x.ready)
  expect(ready).toHaveLength(1)
  expect(ready[0]).toMatchObject({ name: 'Dal', servings: 4, meal_type: 'main', steps: ['Tip: server med ris.', 'Kog.'], lines: [
    { quantity: 250, unit: 'g', ingredient: 'røde linser' }, { quantity: 1, unit: null, ingredient: 'løg' },
  ] })
  expect(new Set(saves(sent).map((x) => x.id ?? null)).size).toBeLessThanOrEqual(2)
})

test('Annuller discards a new recipe with Fortryd, and Ny opskrift opens blank', async ({ page }) => {
  let sent: Row[] = []
  await boot(page, { tweak: (w) => {
    sent = withOwn(w)
    w.rpc.delete_recipe = (args: Row) => {
      sent.push({ delete: args.p_id })
      return null
    }
  }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  const open = () => page.getByRole('button', { name: 'Ny opskrift' }).click()
  await open()
  let form = dialog(page)
  await form.getByLabel('Navn').fill('Fredagspizza')
  await expect.poll(() => saves(sent).length).toBe(1)
  await form.getByRole('button', { name: 'Annuller' }).click()
  await expect(form).toBeHidden()
  const toast = page.getByRole('status').filter({ hasText: 'Opskrift kasseret.' })
  await expect(toast).toBeVisible()

  await toast.getByRole('button', { name: 'Fortryd' }).click()
  form = dialog(page)
  await expect(form.getByLabel('Navn')).toHaveValue('Fredagspizza')
  await form.getByRole('button', { name: 'Annuller' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Opskrift kasseret.' })).toBeVisible()
  await expect.poll(() => sent.filter((x) => x.delete), { timeout: 9000 }).toEqual([{ delete: 'u-new' }])

  await open()
  await expect(dialog(page).getByLabel('Navn')).toHaveValue('')
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('madplan-recipe-form:')))).toEqual([])
})

test('Annuller on a draft puts it back as it was; back keeps what was typed', async ({ page }) => {
  let sent: Row[] = []
  await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  const list = page.locator('.own-list')
  await list.locator('.recipe-card', { hasText: 'Fiskefrikadeller' }).click()
  let form = dialog(page)
  await form.getByLabel('Navn').fill('Fiskefrikadeller med dild')
  await expect.poll(() => saves(sent).at(-1)?.name).toBe('Fiskefrikadeller med dild')
  await form.getByRole('button', { name: 'Annuller' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Ændringer kasseret.' })).toBeVisible()
  await expect.poll(() => saves(sent).at(-1)?.name, { timeout: 9000 }).toBe('Fiskefrikadeller')
  expect(saves(sent).at(-1)).toMatchObject({ id: 'u-copy', ready: false })

  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  form = dialog(page)
  await form.getByLabel('Navn').fill('Tirsdagsgryde')
  await page.goBack()
  await expect(form).toBeHidden()
  await expect.poll(() => saves(sent).at(-1)?.name).toBe('Tirsdagsgryde')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  await expect(dialog(page).getByLabel('Navn')).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
})

test('Gem on a draft opens the ready recipe, not the form again from the list it had before saving', async ({ page }) => {
  let saved = false
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  await boot(page, { tweak: (w) => {
    withOwn(w)
    w.rpc.own_recipes = () => structuredClone(OWN).map((r) => (saved && r.id === 'u-copy' ? { ...r, own_status: 'ready' } : r))
    const save = w.rpc.save_recipe as (args: Row) => Row
    w.rpc.save_recipe = (args: Row) => {
      saved = true
      return save(args)
    }
  }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.route('**/rest/v1/rpc/own_recipes', async (route) => {
    if (saved) await held
    await route.fallback()
  })
  await page.locator('.own-list .recipe-card', { hasText: 'Fiskefrikadeller' }).click()
  const form = page.getByRole('dialog', { name: 'Redigér opskrift' })
  await expect(form).toBeVisible()
  await form.getByRole('button', { name: 'Gem' }).click()
  await expect.poll(() => saved).toBe(true)
  await page.waitForTimeout(REVEAL_MS)
  await expect(page.getByRole('dialog', { name: 'Redigér opskrift' })).toHaveCount(0)
  release()
  const sheet = dialog(page)
  await expect(sheet.getByRole('button', { name: 'Send til gennemgang' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Redigér opskrift' })).toHaveCount(0)
})

test('the form fills the screen, keeps step widths and shows the ingredient results above the keyboard', async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, 'the keyboard fit runs on touch screens')
  const dark = info.project.use.colorScheme === 'dark'
  await boot(page, { tweak: (w) => { withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  const box = (await sheetBox(page))!
  expect(box.y).toBeLessThan(40)
  expect(box.y + box.height).toBeGreaterThan(915 - 2)

  const step = form.getByLabel('Trin 1', { exact: true })
  await expect(form.getByRole('button', { name: 'Tilføj trin' })).toBeVisible()
  await form.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const before = (await step.boundingBox())!.width
  await step.fill('Rist løgene gyldne.')
  expect((await step.boundingBox())!.width).toBe(before)
  await form.getByRole('button', { name: 'Tilføj trin' }).click()
  expect((await step.boundingBox())!.width).toBe(before)
  expect((await form.getByLabel('Trin 2', { exact: true }).boundingBox())!.width).toBe(before)

  await scrollSheet(page, 0)
  const search = form.getByRole('combobox', { name: 'Tilføj ingrediens' })
  await search.tap()
  await page.setViewportSize({ width: 412, height: 560 })
  await search.fill('l')
  const option = form.getByRole('button', { name: /^Tilføj røde linser$/i })
  await expect(option).toBeInViewport()
  await expect.poll(async () => {
    const foot = (await form.locator('.sheet-footer').boundingBox())!
    const hit = (await option.boundingBox())!
    return hit.y + hit.height - foot.y
  }).toBeLessThanOrEqual(1)
  await shot(page, '14-search-keyboard', dark)
})

test('adding four ingredients in a row never scrolls back and forth', async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, 'the keyboard fit runs on touch screens')
  await boot(page, { tweak: (w) => { withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  await form.getByLabel('Navn').fill('Tomatsuppe')
  await page.setViewportSize({ width: 412, height: 560 })
  const sheet = page.locator('.sheet-scroll').last()
  await sheet.evaluate((e) => {
    const w = window as unknown as { tops: number[]; focusAt: number }
    w.tops = [e.scrollTop]
    w.focusAt = performance.now()
    e.addEventListener('scroll', () => w.tops.push(e.scrollTop))
    e.addEventListener('focusin', () => (w.focusAt = performance.now()))
  })
  const settled = () => sheet.evaluate((e, wait) => new Promise<void>((done) => {
    const w = window as unknown as { focusAt: number }
    let last = -1
    let same = 0
    const frame = () => {
      same = e.scrollTop === last ? same + 1 : 0
      last = e.scrollTop
      if (same >= 2 && performance.now() - w.focusAt > wait) done()
      else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }), REVEAL_MS)
  await form.getByRole('combobox', { name: 'Tilføj ingrediens' }).tap()
  for (const [query, name, amount] of [['løg', 'løg', '2'], ['hvidløg', 'hvidløg', '3'], ['hakket', 'hakket tomat', '2'], ['salt', 'salt', '1']]) {
    const search = form.getByRole('combobox', { name: 'Tilføj ingrediens' })
    await expect(search).toBeFocused()
    await search.pressSequentially(query, { delay: 30 })
    const option = form.getByRole('button', { name: new RegExp(`^Tilføj ${name}$`, 'i') }).first()
    await expect(option).toBeInViewport()
    await settled()
    await option.tap()
    const qty = form.getByLabel(`Mængde ${name}`)
    await expect(qty).toBeFocused()
    await qty.pressSequentially(amount)
    await qty.press('Enter')
    await page.waitForTimeout(500)
  }
  const tops = await page.evaluate(() => (window as unknown as { tops: number[] }).tops)
  const back = tops.slice(1).map((t, i) => tops[i] - t).filter((d) => d > 2)
  expect(back, JSON.stringify(tops)).toEqual([])
  await expect(form.getByLabel('Mængde salt')).toHaveValue('1')
})

test('a draft is deleted from the form after asking', async ({ page }, info) => {
  let sent: Row[] = []
  await boot(page, { tweak: (w) => {
    sent = withOwn(w)
    w.rpc.delete_recipe = (args: Row) => {
      sent.push({ deleted: args.p_id })
      return null
    }
  }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.locator('.own-list .recipe-card', { hasText: 'Fiskefrikadeller' }).click()
  const form = dialog(page)
  await form.getByRole('button', { name: 'Mere om opskriften' }).click()
  await shot(page, '15-draft-menu', info.project.use.colorScheme === 'dark')
  await page.getByRole('menuitem', { name: 'Slet' }).click()
  const confirm = page.getByRole('dialog', { name: 'Slet opskriften?' })
  await confirm.getByRole('button', { name: 'Slet' }).click()
  await expect(form).toBeHidden()
  expect(sent).toContainEqual({ deleted: 'u-copy' })

  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  await dialog(page).getByLabel('Navn').fill('Tirsdagsgryde')
  await expect(dialog(page).getByRole('button', { name: 'Mere om opskriften' })).toHaveCount(0)
})

test('long names, long lists and a failed save stay readable', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const long = own('u-long', 'Bedstemors langtidsstegte svinekam med sprød svær og brunede kartofler', 'draft', {
    ingredients: [
      line(1.5, 'kg', 'hvide bønner i tomatsauce'), line(2, 'håndfuld', 'løg'), line(null, 'efter smag', 'salt'), line(1, 'knivspids', 'spidskommen'),
      ...Array.from({ length: 14 }, (_, i) => line(i + 1, 'g', CATALOGUE[i % CATALOGUE.length])),
      { item: 'mormors hemmelige krydderiblanding', quantity: 2, unit: 'tsk', request: 'q-9', request_status: 'open', request_name: 'mormors hemmelige krydderiblanding' },
      { item: 'sumak', quantity: 1, unit: 'tsk', request: 'q-8', request_status: 'declined', request_name: 'sumak' },
    ],
    instructions: Array.from({ length: 12 }, (_, i) => `Trin nummer ${i + 1}: ${STEPS[i % 2]} ${i % 3 === 0 ? STEPS[1] : ''}`.trim()),
  })
  let sent: Row[] = []
  await boot(page, { tweak: (w) => {
    sent = withOwn(w)
    w.rpc.own_recipes = () => [long, ...structuredClone(OWN)]
  }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.route(/\/rest\/v1\/rpc\/save_recipe/, async (route) => {
    await new Promise((r) => setTimeout(r, 800))
    await route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'MP422', message: 'recipe incomplete', details: null, hint: null }) })
  })
  await page.locator('.own-list .recipe-card', { hasText: 'Bedstemors' }).click()
  const form = dialog(page)
  await expect(form.getByLabel('Navn')).toHaveValue(/Bedstemors/)
  await form.getByText('Ingredienser').scrollIntoViewIfNeeded()
  await scrollSheet(page, 560)
  await shot(page, '15-long-lines', dark)
  const row = form.locator('.own-line', { hasText: 'Hvide bønner i tomatsauce' }).first()
  const qty = (await row.locator('.own-qty').boundingBox())!
  const name = (await row.locator('.own-pick').boundingBox())!
  expect(qty.width).toBeGreaterThan(150)
  expect(name.width).toBeGreaterThan(130)
  await expect(row.locator('.own-pick-name')).toHaveText('Hvide bønner i tomatsauce')
  expect(await row.locator('.own-pick-name').evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true)
  for (const name of ['sumak', 'mormors hemmelige krydderiblanding']) {
    await form.getByRole('button', { name: `Mere om ${name}` }).click()
    await page.getByRole('menu', { name: `Mere om ${name}` }).getByRole('menuitem', { name: 'Fjern' }).click()
  }
  await form.getByRole('button', { name: 'Gem' }).click()
  await expect(form.getByRole('alert')).toHaveText('Opskriften mangler noget.')
  await expect(form.getByRole('alert')).toBeInViewport()
  await shot(page, '16-save-failed', dark)
  expect(sent.filter((x) => x.save)).toEqual([])
})

test('the owner sees requests, change requests and the review queue in Admin', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  const { errors } = await boot(page, { tweak: (w) => { sent = withOwn(w, { admin: true }) }, hash: '#indstillinger/admin' }, false)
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
  await expect(queue).toContainText('1 valgt.')
  await shot(page, '13-admin-queue', dark)
  await queue.getByRole('checkbox', { name: 'Vælg Fiskefrikadeller' }).check()
  await expect(queue).toContainText('2 valgt.')
  await queue.getByRole('checkbox', { name: 'Vælg alle' }).check()
  await expect(queue).toContainText('3 valgt.')
  await queue.getByRole('checkbox', { name: 'Vælg alle' }).uncheck()
  await expect(queue.getByText(/valgt\./)).toHaveCount(0)
  await queue.getByRole('button', { name: 'Afvis Bedstes æblekage med en meget lang titel' }).click()
  const decline = dialog(page)
  await expect(decline.getByRole('button', { name: 'Afvis' })).toBeDisabled()
  await decline.getByLabel('Grund til familien').fill('Mangler mængder på krydderierne')
  await shot(page, '13b-admin-decline', dark)
  await decline.getByRole('button', { name: 'Afvis' }).click()
  await expect(queue.getByRole('row')).toHaveCount(3)
  expect(sent).toEqual([
    { pick: { p_ids: ['u-copy'], p_pick: true } },
    { pick: { p_ids: ['u-q'], p_pick: true } },
    { pick: { p_ids: ['u-review', 'u-q', 'u-copy'], p_pick: false } },
    { decline: { p_id: 'u-q', p_reason: 'Mangler mængder på krydderierne' } },
  ])
  expect(errors).toEqual([])
})

test('the owner reads a queued recipe and tags the picked ones from Admin', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const tagged = new Set<string>()
  const calls: Row[] = []
  const { errors } = await boot(page, { tweak: (w) => {
    withOwn(w, { admin: true })
    const queue = w.rpc.admin_review_queue as () => Row[]
    w.rpc.admin_review_queue = () => queue().filter((r) => !tagged.has(r.recipe_id as string))
  }, hash: '#indstillinger/admin' }, false)
  await page.route(/\/functions\/v1\/tag-own-recipes$/, async (route) => {
    const body = route.request().postDataJSON() as { mode: string; ids: string[] }
    calls.push(body)
    const headers = { 'access-control-allow-origin': '*' }
    if (body.mode === 'quote') return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify({ recipes: body.ids.length, usd: 0.0021, worst_usd: 0.03 }) })
    await new Promise((r) => setTimeout(r, 400))
    tagged.add('u-review')
    return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify({
      usd: 0.0019, outcomes: [{ id: 'u-review', name: 'Tirsdagssuppe' }, { id: 'u-copy', name: 'Fiskefrikadeller', error: 'Claude svarede ikke.' }],
    }) })
  })
  const queue = page.locator('section[aria-labelledby="admin-queue"]')
  await queue.scrollIntoViewIfNeeded()
  await expect(queue).toContainText('1 valgt.')
  await expect(queue).toContainText('Sidste kørsel 15.12: 3 af 3 tagget, ca. 0,07 kr. I alt ca. 0,16 kr.')
  await shot(page, '19-admin-tag-queue', dark)

  await queue.getByRole('button', { name: 'Tirsdagssuppe', exact: true }).click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { name: 'Tirsdagssuppe' })).toBeVisible()
  await expect(sheet.getByRole('heading', { name: 'Ingredienser' })).toBeVisible()
  await expect(sheet.getByText(STEPS[0])).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Favorit' })).toHaveCount(0)
  await shot(page, '20-admin-tag-recipe', dark)
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  await queue.getByRole('checkbox', { name: 'Vælg Fiskefrikadeller' }).check()
  await expect(queue).toContainText('2 valgt.')
  await queue.getByRole('button', { name: 'Tag valgte' }).click()
  const confirm = dialog(page)
  await expect(confirm.getByRole('heading', { name: 'Tag valgte?' })).toBeVisible()
  await expect(confirm).toContainText('2 opskrifter, ca. 0,01 kr')
  await shot(page, '21-admin-tag-price', dark)
  await confirm.getByRole('button', { name: 'Tag', exact: true }).click()
  await expect(queue.getByRole('status')).toHaveText('Tagger 2…')
  await expect(queue.getByRole('alert')).toHaveText('1 af 2 tagget. Fiskefrikadeller: Claude svarede ikke.')
  await expect(queue.getByRole('button', { name: 'Tirsdagssuppe', exact: true })).toHaveCount(0)
  await expect(queue.getByRole('button', { name: /^Fiskefrikadeller/ })).toBeVisible()
  await shot(page, '22-admin-tag-done', dark)
  expect(calls).toEqual([{ mode: 'quote', ids: ['u-review', 'u-copy'] }, { mode: 'run', ids: ['u-review', 'u-copy'] }])
  expect(errors).toEqual([])
})

test('after review the family sees why a recipe was sent back, and sets the chips of a tagged one', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  await boot(page, { tweak: (w) => { sent = withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  const list = page.locator('.own-list')
  await list.scrollIntoViewIfNeeded()
  await expect(list.locator('.recipe-card', { hasText: 'Kartoffelsuppe' })).toContainText('Ikke godkendt')
  await list.locator('.recipe-card', { hasText: 'Kartoffelsuppe' }).click()
  let sheet = dialog(page)
  await expect(sheet.getByText('Mangler mængder på krydderierne')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Redigér', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Send til gennemgang' })).toBeVisible()
  await shot(page, '17-sheet-declined', dark)
  await page.keyboard.press('Escape')
  await list.locator('.recipe-card', { hasText: 'Mormors frikadeller' }).click()
  sheet = dialog(page)
  const tags = sheet.getByRole('group', { name: 'Tags' })
  await expect(tags.getByRole('button', { name: 'Børnevenlig' })).toHaveAttribute('aria-pressed', 'true')
  await expect(tags.getByRole('button', { name: 'Suppe' })).toHaveAttribute('aria-pressed', 'false')
  await shot(page, '18-sheet-tagged-chips', dark)
  await tags.getByRole('button', { name: 'Suppe' }).click()
  await expect.poll(() => sent).toEqual([{ tag: { p_recipe: 'u-tagged', p_tag: 'suppe', p_value: true } }])
})

const withBread = (w: World) => {
  const sent = withOwn(w)
  w.rpc.own_recipes = () => [...structuredClone(OWN), own('u-bread', 'Rugbrød', 'draft', { meal_type: 'baking' })]
  return sent
}

test('the type chooser shows five types and folds the rest behind Flere', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  await boot(page, { tweak: (w) => { withOwn(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const types = dialog(page).getByRole('group', { name: 'Type' })
  await expect(types.getByRole('button')).toHaveText(['Hovedret', 'Tilbehør', 'Dip og sauce', 'Dessert', 'Andet', 'Flere'])
  await types.scrollIntoViewIfNeeded()
  await shot(page, '30-type-collapsed', dark)
  await types.getByRole('button', { name: 'Flere' }).click()
  await expect(types.getByRole('button', { name: 'Flere' })).toHaveCount(0)
  await expect(types.getByRole('button', { name: 'Forret' })).toBeFocused()
  await expect(types.getByRole('button')).toHaveCount(11)
  await types.getByRole('button', { name: 'Bagværk' }).click()
  await expect(types.getByRole('button', { name: 'Bagværk' })).toHaveAttribute('aria-pressed', 'true')
  await shot(page, '31-type-expanded', dark)
})

test('a recipe of a folded type opens with every type shown and its own selected', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  await boot(page, { tweak: (w) => { sent = withBread(w) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await expect(page.locator('.own-list .recipe-card', { hasText: 'Rugbrød' })).toContainText('Bagværk')
  await page.locator('.own-list .recipe-card', { hasText: 'Rugbrød' }).click()
  const form = page.getByRole('dialog', { name: 'Redigér opskrift' })
  const types = form.getByRole('group', { name: 'Type' })
  await expect(types.getByRole('button')).toHaveCount(11)
  await expect(types.getByRole('button', { name: 'Bagværk' })).toHaveAttribute('aria-pressed', 'true')
  await types.scrollIntoViewIfNeeded()
  await shot(page, '32-type-hidden-selected', dark)
  await form.getByRole('button', { name: 'Gem' }).click()
  await expect.poll(() => saves(sent).at(-1)?.meal_type).toBe('baking')
})
