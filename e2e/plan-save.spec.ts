import type { Request } from '@playwright/test'
import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { addDays, createSheet, noonToday, openCreate, pickDates, readCards, waitForDinners } from './plans'

test.beforeEach(wipe)

const rpc = (r: Request, name: string) => r.url().includes(`/rest/v1/rpc/${name}`)

test('B18 a new plan shows from its save, with only the picked sides\' cards and no reads beside the save', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [0, 1, 2, 3, 4].map((n) => addDays(today, n))
  const after: { request: Request; at: number; end?: number }[] = []
  let tapped = false
  page.on('request', (request) => { if (tapped) after.push({ request, at: Date.now() }) })
  page.on('requestfinished', (request) => { const r = after.find((a) => a.request === request); if (r) r.end = Date.now() })
  const sheet = await openCreate(page)
  await pickDates(sheet, dates)
  tapped = true
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await waitForDinners(page, dates)

  const save = after.find((a) => rpc(a.request, 'save_plan_dinners'))!
  expect(save).toBeTruthy()
  const beside = after.filter((a) => a.request.method() === 'GET' && a.at >= save.at && a.at <= (save.end ?? Infinity))
  expect(beside.map((a) => new URL(a.request.url()).pathname)).toEqual([])
  const reload = after.filter((a) => a.at > save.at && a.request.method() === 'GET' && new URL(a.request.url()).pathname.endsWith('/rest/v1/plans'))
  expect(reload).toEqual([])
  const cardCalls = after.filter((a) => rpc(a.request, 'recipe_cards') && a.at <= (save.end ?? Infinity)).map((a) => (a.request.postDataJSON() as { p_ids: string[] }).p_ids)
  expect(cardCalls.length, 'one card call, for the picked sides only').toBeLessThanOrEqual(1)
  expect(cardCalls.flat().length).toBeLessThanOrEqual(dates.length)

  const shown = await readCards(page)
  expect(shown.map((c) => c.date)).toEqual(dates)
  for (const c of shown) expect(c.dish, `dish on ${c.date}`).toBeTruthy()
  for (const c of shown.filter((c) => c.side !== null)) expect(c.side, `side on ${c.date} has its name`).not.toBe('')

  const cached = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('madplan-plans:'))?.[1] ?? '[]')
  const ids = (JSON.parse(cached) as { id: string | null }[]).map((p) => p.id)
  expect(ids.length).toBeGreaterThan(0)
  expect(ids).not.toContain(null)

  await page.reload()
  await waitForDinners(page, dates)
  expect((await readCards(page)).map((c) => [c.dish, c.side])).toEqual(shown.map((c) => [c.dish, c.side]))
})

test('B18 a save that fails leaves no plan and says why', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  await page.route('**/rest/v1/rpc/save_plan_dinners', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: '57014', message: 'canceling statement due to statement timeout' }) }))
  const sheet = await openCreate(page)
  await pickDates(sheet, [today, addDays(today, 1)])
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(createSheet(page)).toBeHidden()
  await expect(page.locator('p.error')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.making')).toHaveCount(0)
  await expect(page.locator('section.plan-group')).toHaveCount(0)
})

test('B18 a side card that fails to come still shows the saved plan', async ({ page, openApp }) => {
  const today = await noonToday(page)
  await openApp()
  let tapped = false
  let failed = 0
  await page.route('**/rest/v1/rpc/recipe_cards', (route) => {
    if (tapped && !failed) {
      failed++
      return route.abort('connectionreset')
    }
    return route.fallback()
  })
  const dates = [0, 1, 2, 3, 4].map((n) => addDays(today, n))
  const sheet = await openCreate(page)
  await pickDates(sheet, dates)
  tapped = true
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await waitForDinners(page, dates)
  expect(failed, 'the side cards were asked for beside the save').toBe(1)
  await expect(page.locator('p.error')).toHaveCount(0)
  const shown = await readCards(page)
  expect(shown.map((c) => c.date)).toEqual(dates)
  for (const c of shown) expect(c.dish, `dish on ${c.date}`).toBeTruthy()
  expect(shown.filter((c) => c.side !== null).length, 'the saved sides are shown').toBeGreaterThan(0)
  for (const c of shown.filter((c) => c.side !== null)) expect(c.side).not.toBe('')
})
