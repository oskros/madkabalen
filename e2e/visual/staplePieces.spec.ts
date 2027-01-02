import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import { GREEN_RECIPES, GREENS, STAPLE_RECIPES, STAPLES, type World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PIECE_SHOTS

function withGreen(id: string, people: number) {
  return (w: World) => {
    for (const s of GREENS) if (!STAPLES.some((x) => x.id === s.id)) STAPLES.push({ ...s, category: 'vegetable' })
    w.rpc.household_staples = STAPLES.map(({ category: _, ...s }) => s)
    for (const r of GREEN_RECIPES) if (!STAPLE_RECIPES.some((x) => x.id === r.id)) STAPLE_RECIPES.push(r)
    w.tables.recipes.push(...structuredClone(GREEN_RECIPES))
    Object.assign(w.tables.households[0], { servings: people, adults: people, child_ages: [] })
    const keep = w.tables.plan_slots.filter((s) => s.plan_id !== 'p-uge51')
    w.tables.plan_slots = [...keep, { plan_id: 'p-uge51', date: '2026-12-15', main_id: 'frikadeller', side_id: null, staple_id: 'kartofler', topping_id: id, locked: false } as Row]
  }
}

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.locator('.recipe-sheet .ing').last().scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

test.use({ viewport: { width: 412, height: 915 } })

const CASES: [string, string, number, RegExp[]][] = [
  ['groentsagsstave', 'Grøntsagsstave', 1, [/^1\s*gulerod$/, /^½\s*agurk$/, /^1\s*rød peberfrugt$/]],
  ['groentsagsstave', 'Grøntsagsstave', 3, [/^1\s*gulerod$/, /^½\s*agurk$/, /^1\s*rød peberfrugt$/]],
  ['groentsagsstave', 'Grøntsagsstave', 4, [/^2\s*gulerødder$/, /^½\s*agurk$/, /^1\s*rød peberfrugt$/]],
  ['raakost', 'Råkost', 4, [/^6\s*store gulerødder$/, /^1\s*æble$/, /4 tsk\s*citronsaft/, /20 g\s*rosiner/]],
]

for (const [id, name, people, lines] of CASES) {
  test(`${name} for ${people} shows its vegetables in pieces`, async ({ page }, info) => {
    const dark = info.project.use.colorScheme === 'dark'
    const { unknown, errors, settled } = await boot(page, { tweak: withGreen(id, people), hash: '#madplan/p-uge51' }, false)
    const card = page.locator('li.day[data-date="2026-12-15"]')
    await card.locator('.staple-line', { hasText: name }).click()
    const sheet = dialog(page)
    await expect(sheet.getByRole('heading', { level: 2, name })).toBeVisible()
    await expect(sheet.locator('.ing tr')).toHaveText(lines)
    await settled()
    if (info.project.name.startsWith('phone')) await shot(page, `${id}-${people}`, dark)
    expect([...unknown], 'calls the mock does not answer').toEqual([])
    expect(errors, 'page errors').toEqual([])
  })
}

test('the potatoes are counted on the card and in their recipe', async ({ page }) => {
  const { unknown, errors, settled } = await boot(page, { tweak: withGreen('raakost', 4), hash: '#madplan/p-uge51' }, false)
  const card = page.locator('li.day[data-date="2026-12-15"]')
  await expect(card.locator('.side-amount').first()).toHaveText('13 kartofler')
  await card.locator('.staple-line', { hasText: 'Kartofler' }).click()
  await expect(dialog(page).locator('.ing tr').first()).toHaveText(/^13\s*kartofler$/)
  await settled()
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
