import type { Page, Request, Route } from '@playwright/test'
import { memberClient, wipe } from './accounts'
import { expect, test } from './fixtures'
import { addDays, createPlan, createSheet, dishesByDate, noonToday, openCreate, pickDates, readCards, settled, waitForDinners } from './plans'
import { mockRealtime } from './realtimeMock'

test.beforeEach(wipe)

const SAVE_DELAY_MS = 1500

const rpc = (r: Request, name: string) => r.url().includes(`/rest/v1/rpc/${name}`)
const path = (r: Request) => new URL(r.url()).pathname.replace('/rest/v1/', '')

type Seen = { request: Request; at: number; end?: number }

/** Every request from the tap on, with when it started and ended. */
function watch(page: Page) {
  const seen: Seen[] = []
  let on = false
  page.on('request', (request) => { if (on) seen.push({ request, at: Date.now() }) })
  page.on('requestfinished', (request) => { const r = seen.find((s) => s.request === request); if (r) r.end = Date.now() })
  return { seen, start: () => { on = true } }
}

/** Holds the save long enough that anything the screens read beside it would show, as on live. */
const slowSave = (page: Page, then: (route: Route) => Promise<void> = (route) => route.fallback()) =>
  page.route('**/rest/v1/rpc/save_plan_dinners', async (route) => {
    await new Promise((r) => setTimeout(r, SAVE_DELAY_MS))
    await then(route)
  })

const cachedPlans = (page: Page) => page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('madplan-plans:'))?.[1] ?? '[]') as { id: string | null; dinners: { date: string }[] }[])

async function make(page: Page, dates: string[]) {
  const sheet = await openCreate(page)
  await pickDates(sheet, dates)
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(createSheet(page)).toBeHidden()
}

test('B18 a new plan shows from its save: cards only for its dishes, no reads beside the save, no reload, then the screens read once', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  await slowSave(page)
  const dates = [0, 1, 2, 3, 4].map((n) => addDays(today, n))
  const w = watch(page)
  w.start()
  await make(page, dates)
  await waitForDinners(page, dates)

  const save = w.seen.find((s) => rpc(s.request, 'save_plan_dinners'))!
  expect(save.end).toBeTruthy()
  const beside = w.seen.filter((s) => s !== save && s.at >= save.at && s.at < save.end! && !rpc(s.request, 'recipe_cards'))
  expect(beside.map((s) => path(s.request)), 'nothing read beside the save').toEqual([])
  const cards = w.seen.filter((s) => rpc(s.request, 'recipe_cards') && s.at <= save.end!)
  expect(cards, 'one card call, beside the save').toHaveLength(1)
  expect(cards[0].at).toBeGreaterThanOrEqual(save.at)
  const ids = (cards[0].request.postDataJSON() as { p_ids: string[] }).p_ids
  expect(ids.length).toBeLessThanOrEqual(2 * dates.length)
  expect(w.seen.filter((s) => s.at >= save.at && path(s.request) === 'plans'), 'no reload of every plan').toEqual([])

  await expect.poll(() => w.seen.filter((s) => s.at >= save.end! && ['plan_slots', 'rating_prompt_skips', 'recipes'].includes(path(s.request))).length, { message: 'the screens read the new plan once it shows' }).toBeGreaterThanOrEqual(3)

  const shown = await readCards(page)
  expect(shown.map((c) => c.date)).toEqual(dates)
  for (const c of shown) expect(c.dish, `dish on ${c.date}`).toBeTruthy()
  for (const c of shown.filter((c) => c.side !== null)) expect(c.side, `side on ${c.date} has its name`).not.toBe('')

  const adopted = await cachedPlans(page)
  await page.unroute('**/rest/v1/rpc/save_plan_dinners')
  await page.reload()
  await waitForDinners(page, dates)
  await settled(page)
  expect((await readCards(page)).map((c) => [c.dish, c.side])).toEqual(shown.map((c) => [c.dish, c.side]))
  await expect.poll(() => cachedPlans(page), { message: 'the offline cache after the save is what a reload writes' }).toEqual(adopted)
})

test('B18 a save that fails after the cards came leaves no plan, cached or shown, and says why', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  const w = watch(page)
  await slowSave(page, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: '57014', message: 'canceling statement due to statement timeout' }) }))
  w.start()
  await make(page, [today, addDays(today, 1)])
  await expect(page.locator('p.error')).toHaveText('Det tog for lang tid. Prøv igen.', { timeout: 30_000 })
  const save = w.seen.find((s) => rpc(s.request, 'save_plan_dinners'))!
  expect(w.seen.some((s) => rpc(s.request, 'recipe_cards') && s.at >= save.at && s.at < save.end!), 'the cards came beside the save').toBe(true)
  await expect(page.locator('.making')).toHaveCount(0)
  await expect(page.locator('section.plan-group')).toHaveCount(0)
  expect(await cachedPlans(page)).toEqual([])
})

test('B18 a card fetch that fails beside the save still shows the saved plan', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  let tapped = false
  let failed = 0
  await page.route('**/rest/v1/rpc/recipe_cards', (route) => {
    if (!tapped || failed) return route.fallback()
    failed++
    return route.abort('connectionreset')
  })
  const dates = [0, 1, 2].map((n) => addDays(today, n))
  tapped = true
  await make(page, dates)
  await waitForDinners(page, dates)
  expect(failed).toBe(1)
  await expect(page.locator('p.error')).toHaveCount(0)
  const shown = await readCards(page)
  expect(shown.map((c) => c.date)).toEqual(dates)
  for (const c of shown) expect(c.dish, `dish on ${c.date}`).toBeTruthy()
  for (const c of shown.filter((c) => c.side !== null)) expect(c.side).not.toBe('')
})

test('B18 Byt alle on a saved plan keeps the plan and says why when the side cards fail', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [0, 1, 2].map((n) => addDays(today, n))
  await createPlan(page, { dates })
  const before = await dishesByDate(page)
  let saves = 0
  page.on('request', (r) => { if (rpc(r, 'save_plan_dinners')) saves++ })
  await page.route('**/rest/v1/rpc/recipe_cards', (route) => route.abort('connectionreset'))
  await page.getByRole('button', { name: 'Byt alle' }).click()
  await expect(page.locator('p.error')).toBeVisible({ timeout: 30_000 })
  expect(saves, 'nothing saved').toBe(0)
  expect(await dishesByDate(page)).toEqual(before)
})

test('B18 a change from another member during the save shows once the new plan is in', async ({ page, openApp }) => {
  const today = await noonToday(page)
  const realtime = await mockRealtime(page)
  let mainId: string | null = null
  page.on('response', async (res) => {
    if (!mainId && rpc(res.request(), 'plan_candidates') && res.ok()) mainId = ((await res.json()) as { id: string }[])[0]?.id ?? null
  })
  await openApp()
  await expect.poll(() => realtime.joined(':plans')).toBe(true)
  const later = addDays(today, 20)
  const other = await memberClient('e2e-2')
  await slowSave(page, async (route) => {
    const { error } = await other.rpc('save_plan_dinners', { p_plan: null, p_status: 'draft', p_settings: {}, p_slots: [{ date: later, main_id: mainId, side_id: null, staple_id: null, topping_id: null, addon_id: null, addon_added: false, locked: false }], p_replace: [] })
    expect(error).toBeNull()
    realtime.broadcast(':plans', { table: 'plans' })
    realtime.broadcast(':plans', { table: 'plan_slots' })
    await route.fallback()
  })
  const dates = [0, 1].map((n) => addDays(today, n))
  await make(page, dates)
  await waitForDinners(page, dates)
  await expect.poll(async () => (await cachedPlans(page)).flatMap((p) => p.dinners.map((d) => d.date)), { message: "the other member's plan is loaded", timeout: 15_000 }).toContain(later)
  expect((await cachedPlans(page)).every((p) => p.id)).toBe(true)
})
