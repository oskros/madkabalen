import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.DIET_SHOTS

const VEGETARIAN_AND_EGG = (w: World) => {
  w.tables.households = w.tables.households.map((h) => ({ ...h, avoid_groups: ['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'egg'], allergies: ['celery'] }))
}

const sized = (page: Page, phone: boolean) => page.setViewportSize(phone ? { width: 412, height: 915 } : { width: 1280, height: 800 })

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  if (page.viewportSize()!.width >= 760) await page.getByRole('heading', { name: 'Aftensmad' }).evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await page.addStyleTag({ content: '@media (max-width: 759px) { .bar { display: none; } }' })
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: page.viewportSize()!.width < 760, animations: 'disabled', caret: 'hide' })
}

/** Probes each control's hit area with elementFromPoint from its centre outwards, so a pseudo-element or wrapping label counts. */
async function tapTargetsOk(page: Page) {
  const controls = page.locator('.diet').locator('button, input, select')
  const small: string[] = []
  for (const c of await controls.all()) {
    if (!(await c.isVisible())) continue
    await c.scrollIntoViewIfNeeded()
    const hit = await c.evaluate((e) => {
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const r = e.getBoundingClientRect()
      const x0 = r.left + r.width / 2
      const y0 = r.top + r.height / 2
      const mine = (x: number, y: number) => {
        const at = document.elementFromPoint(x, y)
        return !!at && (e.contains(at) || !!e.closest('label')?.contains(at))
      }
      const reach = (dx: number, dy: number) => {
        let n = 0
        while (n < 60 && mine(x0 + dx * (n + 1), y0 + dy * (n + 1))) n++
        return n
      }
      return { w: reach(-1, 0) + reach(1, 0) + 1, h: reach(0, -1) + reach(0, 1) + 1, name: e.getAttribute('aria-label') || e.textContent?.trim() || e.tagName }
    })
    if (hit.w < 44 || hit.h < 44) small.push(`${hit.name}: ${hit.w}x${hit.h}`)
  }
  expect(small, 'tap targets under 44 px').toEqual([])
}

const unfold = (page: Page, row: string) => page.getByRole('button', { name: new RegExp(`^${row}`) }).click()

test('Madplan settings folded: one row each for Kost, Spiser ikke and Allergier', async ({ page, isMobile }, info) => {
  test.skip(!isMobile || info.project.use.colorScheme === 'dark', 'phone light only')
  await sized(page, true)
  await boot(page, { hash: '#indstillinger/madplan' }, false)
  await expect(page.getByRole('button', { name: /^Kost/ })).toContainText('Alt')
  await expect(page.getByRole('button', { name: /^Spiser ikke/ })).toContainText('Koriander')
  await expect(page.getByRole('button', { name: /^Allergier/ })).toContainText('Ingen')
  await tapTargetsOk(page)
  await shot(page, '412-light')
})

test('Madplan settings unfolded, with Vegetar, one more exclusion and an allergy', async ({ page, isMobile }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  test.skip(isMobile ? !dark : dark, 'phone dark and desktop light')
  await sized(page, isMobile)
  await boot(page, { hash: '#indstillinger/madplan', tweak: VEGETARIAN_AND_EGG }, !isMobile)
  for (const row of ['Kost', 'Spiser ikke', 'Allergier']) await unfold(page, row)
  await expect(page.getByRole('group', { name: 'Allergier' }).getByRole('checkbox', { name: 'Selleri' })).toBeChecked()
  await tapTargetsOk(page)
  await shot(page, isMobile ? '412-dark-open' : '1280-light-open')
})

test('the rows unfold: Kost stays picked with one more exclusion, and switching keeps the extra', async ({ page, isMobile }, info) => {
  test.skip(info.project.use.colorScheme === 'dark', 'light only')
  await sized(page, isMobile)
  const { tables } = await boot(page, { hash: '#indstillinger/madplan', tweak: VEGETARIAN_AND_EGG }, !isMobile)
  await expect(page.getByRole('button', { name: /^Kost/ })).toContainText('Vegetar')
  await expect(page.getByRole('button', { name: /^Spiser ikke/ })).toContainText('Æg, Koriander')
  await expect(page.getByRole('button', { name: /^Allergier/ })).toContainText('Selleri')
  await unfold(page, 'Spiser ikke')
  const skip = page.getByRole('group', { name: 'Spiser ikke' })
  await expect(skip.getByRole('checkbox', { name: 'Fisk Dækket af Vegetar' })).toBeDisabled()
  await expect(skip.getByRole('checkbox', { name: 'Fisk Dækket af Vegetar' })).toBeChecked()
  await expect(skip.getByRole('checkbox', { name: 'Æg' })).toBeChecked()
  await tapTargetsOk(page)
  if (isMobile) await shot(page, '412-spiser-ikke-open')
  await unfold(page, 'Spiser ikke')
  await unfold(page, 'Kost')
  await expect(page.getByRole('group', { name: 'Kost' }).getByRole('radio', { name: /Vegetar/ })).toBeChecked()
  if (isMobile) await shot(page, '412-kost-open')
  await unfold(page, 'Spiser ikke')
  await page.getByRole('group', { name: 'Kost' }).getByRole('radio', { name: /Pescetar/ }).check()
  await expect(skip.getByRole('checkbox', { name: 'Fisk' })).toBeEnabled()
  await expect(skip.getByRole('checkbox', { name: 'Æg' })).toBeChecked()
  await expect.poll(() => tables.households[0].avoid_groups).toEqual(['red_meat', 'poultry', 'pork', 'egg'])
})

test('Vegansk locks every animal group but Honning, which is ticked and can be unticked', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'phone only')
  await page.setViewportSize({ width: 390, height: 844 })
  const { tables } = await boot(page, { hash: '#indstillinger/madplan' }, false)
  await unfold(page, 'Kost')
  await unfold(page, 'Spiser ikke')
  await page.getByRole('group', { name: 'Kost' }).getByRole('radio', { name: /Vegansk/ }).check()
  const skip = page.getByRole('group', { name: 'Spiser ikke' })
  for (const g of ['Fisk', 'Skaldyr', 'Rødt kød', 'Fjerkræ', 'Svinekød', 'Mælkeprodukter', 'Æg']) await expect(skip.getByRole('checkbox', { name: `${g} Dækket af Vegansk` })).toBeDisabled()
  const honey = skip.getByRole('checkbox', { name: 'Honning Valgfri i Vegansk' })
  await expect(honey).toBeEnabled()
  await expect(honey).toBeChecked()
  await expect.poll(() => tables.households[0].avoid_groups).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg', 'honey'])
  await skip.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shot(page, `390-${info.project.use.colorScheme}-vegansk-honning-til`)
  await honey.uncheck()
  await expect.poll(() => tables.households[0].avoid_groups).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg'])
  await expect(page.getByRole('group', { name: 'Kost' }).getByRole('radio', { name: /Vegansk/ })).toBeChecked()
  await expect(page.getByRole('button', { name: /^Kost/ })).toContainText('Vegansk')
  await tapTargetsOk(page)
  await skip.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shot(page, `390-${info.project.use.colorScheme}-vegansk-honning-fra`)
  await page.getByRole('group', { name: 'Kost' }).getByRole('radio', { name: /Vegetar/ }).check()
  await expect.poll(() => tables.households[0].avoid_groups).toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork'])
})
