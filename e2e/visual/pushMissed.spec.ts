import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.PUSH_MISSED_SHOTS

async function shot(page: Page, name: string, dark: boolean) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.screenshot({ path: join(SHOTS, `${name}-${dark ? 'dark' : 'light'}.png`), animations: 'disabled', caret: 'hide' })
}

type Save = { plan: string; slots: Record<string, unknown> }

/**
 * Week 50 as a draft, saved as the database would. Monday 7 (laks, rated) and Tuesday 8 (Boller i karry, unrated) are
 * past; week 51, also a draft, starts right after on Saturday 12, so a push runs on into it.
 */
function draftWeeks(saves: Save[], tweak?: (w: World) => void) {
  return (w: World) => {
    w.tables.plans.find((p) => p.id === 'p-uge50')!.status = 'draft'
    for (const s of w.tables.plan_slots.filter((s) => s.plan_id === 'p-uge51')) {
      s.date = new Date(Date.parse(`${s.date as string}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10)
    }
    w.rpc.save_plan_dinners = (args: Row, tables: Record<string, Row[]>) => {
      const id = args.p_plan as string
      const slots = args.p_slots as Row[]
      saves.push({ plan: id, slots: Object.fromEntries(slots.map((s) => [s.date, s.main_id])) })
      tables.plan_slots = [...tables.plan_slots.filter((s) => s.plan_id !== id), ...slots.map((s) => ({ plan_id: id, ...s }))]
      return id
    }
    tweak?.(w)
  }
}

const dark = (info: { project: { use: { colorScheme?: string | null } } }) => info.project.use.colorScheme === 'dark'
const pastRow = (page: Page, date: string) => page.locator(`.past-day[data-date="${date}"]`)

async function openPast(page: Page) {
  await page.locator('.past-days-head').click()
  await expect(pastRow(page, '2026-12-08')).toBeVisible()
}

/** Opens a past dinner's recipe sheet and its Mere menu, and returns the menu's Skub en dag. */
async function sheetPush(page: Page, date: string) {
  await openPast(page)
  await pastRow(page, date).locator('.past-dish').click()
  const more = dialog(page).getByRole('button', { name: 'Mere', exact: true })
  await more.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await more.click()
  return page.getByRole('menu', { name: 'Mere' }).getByRole('menuitem', { name: 'Skub en dag', exact: true })
}

test.use({ viewport: { width: 390, height: 844 } })

test('Skub en dag in a missed dinner\'s sheet lands it today and pushes on into the next draft; Fortryd puts both plans back', async ({ page }, info) => {
  const saves: Save[] = []
  await boot(page, { tweak: draftWeeks(saves), hash: '#madplan/p-uge50' }, false)
  await openPast(page)
  await expect(page.locator('.past-day').getByRole('button', { name: /^Mere/ })).toHaveCount(0)
  await page.locator('.past-days-head').click()
  const item = await sheetPush(page, '2026-12-08')
  await expect(item).toBeVisible()
  await expect(item).toContainText('tir-tir 15. → i dag-ons 16.')
  await shot(page, 'sheet-menu', dark(info))

  await item.click()
  await expect(page.locator('.toast.plan-pushed')).toContainText('Tir → i dag.')
  await expect.poll(() => saves.length).toBe(2)
  expect(saves[0]).toEqual({ plan: 'p-uge51', slots: { '2026-12-13': 'porretaerte', '2026-12-14': 'torsk-fad', '2026-12-15': 'chili-sin-carne', '2026-12-16': 'frikadeller' } })
  expect(saves[1]).toEqual({ plan: 'p-uge50', slots: { '2026-12-07': 'laks-citron', '2026-12-09': 'boller-karry', '2026-12-10': 'kylling-rodfrugter', '2026-12-11': 'linsedal', '2026-12-12': 'lasagne' } })
  await shot(page, 'after-push', dark(info))

  await page.locator('.toast.plan-pushed').getByRole('button', { name: 'Fortryd' }).click()
  await expect.poll(() => saves.length).toBe(4)
  expect(saves[2]).toEqual({ plan: 'p-uge50', slots: { '2026-12-07': 'laks-citron', '2026-12-08': 'boller-karry', '2026-12-09': 'kylling-rodfrugter', '2026-12-10': 'linsedal', '2026-12-11': 'lasagne' } })
  expect(saves[3]).toEqual({ plan: 'p-uge51', slots: { '2026-12-12': 'porretaerte', '2026-12-13': 'torsk-fad', '2026-12-14': 'chili-sin-carne', '2026-12-15': 'frikadeller' } })
})

test('an upcoming dinner\'s sheet keeps its own Skub en dag in the same menu', async ({ page }, info) => {
  await boot(page, { tweak: draftWeeks([]), hash: '#madplan/p-uge50' }, false)
  await page.locator('.dish', { hasText: 'Kyllingelår med rodfrugter' }).first().click()
  await dialog(page).getByRole('button', { name: 'Mere', exact: true }).click()
  await expect(page.getByRole('menu', { name: 'Mere' }).getByRole('menuitem', { name: 'Skub en dag', exact: true })).toBeVisible()
  await shot(page, 'upcoming-sheet-menu', dark(info))
})

test('a dinner rated since has no menu', async ({ page }) => {
  await boot(page, { tweak: draftWeeks([]), hash: '#madplan/p-uge50' }, false)
  await openPast(page)
  await pastRow(page, '2026-12-07').locator('.past-dish').click()
  await expect(dialog(page).getByRole('heading', { level: 2, name: 'Ovnbagt laks med citron og dild' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Mere', exact: true })).toHaveCount(0)
})

test('a rating from before the dinner does not lock it', async ({ page }) => {
  const old = (w: World) => {
    w.tables.recipe_ratings = [{ recipe_id: 'laks-citron', updated_at: '2026-11-20T19:00:00Z', rating: 4 }]
  }
  await boot(page, { tweak: draftWeeks([], old), hash: '#madplan/p-uge50' }, false)
  await expect(await sheetPush(page, '2026-12-07')).toBeVisible()
})

test('a ready plan asks for Redigér first', async ({ page }) => {
  await boot(page, { hash: '#madplan/p-uge50' }, false)
  await (await sheetPush(page, '2026-12-08')).click()
  await expect(page.locator('.toast.plan-refused')).toHaveText('Redigér madplanen først.')
})
