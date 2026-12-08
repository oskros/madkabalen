import type { Locator, Page } from '@playwright/test'
import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { addDays, cardOn, createPlan, dishName, dishesByDate, noonToday, readCards, reloadPlans, shortDate, waitForDinners } from './plans'

test.beforeAll(wipe)
test.beforeEach(wipe)

async function centre(l: Locator) {
  const box = await l.boundingBox()
  if (!box) throw new Error('not on screen')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Drags one dinner card onto another with the mouse: press, move past the slop, drop. */
async function mouseDrag(page: Page, from: Locator, to: Locator, drop = true) {
  await from.scrollIntoViewIfNeeded()
  const a = await centre(from.locator('.day-top'))
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(a.x + 10, a.y + 10, { steps: 3 })
  const b = await centre(to)
  await page.mouse.move(b.x, b.y, { steps: 12 })
  if (drop) await page.mouse.up()
}

/** Long-press then drag with a finger, through Chrome's touch input so the app sees touch pointers. */
async function touchDrag(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded()
  const cdp = await page.context().newCDPSession(page)
  const a = await centre(from.locator('.day-top'))
  const b = await centre(to)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
  await touch('touchStart', a.x, a.y)
  await page.waitForTimeout(500)
  for (let i = 1; i <= 12; i++) await touch('touchMove', a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12)
  await expect(to).toHaveClass(/drop-target/)
  await touch('touchEnd', b.x, b.y)
  await cdp.detach()
}

test('C8 dragging a dinner onto a later day shifts the others and persists', async ({ page, openApp, shot }, info) => {
  const today = await noonToday(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2), addDays(today, 3)]
  await createPlan(page, { dates })
  const start = await dishesByDate(page)
  await expect(cardOn(page, today).locator('.drag-grip')).toHaveAttribute('title', 'Træk til en anden dag')

  const from = cardOn(page, today)
  const onto = cardOn(page, addDays(today, 2))
  const saved = page.waitForResponse((r) => r.url().endsWith('/rpc/save_plan_dinners') && r.ok())
  if (info.project.use.hasTouch) {
    await touchDrag(page, from, onto)
  } else {
    await mouseDrag(page, from, onto, false)
    await expect(onto).toHaveClass(/drop-target/)
    await expect(cardOn(page, addDays(today, 1))).toHaveClass(/drop-ok/)
    await shot('traekker')
    await page.mouse.up()
  }
  await expect(page.getByRole('status').filter({ hasText: `Flyttet til ${shortDate(addDays(today, 2))}` })).toBeAttached()
  await expect.poll(() => dishName(page, addDays(today, 2))).toBe(start[today])
  await expect.poll(() => dishName(page, today)).toBe(start[addDays(today, 1)])
  await expect.poll(() => dishName(page, addDays(today, 1))).toBe(start[addDays(today, 2)])
  expect(await dishName(page, addDays(today, 3))).toBe(start[addDays(today, 3)])
  await shot('sluppet')
  observe('after drag', await readCards(page))

  await saved
  await reloadPlans(page)
  await waitForDinners(page, dates)
  expect(await dishName(page, addDays(today, 2))).toBe(start[today])
  expect(await dishName(page, today)).toBe(start[addDays(today, 1)])
  await shot('efter genindlaesning')
})

test('C8 a drag dropped outside the plan or cancelled changes nothing', async ({ page, openApp, shot }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), 'Escape and outside drops are mouse gestures')
  const today = await noonToday(page)
  await openApp()
  const dates = [today, addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates })
  const start = await dishesByDate(page)

  await mouseDrag(page, cardOn(page, today), cardOn(page, addDays(today, 2)), false)
  await expect(cardOn(page, addDays(today, 2))).toHaveClass(/drop-target/)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('section.plan-group')).not.toHaveClass(/drag-on/)

  await mouseDrag(page, cardOn(page, today), page.getByRole('heading', { level: 1 }))
  await shot('sluppet udenfor')
  await reloadPlans(page)
  await waitForDinners(page, dates)
  expect(await dishesByDate(page)).toEqual(start)
})
