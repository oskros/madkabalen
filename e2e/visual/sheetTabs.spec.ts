import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { GREEN_RECIPES, GREENS, SALAD_REASON, STAPLE_RECIPES, STAPLES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SHEET_TABS_SHOTS

const DAY = '2026-12-16'

function withEvening(slot: Row) {
  return (w: World) => {
    for (const s of GREENS) if (!STAPLES.some((x) => x.id === s.id)) STAPLES.push({ ...s, category: 'vegetable' })
    w.rpc.household_staples = STAPLES.map(({ category: _, ...s }) => s)
    for (const r of GREEN_RECIPES) if (!STAPLE_RECIPES.some((x) => x.id === r.id)) STAPLE_RECIPES.push(r)
    w.tables.recipes.push(...structuredClone(GREEN_RECIPES))
    Object.assign(w.tables.plan_slots.find((s) => s.plan_id === 'p-uge51' && s.date === DAY)!, slot)
  }
}

const EVENINGS: { name: string; slot: Row; tabs: string[] }[] = [
  { name: 'kartofler-salat', slot: { staple_id: 'kartofler', topping_id: 'simpel-salat' }, tabs: ['Ret', 'Kartofler', 'Salat'] },
  { name: 'tilbehoer-fritter', slot: { staple_id: 'ovnfritter', side_id: 'groen-salat' }, tabs: ['Ret', 'Tilbehør', 'Fritter'] },
  { name: 'tilbehoer-broed-bacon', slot: { staple_id: 'groft-broed', side_id: 'groen-salat', topping_id: 'bacon' }, tabs: ['Ret', 'Tilbehør', 'Brød', 'Bacon'] },
]

const themeOf = (info: TestInfo) => (info.project.use.colorScheme === 'dark' ? 'dark' : 'light')

async function shot(page: Page, info: TestInfo, name: string, clip?: { height: number }) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const width = page.viewportSize()!.width
  await page.screenshot({ path: join(SHOTS, `${name}-${themeOf(info)}.png`), animations: 'disabled', caret: 'hide', ...(clip ? { clip: { x: 0, y: 0, width, height: clip.height } } : {}) })
}

const box = (page: Page, selector: string) => dialog(page).locator(selector).first().evaluate((el) => {
  const r = el.getBoundingClientRect()
  return { left: r.left, right: r.right, mid: r.top + r.height / 2, bottom: r.bottom }
})

for (const width of [360, 412]) {
  for (const evening of EVENINGS) {
    test(`on a ${width} px phone every tab of the dinner reads in full beside the X (${evening.name})`, async ({ page }, info) => {
      test.skip(!info.project.use.hasTouch, 'phones; desktop shows the dinner cards')
      await page.setViewportSize({ width, height: 800 })
      const { errors, unknown } = await boot(page, { hash: '#madplan/p-uge51', tweak: withEvening(evening.slot) }, false)
      await page.locator(`li.day[data-date="${DAY}"] .dish`).first().click()
      const sheet = dialog(page)
      const tabs = sheet.getByRole('tablist', { name: 'Retter' })
      await expect(tabs.getByRole('tab')).toHaveText(evening.tabs)
      await page.evaluate(() => document.fonts.ready)
      for (const [i, label] of evening.tabs.entries()) {
        await tabs.getByRole('tab').nth(i).click()
        await expect(tabs.getByRole('tab', { selected: true })).toHaveText(label)
        const cut = await tabs.locator('.dish-tab-text').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 0.5).map((e) => e.textContent))
        expect(cut, `labels cut off with ${label} chosen`).toEqual([])
        const list = await box(page, '[role="tablist"]')
        const x = await box(page, '.sheet-float-x')
        expect(list.right, 'the switch stops before the close button').toBeLessThanOrEqual(x.left)
        expect(await tabs.evaluate((e) => e.scrollWidth <= e.clientWidth + 0.5), 'the row does not scroll').toBe(true)
        for (const tab of await tabs.getByRole('tab').all()) {
          const h = await tab.evaluate((el) => {
            const r = el.getBoundingClientRect(), before = getComputedStyle(el, '::before')
            return r.height - 2 * parseFloat(before.top)
          })
          expect(h, 'tab target').toBeGreaterThanOrEqual(44)
        }
        if (i === evening.tabs.length - 1 || i === 0) await shot(page, info, `tabs-${width}-${evening.name}-${i === 0 ? 'ret' : 'sidste'}`, { height: 72 })
      }
      expect([...unknown], 'calls the mock does not answer').toEqual([])
      expect(errors).toEqual([])
    })
  }

  test(`on a ${width} px phone the salad shakes its dressing with honey and dijon, and says why behind the (i)`, async ({ page }, info) => {
    test.skip(!info.project.use.hasTouch, 'phones')
    await page.setViewportSize({ width, height: 900 })
    const { errors } = await boot(page, { hash: '#madplan/p-uge51', tweak: withEvening(EVENINGS[0].slot) }, false)
    await page.locator(`li.day[data-date="${DAY}"] .dish`).first().click()
    const sheet = dialog(page)
    await sheet.getByRole('tablist', { name: 'Retter' }).getByRole('tab', { name: 'Tilbehør: Simpel salat' }).click()
    await expect(sheet.getByRole('heading', { level: 2, name: 'Simpel salat' })).toBeVisible()
    await expect(sheet.locator('.ing')).toContainText('honning')
    await expect(sheet.locator('.ing')).toContainText('dijonsennep')
    await expect(sheet.locator('.method')).toContainText('ryst den i 5 sek.')
    await expect(sheet.getByText(/^Vis original/)).toHaveCount(0)
    await sheet.getByRole('button', { name: 'Hvorfor trin 3' }).scrollIntoViewIfNeeded()
    await sheet.getByRole('button', { name: 'Hvorfor trin 3' }).click()
    await expect(page.getByRole('note')).toHaveText(SALAD_REASON)
    await shot(page, info, `salat-${width}`)
    expect(errors).toEqual([])
  })

  test(`on a ${width} px phone an evening without honey opens the salad made with agave`, async ({ page }, info) => {
    test.skip(!info.project.use.hasTouch, 'phones')
    await page.setViewportSize({ width, height: 900 })
    const { errors } = await boot(page, { hash: '#madplan/p-uge51', tweak: withEvening({ staple_id: 'kartofler', topping_id: 'simpel-salat-vegansk' }) }, false)
    await page.locator(`li.day[data-date="${DAY}"] .dish`).first().click()
    const sheet = dialog(page)
    const tabs = sheet.getByRole('tablist', { name: 'Retter' })
    await expect(tabs.getByRole('tab')).toHaveText(['Ret', 'Kartofler', 'Salat'])
    await tabs.getByRole('tab', { name: 'Tilbehør: Simpel salat' }).click()
    await expect(sheet.getByRole('heading', { level: 2, name: 'Simpel salat med agavesirup' })).toBeVisible()
    await expect(sheet.locator('.ing')).toContainText('agavesirup')
    await expect(sheet.locator('.ing')).not.toContainText('honning')
    expect(errors).toEqual([])
  })
}
