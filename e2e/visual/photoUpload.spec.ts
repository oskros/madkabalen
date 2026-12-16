import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, recipesTab } from './harness'

const SHOTS = process.env.UPLOAD_SHOTS
const GPS = 'GPSLatitude 55.6761 GPSLongitude 12.5683'

const touchOf = (info: TestInfo) => Boolean(info.project.use.hasTouch)

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const width = page.viewportSize()!.width
  await page.screenshot({ path: join(SHOTS, `${width}-${info.project.use.colorScheme}-${name}.png`), animations: 'disabled', caret: 'hide' })
}

async function openFromPhoto(page: Page, info: TestInfo) {
  if (touchOf(info)) await page.setViewportSize({ width: 412, height: 915 })
  const { errors } = await boot(page, {
    tweak: (w) => {
      w.rpc.own_recipes = () => []
      w.rpc.recipe_sources = [{ host: 'egne', recipes: 0 }]
    },
    hash: '#opskrifter',
  }, false)
  await recipesTab(page, 'Egne')
  await page.getByRole('button', { name: 'Fra billede' }).click()
  return { errors, sheet: dialog(page) }
}

/** A drawn page photo with GPS in its EXIF, as a DataTransfer holding one file, the way a desktop drag hands it over. */
async function droppedPhoto(page: Page) {
  const jpeg = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1659
    c.height = 2212
    const g = c.getContext('2d')!
    g.fillStyle = '#f4efe2'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#2b3a67'
    g.font = '58px serif'
    g.fillText('Pizzasnegle', 120, 180)
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]
  }), 'base64')
  const tiff = Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0${GPS}`, 'latin1')
  const app1 = new Uint8Array([0xff, 0xe1, (tiff.length + 2) >> 8, (tiff.length + 2) & 0xff, ...tiff])
  const bytes = Buffer.from(new Uint8Array([...jpeg.slice(0, 2), ...app1, ...jpeg.slice(2)])).toString('base64')
  return page.evaluateHandle((b64) => {
    const raw = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([raw], 'IMG_0014.jpg', { type: 'image/jpeg' }))
    return dt
  }, bytes)
}

test('Fra billede says Tag billede on a phone and Vælg billede, eller træk det hertil, on a desktop', async ({ page }, info) => {
  const { errors, sheet } = await openFromPhoto(page, info)
  const word = touchOf(info) ? 'Tag billede' : 'Vælg billede'
  const other = touchOf(info) ? 'Vælg billede' : 'Tag billede'
  const hint = touchOf(info) ? '' : ' eller træk det hertil'
  await expect(sheet.locator('.photo-slot-empty')).toHaveText([word + hint, word + hint])
  await expect(sheet.locator('.photo-slot-hint')).toHaveCount(touchOf(info) ? 0 : 2)
  if (!touchOf(info)) await expect(sheet.getByRole('button', { name: 'Vælg billede eller træk det hertil' })).toHaveCount(2)
  await expect(sheet.getByText(other)).toHaveCount(0)
  await shot(page, info, '01-empty')
  expect(errors).toEqual([])
})

test('a desktop drops a page photo onto Opskriften, shrunk and without EXIF like a picked one', async ({ page }, info) => {
  test.skip(touchOf(info), 'drag and drop is a desktop gesture')
  const { errors, sheet } = await openFromPhoto(page, info)
  const slot = sheet.locator('.photo-slot').first()
  const zone = slot.locator('.photo-slot-empty')
  const dataTransfer = await droppedPhoto(page)

  await zone.dispatchEvent('dragenter', { dataTransfer })
  await zone.dispatchEvent('dragover', { dataTransfer })
  await expect(slot).toHaveClass(/dropping/)
  await expect(zone).toHaveText('Slip billedet')
  await shot(page, info, '02-drag-over')

  await zone.dispatchEvent('dragleave', { dataTransfer })
  await expect(slot).not.toHaveClass(/dropping/)
  await expect(zone).toHaveText('Vælg billede eller træk det hertil')

  await zone.dispatchEvent('dragover', { dataTransfer })
  await zone.dispatchEvent('drop', { dataTransfer })
  const img = slot.locator('.photo-slot-shot img')
  await expect(img).toBeVisible()
  await expect(slot).not.toHaveClass(/dropping/)
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([1176, 1568])
  const src = await img.getAttribute('src')
  expect(src).toMatch(/^data:image\/jpeg;base64,/)
  const bytes = Buffer.from(src!.split(',')[1], 'base64').toString('latin1')
  expect(bytes).not.toContain('Exif')
  expect(bytes).not.toContain('GPSLatitude')
  await expect(sheet.getByRole('button', { name: 'Læs opskrift' })).toBeEnabled()
  await shot(page, info, '03-dropped')

  const dish = sheet.locator('.photo-slot').nth(1)
  await dish.locator('.photo-slot-empty').dispatchEvent('dragover', { dataTransfer })
  await expect(dish).toHaveClass(/dropping/)
  await expect(slot).not.toHaveClass(/dropping/)
  expect(errors).toEqual([])
})
