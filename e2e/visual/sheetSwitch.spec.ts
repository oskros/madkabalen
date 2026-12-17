import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SHEET_SWITCH_SHOTS

const PORTRAIT = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 8 12"><rect width="8" height="12" fill="#c9a66b"/><circle cx="4" cy="7" r="3" fill="#6b8f4e"/></svg>'

const slot16 = (w: World) => w.tables.plan_slots.find((s) => s.plan_id === 'p-uge51' && s.date === '2026-12-16')!

const wideOf = (info: TestInfo) => !info.project.use.hasTouch

async function shot(page: Page, info: TestInfo, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const theme = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await page.screenshot({ path: join(SHOTS, `${name}-${theme}.png`), animations: 'disabled', caret: 'hide' })
}

const box = (page: Page, selector: string) => dialog(page).locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect()
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, mid: r.top + r.height / 2, height: r.height, width: r.width }
})

for (const width of [412]) {
  test(`on a ${width} px phone the Ret and Tilbehør switch sits in the sheet's top bar beside the X`, async ({ page }, info) => {
    test.skip(wideOf(info), 'phones; desktop shows the dinner cards')
    await page.setViewportSize({ width, height: 915 })
    const { errors } = await boot(page, { hash: '#madplan/p-uge51' }, false)
    await page.route(/^https:\/\/img\.visual\.test\/pastasalat\.svg/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PORTRAIT }))
    await page.locator('.dish', { hasText: 'Porretærte med gedeost' }).click()
    const sheet = dialog(page)
    const tabs = sheet.getByRole('tablist', { name: 'Retter' })
    await expect(tabs.getByRole('tab', { name: /^Ret/ })).toHaveAttribute('aria-selected', 'true')
    await expect(sheet.locator('.dish-photo.cover, .dish-photo.contain')).toBeVisible()
    await shot(page, info, `${width}-ret`)

    await tabs.getByRole('tab', { name: /^Tilbehør/ }).click()
    await expect(sheet.getByRole('heading', { level: 2, name: 'Pastasalat med pesto' })).toBeVisible()
    await expect(sheet.locator('.dish-photo.cover, .dish-photo.contain')).toBeVisible()
    await shot(page, info, `${width}-tilbehoer`)

    expect(await tabs.locator('svg').count(), 'only the chosen tab carries a check; the badge names the kind').toBe(1)
    await expect(tabs.getByRole('tab', { selected: true }).locator('svg')).toHaveCount(1)
    const list = await box(page, '[role="tablist"]')
    const x = await box(page, '.sheet-float-x')
    expect(Math.abs(list.mid - x.mid), 'the switch shares the close button\'s row').toBeLessThanOrEqual(4)
    expect(list.right, 'the switch stops before the close button').toBeLessThanOrEqual(x.left)
    expect(list.height, 'the switch is a full-size control').toBeGreaterThanOrEqual(44)
    expect(x.left - list.right, 'the switch fills the room beside the close button').toBeLessThanOrEqual(12)
    const [label, body] = await tabs.getByRole('tab').first().evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(document.body).fontSize])
    expect(label, 'labels at body size').toBe(body)
    for (const tab of await tabs.getByRole('tab').all()) {
      const reach = await tab.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const hit = getComputedStyle(el, '::before')
        return hit.content !== 'none' && hit.position === 'absolute' ? r.height - 2 * parseFloat(hit.top) : r.height
      })
      expect(reach, 'tab target').toBeGreaterThanOrEqual(44)
    }

    expect(errors).toEqual([])
  })
}

const STAPLE_EVENINGS: [string, (w: World) => void][] = [
  ['kun-basis', (w) => { slot16(w).staple_id = 'ris' }],
  ['alle-tre', (w) => { Object.assign(slot16(w), { staple_id: 'ris', side_id: 'groen-salat' }) }],
]

for (const [name, tweak] of STAPLE_EVENINGS) {
  test(`on a phone the staple is a line in the top bar that opens the staple (${name})`, async ({ page }, info) => {
    test.skip(wideOf(info), 'phones; desktop shows the staple as a card')
    await page.setViewportSize({ width: 412, height: 915 })
    const { errors } = await boot(page, { hash: '#madplan/p-uge51', tweak }, false)
    await page.locator('li.day[data-date="2026-12-16"] .dish').first().click()
    const sheet = dialog(page)
    await expect(sheet.getByRole('heading', { level: 2, name: 'Chili sin carne' })).toBeVisible()
    await expect(sheet.getByRole('tablist', { name: 'Retter' })).toHaveCount(name === 'alle-tre' ? 1 : 0)
    const line = sheet.getByRole('button', { name: 'Tilbehør: Ris, 300 g' })
    await expect(line).toHaveText('+ Ris · 300 g')
    const staple = await box(page, '.staple-link')
    const x = await box(page, '.sheet-float-x')
    const photo = await box(page, '.dish-photo')
    expect(staple.height, 'line target').toBeGreaterThanOrEqual(44)
    expect(staple.bottom, 'the line sits above the photo').toBeLessThanOrEqual(photo.top)
    if (name === 'alle-tre') expect(staple.top, 'the line sits under the switch').toBeGreaterThanOrEqual((await box(page, '[role="tablist"]')).bottom)
    else expect(Math.abs(staple.mid - x.mid), 'alone, the line shares the close button\'s row').toBeLessThanOrEqual(4)
    await shot(page, info, `staple-${name}`)

    await line.click()
    const stapleSheet = page.getByRole('dialog', { name: 'Tilbehør' })
    await expect(stapleSheet).toBeVisible()
    await expect(stapleSheet.getByText('Ris', { exact: true })).toBeVisible()
    await expect(stapleSheet.getByText('300 g')).toBeVisible()
    await expect(stapleSheet.getByText('Kog efter posen, ca. 12 min.')).toBeVisible()
    expect(errors).toEqual([])
  })
}
