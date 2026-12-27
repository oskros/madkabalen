import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { USER, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.KCAL_SHOTS

const KCAL_TABLE = /\/rest\/v1\/(recipe_kcal|staple_kcal)\b/

const slot = (date: string, main_id: string, side_id: string | null, staple_id: string | null): Row => ({ plan_id: 'p-uge51', date, main_id, side_id, staple_id, locked: false })

/** Five evenings: a side recipe, a staple, a main that needs a side and has none, a side with no estimate, and a main that needs no side. */
function withKcal(on: boolean) {
  return (w: World) => {
    w.tables.person_prefs = w.tables.person_prefs.map((p) => ({ ...p, show_kcal: on }))
    w.tables.plan_slots = [
      ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
      slot('2026-12-14', 'porretaerte', 'pastasalat', null),
      slot('2026-12-15', 'torsk-fad', null, 'kartofler'),
      slot('2026-12-16', 'lasagne', null, null),
      slot('2026-12-17', 'laks-citron', 'groen-salat', null),
      slot('2026-12-18', 'frikadeller', null, null),
    ]
    w.tables.recipe_kcal = [
      { recipe_id: 'porretaerte', kcal: 520 }, { recipe_id: 'pastasalat', kcal: 180 }, { recipe_id: 'torsk-fad', kcal: 310 },
      { recipe_id: 'lasagne', kcal: 640 }, { recipe_id: 'laks-citron', kcal: 450 }, { recipe_id: 'frikadeller', kcal: 780 },
    ]
    w.tables.staple_kcal = [{ staple_id: 'kartofler', kcal: 190 }, { staple_id: 'ris', kcal: 250 }]
  }
}

const card = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`)
const kcalOf = (page: Page, date: string) => card(page, date).locator('.dinner-kcal')
const sized = (page: Page, phone: boolean) => page.setViewportSize(phone ? { width: 412, height: 915 } : { width: 1280, height: 800 })

async function shot(page: Page, name: string, tag: string, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${tag}.png`), animations: 'disabled', caret: 'hide' })
}

async function noKcalText(page: Page) {
  const text = await page.evaluate(() => [document.body.textContent, ...[...document.querySelectorAll('[aria-label], [title]')].map((e) => `${e.getAttribute('aria-label')} ${e.getAttribute('title')}`)].join('\n'))
  expect(text).not.toMatch(/kcal/i)
}

async function openLasagne(page: Page) {
  await card(page, '2026-12-16').locator('.dish').click()
  await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
}

test('with Vis kalorier off, no estimate is shown or even asked for, and switching it on shows one', async ({ page, isMobile }, info) => {
  const tag = `${isMobile ? 'phone' : 'pc'}-${info.project.use.colorScheme}`
  await sized(page, isMobile)
  const asked: string[] = []
  page.on('request', (r) => KCAL_TABLE.test(r.url()) && asked.push(r.url()))
  const { unknown, errors, tables, settled } = await boot(page, { tweak: withKcal(false), hash: '#madplan/p-uge51' }, !isMobile)

  await expect(card(page, '2026-12-16').locator('.dish')).toHaveText('Lasagne med oksekød og spinat')
  await expect(page.locator('.dinner-kcal')).toHaveCount(0)
  await noKcalText(page)
  await shot(page, 'off-plan', tag)

  await openLasagne(page)
  await settled()
  await noKcalText(page)
  await shot(page, 'off-recipe-sheet', tag)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await settled()

  await page.evaluate(() => { location.hash = '#indstillinger/appen' })
  const toggle = page.getByRole('switch', { name: 'Vis kalorier' })
  await expect(toggle).not.toBeChecked()
  await expect(page.getByText('Et skøn pr. person.')).toBeVisible()
  await settled()
  await noKcalText(page)
  await shot(page, 'off-indstillinger', tag, isMobile ? undefined : page.locator('#s-appen'))
  expect(asked, 'requests for estimates').toEqual([])

  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect.poll(() => tables.person_prefs.find((p) => p.user_id === USER.id)?.show_kcal).toBe(true)
  await page.evaluate(() => { location.hash = '#madplan/p-uge51' })
  await expect(kcalOf(page, '2026-12-14')).toHaveText('ca. 700 kcal pr. person')
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('with Vis kalorier on, each dinner shows the whole plate per person, or nothing when a part has no estimate', async ({ page, isMobile }, info) => {
  const tag = `${isMobile ? 'phone' : 'pc'}-${info.project.use.colorScheme}`
  await sized(page, isMobile)
  const { unknown, errors, settled } = await boot(page, { tweak: withKcal(true), hash: '#madplan/p-uge51' }, !isMobile)

  await expect(kcalOf(page, '2026-12-14')).toHaveText('ca. 700 kcal pr. person')
  await expect(card(page, '2026-12-15').locator('.staple-line')).toContainText('TilbehørKartofler')
  await expect(kcalOf(page, '2026-12-15')).toHaveText('ca. 500 kcal pr. person')
  await expect(kcalOf(page, '2026-12-16')).toHaveText('ca. 650 kcal pr. person, uden tilbehør')
  await expect(card(page, '2026-12-17').locator('.side')).toContainText('Grøn salat med æble')
  await expect(kcalOf(page, '2026-12-17')).toHaveCount(0)
  await expect(kcalOf(page, '2026-12-18')).toHaveText('ca. 800 kcal pr. person')
  await shot(page, 'on-plan', tag)
  for (const date of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']) await shot(page, `on-card-${date}`, tag, card(page, date))

  await openLasagne(page)
  await expect(dialog(page).locator('.recipe-meta')).toContainText('ca. 650 kcal pr. person, uden tilbehør')
  await settled()
  await shot(page, 'on-recipe-sheet-needs-side', tag)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await settled()

  await page.evaluate(() => { location.hash = '#indstillinger/appen' })
  await expect(page.getByRole('switch', { name: 'Vis kalorier' })).toBeChecked()
  await settled()
  await shot(page, 'on-indstillinger', tag, isMobile ? undefined : page.locator('#s-appen'))

  await page.getByRole('button', { name: 'Sådan virker Madkabalen' }).click()
  const section = page.frameLocator('.explainer-frame').locator('#kcal')
  await expect(section).toContainText('DTU Fødevaredatabanken, CC BY 4.0')
  await section.scrollIntoViewIfNeeded()
  await settled()
  await shot(page, 'on-explainer', tag)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
