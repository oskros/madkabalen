import { expect, test, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { fileURLToPath } from 'node:url'
import type { World } from './world'

type Fixture = { reading: Row & { ingredients: Row[] }; lookups: string[][]; matches: Row[] }

type Row = Record<string, unknown>

const SHOTS = process.env.FROM_PHOTO_SHOTS
const PILOT = process.env.FROM_PHOTO_PILOT ?? '/home/oar/madplan-handoff/import-pilot/photos'
const GPS = 'GPSLatitude 55.6761 GPSLongitude 12.5683'
const NAMES = ['tomatpuré', 'pepperoni', 'pizzaost', 'gær']
const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/pizzasnegle.json', import.meta.url)), 'utf8')) as Fixture

/** A page photo: the pilot's own photo of the page when it is on this machine, else a drawn stand-in, both with GPS in EXIF. */
async function pagePhoto(page: Page, file: string, text: string[]): Promise<Uint8Array> {
  const real = join(PILOT, file)
  const jpeg = existsSync(real) ? readFileSync(real) : Buffer.from(await page.evaluate((lines) => {
    const c = document.createElement('canvas')
    c.width = 1659
    c.height = 2212
    const g = c.getContext('2d')!
    g.fillStyle = '#f4efe2'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#2b3a67'
    g.font = '58px serif'
    lines.forEach((t, i) => g.fillText(t, 120, 180 + i * 78))
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]
  }, text), 'base64')
  const tiff = Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0${GPS}`, 'latin1')
  const app1 = new Uint8Array([0xff, 0xe1, (tiff.length + 2) >> 8, (tiff.length + 2) & 0xff, ...tiff])
  return new Uint8Array([...jpeg.slice(0, 2), ...app1, ...jpeg.slice(2)])
}

function asOwn(id: string, p: Row, status: string): Row {
  const lines = p.lines as Row[]
  return {
    id, name: p.name, own_status: status, meal_type: p.meal_type, servings: p.servings == null ? null : String(p.servings),
    active_minutes: p.active_minutes, passive_minutes: p.passive_minutes, pre_prep_minutes: p.pre_prep_minutes || null, pre_prep_note: null,
    ingredients: lines.map((l) => ({
      item: [l.quantity, l.unit, l.ingredient ?? l.written].filter(Boolean).join(' '), quantity: l.quantity ?? null, unit: l.unit ?? null,
      ...(l.ingredient ? { ingredient: l.ingredient } : { written: l.written }), ...(l.note ? { note: l.note } : {}), ...(l.group ? { group: l.group } : {}),
    })),
    instructions: p.steps, step_groups: p.step_groups ?? null, updated_at: '2026-12-16T10:00:00Z',
    change_request: null, main_protein: null, replaces_id: null, declined_reason: null, chips: null,
  }
}

function withImport(w: World) {
  const sent: { read: Row[]; saves: Row[]; matches: unknown[]; photos: Row[] } = { read: [], saves: [], matches: [], photos: [] }
  let saved: Row | null = null
  w.rpc.own_recipes = () => (saved ? [structuredClone(saved)] : [])
  w.rpc.recipe_sources = [{ host: 'egne', recipes: 1 }]
  w.rpc.ingredient_pick = (args: Row) => NAMES.filter((n) => n.startsWith(String(args.p_query).toLowerCase().slice(0, 4))).map((name) => ({ name }))
  w.rpc.import_match = (args: Row) => {
    sent.matches.push(args.p_lines)
    const lookups = args.p_lines as string[][]
    return lookups.length === fixture.lookups.length ? fixture.matches : lookups.map(() => ({ ingredient: null, noise: null, extras: [] }))
  }
  w.rpc.save_recipe = (args: Row, tables: Record<string, Row[]>) => {
    const p = args.p as Row
    sent.saves.push(p)
    const status = p.ready ? 'ready' : 'draft'
    saved = asOwn('u-photo', p, status)
    const row = {
      id: 'u-photo', name: p.name, source_url: null, servings: saved.servings, prep_minutes: p.active_minutes, cook_minutes: 0, passive_minutes: p.passive_minutes,
      ingredients: saved.ingredients, instructions: p.steps, step_groups: p.step_groups ?? null, image_url: null, pre_prep_minutes: null, pre_prep_note: null,
    }
    tables.recipes = [...tables.recipes.filter((r) => r.id !== 'u-photo'), row]
    return { id: 'u-photo', own_status: status, updated_at: '2026-12-16T10:00:00Z', wants_ready: false }
  }
  let photoAt: string | null = null
  w.rpc.recipe_photo = (args: Row) => ({ recipe_id: args.p_recipe, path: `h-visual/${args.p_recipe}`, updated_at: photoAt })
  w.rpc.set_recipe_photo = (args: Row) => {
    sent.photos.push(args)
    photoAt = args.p_on ? '2026-12-16T10:00:00Z' : null
    return args.p_on ? { recipe_id: args.p_recipe, path: `h-visual/${args.p_recipe}`, updated_at: '2026-12-16T10:00:00Z' } : null
  }
  return sent
}

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `412-${dark ? 'dark' : 'light'}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

test('Fra billede reads Pizzasnegle from a page photo into a draft to check, with sections and the dish photo', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent!: ReturnType<typeof withImport>
  const { errors, files } = await boot(page, { tweak: (w) => { sent = withImport(w) }, hash: '#opskrifter' }, false)
  await page.route('**/functions/v1/recipe-from-photo', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    sent.read.push(route.request().postDataJSON() as Row)
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ reading: fixture.reading, usd: 0.06 }) })
  })

  const entry = page.getByRole('button', { name: 'Fra billede' })
  await entry.scrollIntoViewIfNeeded()
  await expect(entry).toBeVisible()
  await shot(page, '01-entry', dark)

  await entry.click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('button', { name: 'Læs opskrift' })).toBeDisabled()
  await shot(page, '02-capture-empty', dark)

  const recipePage = await pagePhoto(page, '14.jpg', ['Pizzasnegle', 'DEJ', '50 g gær', '3 dl lunkent vand'])
  const dishPage = await pagePhoto(page, '13.jpg', ['(billeder)'])
  await sheet.getByLabel('Opskriften').setInputFiles({ name: 'IMG_0014.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(recipePage) as never })
  await sheet.getByLabel('Billede af retten').setInputFiles({ name: 'IMG_0013.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(dishPage) as never })
  await expect(sheet.locator('.photo-slot-shot img')).toHaveCount(2)
  await shot(page, '03-capture', dark)

  await sheet.getByRole('button', { name: 'Læs opskrift' }).click()
  const form = dialog(page)
  await expect(form.getByRole('heading', { name: 'Tjek opskrift' })).toBeVisible()

  const body = sent.read[0] as { page: Row; dish: Row }
  expect([body.page.width, body.page.height]).toEqual([1176, 1568])
  expect([body.dish.width, body.dish.height]).toEqual([1176, 1568])
  for (const img of [body.page, body.dish]) {
    expect(img.type).toBe('image/jpeg')
    const bytes = Buffer.from(img.data as string, 'base64').toString('latin1')
    expect(bytes).not.toContain('Exif')
    expect(bytes).not.toContain('GPSLatitude')
  }
  expect(sent.matches[0]).toEqual(fixture.lookups)

  const draft = sent.saves[0]
  expect(draft).toMatchObject({ name: 'Pizzasnegle', servings: null, ready: false })
  expect((draft.lines as Row[])[0]).toEqual({ quantity: 50, unit: 'g', group: 'DEJ', ingredient: 'gær' })
  expect((draft.lines as Row[])[5]).toEqual({ quantity: 1, unit: 'dåse', group: 'FYLD', written: 'tomatpuré (ca. 140g)' })
  expect((draft.step_groups as (string | null)[]).slice(0, 2)).toEqual(['DEJ', 'DEJ'])
  expect(sent.photos).toEqual([{ p_recipe: 'u-photo', p_on: true }])
  const crop = files.get('recipe-photos/h-visual/u-photo')!
  expect(crop.type).toBe('image/webp')

  await expect(form.getByRole('figure', { name: 'Siden' })).toBeVisible()
  await expect(form.getByRole('radio', { name: 'Billede 2' })).toHaveAttribute('aria-checked', 'true')
  await expect(form.getByRole('radio', { name: 'Ingen billede' })).toHaveAttribute('aria-checked', 'false')
  await expect(form.getByLabel('Navn')).toHaveValue('Pizzasnegle')
  await expect(form.locator('.own-guess')).toHaveCount(4)
  await shot(page, '04-check', dark)

  await form.getByRole('radiogroup', { name: 'Billede af retten' }).scrollIntoViewIfNeeded()
  await shot(page, '05-dish-picker', dark)

  await expect(form.getByLabel('Afsnit', { exact: true }).first()).toHaveValue('DEJ')
  await expect(form.getByLabel('Afsnit', { exact: true }).nth(1)).toHaveValue('FYLD')
  await form.getByLabel('Afsnit', { exact: true }).nth(1).scrollIntoViewIfNeeded()
  await shot(page, '06-sections', dark)

  const doubt = form.getByRole('button', { name: 'Ret derneæst til dernæst' })
  await doubt.scrollIntoViewIfNeeded()
  await expect(form.locator('.own-doubt mark')).toHaveText(['derneæst'])
  await shot(page, '07-doubt', dark)
  await doubt.click()
  await expect(form.getByRole('textbox', { name: 'Trin 9' })).toHaveValue(/^Hak dernæst pepperoni/)
  await expect(form.locator('.own-doubt')).toHaveCount(0)

  await form.getByRole('button', { name: 'Gem' }).click()
  await expect(form.getByText('Vælg antal personer')).toBeVisible()
  await form.getByRole('button', { name: 'Flere personer' }).click()
  await expect(form.locator('#own-servings ~ .stepper output')).toHaveText('4')

  for (const name of ['tomatpuré', 'pepperoni']) {
    const search = form.getByRole('combobox', { name: new RegExp(`^Skift ${name}`) })
    await search.click()
    await form.getByRole('button', { name: new RegExp(`^Tilføj ${name}`, 'i') }).first().click()
  }
  await expect(form.locator('.own-pick-name', { hasText: 'Tomatpuré' })).toBeVisible()

  for (const name of ['peber', 'oregano']) await expect(form.getByRole('combobox', { name: `Enhed ${name}`, exact: true })).toHaveValue('efter smag')
  await form.getByRole('combobox', { name: 'Enhed peber', exact: true }).scrollIntoViewIfNeeded()
  await shot(page, '10-efter-smag', dark)

  await form.getByRole('button', { name: 'Gem' }).click()
  await expect.poll(() => sent.saves.at(-1)?.ready).toBe(true)
  const ready = sent.saves.at(-1)!
  expect(ready).toMatchObject({ ready: true, servings: 4 })
  expect((ready.lines as Row[]).every((l) => l.ingredient)).toBe(true)

  const editor = page.getByRole('dialog', { name: 'Redigér opskrift' })
  if (await editor.isVisible()) await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.own-shelf .recipe-card', { hasText: 'Pizzasnegle' }).click()
  const saved = dialog(page)
  await expect(saved.getByRole('heading', { name: 'Pizzasnegle' })).toBeVisible()
  await expect(saved.locator('.ing-group').first()).toHaveText('Dej')
  await expect(saved.locator('h4.step-group').first()).toHaveText('Dej')
  await shot(page, '08-saved', dark)
  await saved.locator('h4.step-group').nth(1).scrollIntoViewIfNeeded()
  await shot(page, '09-saved-steps', dark)
  expect(errors).toEqual([])
})

test('Fra billede is off for a member who turned Sous off', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors } = await boot(page, {
    tweak: (w) => {
      withImport(w)
      w.tables.person_prefs[0].chat_off = true
    },
    hash: '#opskrifter',
  }, false)
  const entry = page.getByRole('button', { name: 'Fra billede' })
  await entry.scrollIntoViewIfNeeded()
  await expect(entry).toBeDisabled()
  await expect(page.locator('#own-sous-off')).toHaveText('Fra billede kræver Sous. Slå Sous til under Indstillinger.')
  await shot(page, '11-off-member', dark)
  expect(errors).toEqual([])
})

test('Fra billede is off for a family without Sous', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors } = await boot(page, {
    tweak: (w) => {
      withImport(w)
      w.tables.households[0].llm_enabled = false
    },
    hash: '#opskrifter',
  }, false)
  const entry = page.getByRole('button', { name: 'Fra billede' })
  await entry.scrollIntoViewIfNeeded()
  await expect(entry).toBeDisabled()
  await expect(page.locator('#own-sous-off')).toHaveText('Fra billede kræver Sous.')
  await shot(page, '12-off-family', dark)
  expect(errors).toEqual([])
})

test('Admin shows what Claude has cost per feature, in kroner and dollars', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors } = await boot(page, {
    tweak: (w) => {
      w.rpc.is_admin = true
      for (const fn of ['admin_allowlist', 'admin_user_stats', 'admin_family_stats', 'admin_ingredient_requests', 'admin_change_requests', 'admin_review_queue', 'admin_tagging_runs']) w.rpc[fn] = []
      w.rpc.admin_llm_spend = [
        { feature: 'sous', today_usd: 0.0412, week_usd: 0.3871, month_usd: 1.9025, all_usd: 6.1188 },
        { feature: 'photo', today_usd: 0.0921, week_usd: 0.0921, month_usd: 0.0921, all_usd: 0.0921 },
        { feature: 'tagging', today_usd: 0, week_usd: 0.0108, month_usd: 0.0251, all_usd: 0.0251 },
      ]
    },
    hash: '#indstillinger/admin',
  }, false)
  const section = page.locator('section[aria-labelledby="admin-spend"]')
  await section.scrollIntoViewIfNeeded()
  await expect(section.getByRole('rowheader', { name: 'I alt' })).toBeVisible()
  await expect(section.locator('tbody tr').nth(1)).toContainText('0,60 kr')
  await expect(section.locator('tfoot')).toContainText('41 kr')
  await expect(section.locator('tfoot td').last()).toHaveAttribute('title', '$6,24')
  await shot(page, '13-admin-spend', dark)
  expect(errors).toEqual([])
})
