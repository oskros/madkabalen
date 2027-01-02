import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { RECIPES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SAUCE_SHOTS

const pairing = (over: Row): Row => ({
  role: 'main', role_confidence: 'sure', stivelse: 'none', groent: 'some', protein: 'full', friskhed: 'some', tyngde: 'light', cuisine: 'nordisk',
  needs_condiment: true, starch_kind: 'none', soup: false, served_with: [], included_sides: [], family_sure: true, ...over,
})
const recipe = (id: string, name: string, over: Row): Row => ({
  id, name, source_url: `https://www.valdemarsro.dk/${id}/`, active_minutes: 30, passive_minutes: null, tags: [], dish_type: [], needs_side: true,
  is_vegetarian: false, is_vegan: false, is_pescetarian: false, main_protein: null, proteins: [], heroes: [id], season_hits: [], rating: null,
  meal_type: 'main', pre_prep_minutes: null, hidden: false, hidden_reason: null, off_season: null, image_url: null, ...over,
})

const EXTRA: Row[] = [
  recipe('rib-eye', 'Rib eye med ovnkartofler', { proteins: ['oksekød'], main_protein: 'red_meat', pairing: pairing({ dish_family: 'oksesteak' }) }),
  recipe('fish-and-chips', 'Fish and chips med rødspætte', { proteins: ['rødspætte'], main_protein: 'fish', is_pescetarian: true, pairing: pairing({ dish_family: 'fisk_fritureret' }) }),
  recipe('pommes-frites', 'Hjemmelavede pommes frites', {
    meal_type: 'side', active_minutes: 40, is_vegetarian: true, is_vegan: true, needs_side: false,
    pairing: pairing({ role: 'side', stivelse: 'full', protein: 'none', friskhed: 'none', side_family: 'pommes_frites', needs_condiment: false }),
  }),
  recipe('fiskefilet', 'Fiskefilet i ovn med citron', {
    proteins: ['torsk'], main_protein: 'fish', is_pescetarian: true, pairing: pairing({ dish_family: 'fisk_paneret_pande', family_sure: false }),
  }),
  recipe('bearnaise', 'Bearnaisesauce', { meal_type: 'condiment', active_minutes: 20, is_vegetarian: true, is_pescetarian: true, needs_side: false, pairing: null }),
  recipe('remoulade', 'Hjemmelavet remoulade', { meal_type: 'condiment', active_minutes: 15, is_vegetarian: true, is_pescetarian: true, needs_side: false, pairing: null }),
]

const condiment = (id: string, family: string) => ({ id, name: EXTRA.find((r) => r.id === id)!.name, family, is_vegetarian: true, is_vegan: false, is_pescetarian: true })
const pair = (family: string, dish_family: string | null, side_family: string | null = null) =>
  ({ family, dish_family, side_family, months: null, ignores_own_sauce: false, needs_gap: null })

const KIT = {
  condiments: [condiment('bearnaise', 'bearnaise'), condiment('remoulade', 'remoulade')],
  pairs: [pair('bearnaise', 'oksesteak'), pair('remoulade', 'fisk_paneret_pande'), pair('remoulade', null, 'pommes_frites')],
  staples: { kartofler: 'kogte_kartofler', ovnkartofler: 'ovnkartofler' },
}

const slot = (plan_id: string, date: string, main_id: string, side_id: string | null, staple_id: string | null): Row => ({ plan_id, date, main_id, side_id, staple_id, locked: false })

function withSauces(w: World) {
  for (const r of EXTRA) if (!RECIPES.some((x) => x.id === r.id)) RECIPES.push(r)
  w.tables.recipes.push(...EXTRA)
  w.rpc.sauce_kit = KIT
  w.tables.plan_slots = [
    ...w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51'),
    slot('p-uge51', '2026-12-14', 'rib-eye', null, 'ovnkartofler'),
    slot('p-uge51', '2026-12-15', 'fish-and-chips', 'pommes-frites', null),
    slot('p-uge51', '2026-12-16', 'fiskefilet', null, 'kartofler'),
  ]
}

const card = (page: Page, date: string) => page.locator(`li.day[data-date="${date}"]`)

async function shot(page: Page, name: string, dark: boolean, element?: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await (element ?? page).screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

test('the plan card suggests a sauce from the dish or its side, and opens it', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const { unknown, errors, settled } = await boot(page, { tweak: withSauces, hash: '#madplan/p-uge51' }, false)
  const steak = card(page, '2026-12-14')
  await expect(steak.locator('.staple-line')).toHaveText('TilbehørOvnkartofler')
  await expect(steak.locator('.pairs-with')).toHaveText('Passer medBearnaisesauce')
  const fries = card(page, '2026-12-15')
  await expect(fries.locator('.side')).toContainText('Hjemmelavede pommes frites')
  await expect(fries.locator('.pairs-with')).toHaveText('Passer medHjemmelavet remoulade')
  await expect(card(page, '2026-12-16').locator('.staple-line')).toHaveText('TilbehørKartofler')
  await expect(card(page, '2026-12-16').locator('.pairs-with')).toHaveCount(0)
  await shot(page, 'passer-med-plan', dark)
  await shot(page, 'passer-med-steak', dark, steak)
  await shot(page, 'passer-med-fries', dark, fries)

  await fries.locator('.pairs-with').click()
  await expect(dialog(page).getByRole('heading', { name: 'Hjemmelavet remoulade' })).toBeVisible()
  await page.keyboard.press('Escape')
  await settled()

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a staple and a sauce look like a side recipe on the card', async ({ page }, info) => {
  const dark = info.project.use.colorScheme === 'dark'
  const wide = info.project.name.startsWith('desktop')
  await page.setViewportSize(wide ? { width: 1280, height: 800 } : { width: 390, height: 844 })
  const { unknown, errors } = await boot(page, { tweak: withSauces, hash: '#madplan/p-uge51' }, false)
  const steak = card(page, '2026-12-14')
  const fries = card(page, '2026-12-15')
  await expect(fries.locator('.side')).toContainText('Hjemmelavede pommes frites')
  await expect(steak.locator('.pairs-with')).toBeVisible()
  const size = wide ? 'desktop' : 'phone'
  await shot(page, `look-plan-${size}`, dark)
  await shot(page, `look-steak-${size}`, dark, steak)
  await shot(page, `look-fries-${size}`, dark, fries)

  const look = (l: Locator) => l.evaluate((e) => {
    const s = getComputedStyle(e)
    return [s.fontSize, s.fontWeight, s.lineHeight, s.color].join(' ')
  })
  const side = await look(fries.locator('.side'))
  const label = await look(fries.locator('.side .side-label'))
  await expect(steak.locator('.staple-line')).toHaveText('TilbehørOvnkartofler')
  await expect(steak.locator('.side-amount')).toHaveText(/^\d+ (g|kg|stk)$/)
  for (const part of [steak.locator('.staple-line'), steak.locator('.pairs-with'), fries.locator('.pairs-with')]) {
    expect(await look(part)).toBe(side)
    expect(await look(part.locator('.side-label'))).toBe(label)
  }

  const gap = async (name: Locator, meta: Locator) => name.evaluate((button, metaEl) => {
    const text = [...button.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).at(-1)!
    const range = document.createRange()
    range.selectNodeContents(text)
    const lines = range.getClientRects()
    return metaEl!.getBoundingClientRect().top - lines[lines.length - 1].bottom
  }, await meta.elementHandle())
  const sideGap = await gap(fries.locator('.side'), fries.locator('.side-row .dish-meta'))
  const stapleGap = await gap(steak.locator('.staple-line'), steak.locator('.side-amount'))
  console.log(`name-to-meta gap ${info.project.name}: side ${sideGap}, staple ${stapleGap}`)
  expect(Math.abs(stapleGap - sideGap), `staple gap ${stapleGap} vs side gap ${sideGap}`).toBeLessThanOrEqual(1)

  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
