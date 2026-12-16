import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

const SHOTS = process.env.OWN_SHOTS
const HOME = 'h-visual'
const GPS = 'GPSLatitude 55.6761 GPSLongitude 12.5683'

const own = (id: string, name: string, own_status: string, extra: Row = {}): Row => ({
  id, name, own_status, meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 20, pre_prep_minutes: null, pre_prep_note: null,
  ingredients: [{ item: '500 g hakket svinekød', quantity: 500, unit: 'g', ingredient: 'hakket svinekød' }, { item: '1 løg', quantity: 1, unit: null, ingredient: 'løg' }],
  instructions: ['Rør farsen med løg, æg og mel.', 'Steg frikadellerne gyldne på panden.'], updated_at: '2026-12-08T18:00:00Z',
  change_request: null, main_protein: 'pork', replaces_id: null, declined_reason: null, chips: null, ...extra,
})

const OWN = [
  own('u-tagged', 'Mormors frikadeller', 'tagged', { chips: { suppe: false, boernevenlig: true } }),
  own('u-ready', 'Linsedal', 'ready', { main_protein: 'plant' }),
]

const DISH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 160 120">
<rect width="160" height="120" fill="#8a5a3b"/><circle cx="80" cy="62" r="46" fill="#f4efe6"/><circle cx="80" cy="62" r="36" fill="#e9e2d4"/>
<circle cx="68" cy="56" r="11" fill="#7a4a24"/><circle cx="90" cy="52" r="10" fill="#6e4220"/><circle cx="84" cy="72" r="11" fill="#7f4f28"/>
<path d="M58 76q10 8 22 4" stroke="#5a8a3a" stroke-width="4" fill="none"/></svg>`

function withPhotos(w: World, photos: Record<string, string>) {
  const sent: Row[] = []
  const at = (id: string) => photos[id] ?? null
  w.rpc.own_recipes = () => structuredClone(OWN)
  w.rpc.recipe_sources = [{ host: 'egne', recipes: OWN.length }]
  w.rpc.ingredient_pick = []
  w.rpc.save_recipe = (args: Row) => {
    const p = args.p as Row
    sent.push({ save: p })
    return { id: (p.id as string | null) ?? 'u-new', own_status: 'draft', updated_at: '2026-12-09T15:00:00Z', wants_ready: false }
  }
  w.rpc.recipe_photo = (args: Row) => {
    const id = args.p_recipe as string
    return { recipe_id: id, path: `${HOME}/${id}`, updated_at: at(id) }
  }
  w.rpc.set_recipe_photo = (args: Row) => {
    sent.push({ photo: args })
    const id = args.p_recipe as string
    if (args.p_on) photos[id] = `2026-12-09T15:0${Object.keys(photos).length}:00Z`
    else delete photos[id]
    return args.p_on ? { recipe_id: id, path: `${HOME}/${id}`, updated_at: photos[id] } : null
  }
  w.tables.recipes.push(...OWN.map((r) => ({
    id: r.id, name: r.name, source_url: null, servings: r.servings, prep_minutes: 30, cook_minutes: 0, passive_minutes: 20, ingredients: r.ingredients,
    instructions: r.instructions, step_groups: null, image_url: null, pre_prep_minutes: null, pre_prep_note: null,
  })))
  return sent
}

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `412-${dark ? 'dark' : 'light'}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

/** A 3000 x 2000 phone-style JPEG carrying an EXIF block with a home's GPS position. */
async function phonePhoto(page: Page): Promise<Uint8Array> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 3000
    c.height = 2000
    const g = c.getContext('2d')!
    const bg = g.createLinearGradient(0, 0, 3000, 2000)
    bg.addColorStop(0, '#6b4a2f')
    bg.addColorStop(1, '#a87a52')
    g.fillStyle = bg
    g.fillRect(0, 0, 3000, 2000)
    g.fillStyle = '#f3eee4'
    g.beginPath()
    g.arc(1500, 1000, 820, 0, Math.PI * 2)
    g.fill()
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = `hsl(${20 + ((i * 37) % 40)}, 55%, ${25 + ((i * 13) % 30)}%)`
      g.fillRect((i * 911) % 3000, (i * 577) % 2000, 18, 18)
    }
    for (const [x, y] of [[1300, 900], [1650, 850], [1550, 1180]]) {
      g.fillStyle = '#7a4a24'
      g.beginPath()
      g.arc(x, y, 190, 0, Math.PI * 2)
      g.fill()
    }
    return c.toDataURL('image/jpeg', 0.95).split(',')[1]
  })
  const jpeg = Buffer.from(b64, 'base64')
  const tiff = Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0${GPS}`, 'latin1')
  const app1 = new Uint8Array([0xff, 0xe1, (tiff.length + 2) >> 8, (tiff.length + 2) & 0xff, ...tiff])
  return new Uint8Array([...jpeg.slice(0, 2), ...app1, ...jpeg.slice(2)])
}

test.use({ viewport: { width: 412, height: 915 } })

test('a new recipe takes a photo, shrunk on the phone with no EXIF, and loses it again', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  let sent: Row[] = []
  const { errors, files } = await boot(page, { tweak: (w) => { sent = withPhotos(w, {}) }, hash: '#opskrifter' }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Ny opskrift' }).click()
  const form = dialog(page)
  await expect(form.getByRole('button', { name: 'Tilføj billede' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Fjern billede' })).toHaveCount(0)
  await shot(page, '01-form-no-photo', dark)

  await form.getByLabel('Navn').fill('Farmors frikadeller')
  const original = await phonePhoto(page)
  expect(Buffer.from(original).toString('latin1')).toContain(GPS)
  await form.getByLabel('Billede').setInputFiles({ name: 'IMG_2041.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(original) as never })

  const preview = form.locator('.own-photo-img')
  await expect(preview).toBeVisible()
  await expect(form.getByRole('button', { name: 'Skift billede' })).toBeVisible()
  const stored = files.get(`recipe-photos/${HOME}/u-new`)!
  expect(stored.type).toBe('image/webp')
  expect(stored.body.length).toBeLessThanOrEqual(400_000)
  const bytes = Buffer.from(stored.body).toString('latin1')
  expect(bytes.slice(0, 4)).toBe('RIFF')
  expect(bytes).not.toContain('Exif')
  expect(bytes).not.toContain('GPSLatitude')
  await expect.poll(() => preview.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1600, 1067])
  expect(sent.filter((x) => x.save)).toHaveLength(1)
  expect(sent.filter((x) => x.photo)).toEqual([{ photo: { p_recipe: 'u-new', p_on: true } }])
  await shot(page, '02-form-photo', dark)

  await form.getByRole('button', { name: 'Fjern billede' }).click()
  await dialog(page).getByRole('button', { name: 'Fjern', exact: true }).click()
  await expect(form.getByRole('button', { name: 'Tilføj billede' })).toBeVisible()
  await expect(form.locator('.own-photo-img')).toHaveCount(0)
  expect(files.has(`recipe-photos/${HOME}/u-new`)).toBe(false)
  expect(sent.filter((x) => x.photo).at(-1)).toEqual({ photo: { p_recipe: 'u-new', p_on: false } })
  expect(errors).toEqual([])
})

test('a locked recipe shows its photo in the sheet header and can still change it', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { errors } = await boot(page, {
    tweak: (w) => {
      withPhotos(w, { 'u-tagged': '2026-12-08T19:00:00Z' })
      w.files = { [`recipe-photos/${HOME}/u-tagged`]: { body: DISH_SVG, type: 'image/svg+xml' } }
    },
    hash: '#opskrifter',
  }, false)
  await recipesTab(page, 'Egne')
  await page.locator('.own-list .recipe-card', { hasText: 'Mormors frikadeller' }).click()
  const sheet = dialog(page)
  const photo = sheet.locator('.dish-photo-img')
  await expect(photo).toBeVisible()
  await expect(photo).toHaveAttribute('src', /\/storage\/v1\/object\/sign\/recipe-photos\/h-visual\/u-tagged\?token=/)
  await expect(sheet.locator('.photo-credit')).toHaveCount(0)
  await expect(sheet.getByRole('button', { name: 'Skift billede' })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Bed om ændring' })).toBeVisible()
  await shot(page, '03-sheet-header', dark)

  await page.keyboard.press('Escape')
  await page.locator('.own-list .recipe-card', { hasText: 'Linsedal' }).click()
  await expect(dialog(page).getByText('Rør farsen med løg, æg og mel.')).toBeVisible()
  await expect(dialog(page).locator('.dish-photo')).toHaveCount(0)
  await expect(dialog(page).getByRole('button', { name: 'Tilføj billede' })).toHaveCount(0)
  expect(errors).toEqual([])
})
