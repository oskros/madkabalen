import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { addDays, cardOn, copenhagenAt, copenhagenToday, createPlan, dishName, noonToday, settled, shortDate, tab, waitForDinners } from './plans'

test.beforeAll(wipe)
test.beforeEach(wipe)

test.beforeEach(({}, info) => {
  test.skip(info.project.use.colorScheme === 'dark', 'Sync does not depend on theme')
})

test('C18 a plan made and edited by one member shows up live for the other', async ({ page, second, openApp, shot, shotSecond }) => {
  const today = await noonToday(page)
  await second.clock.setFixedTime(copenhagenAt(copenhagenToday(), '12:00'))
  await openApp()
  await openApp(second)
  await expect(second.getByText('Ingen middage planlagt.')).toBeVisible()
  await shotSecond('tom foer')

  const dates = [today, addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates })
  await waitForDinners(second, dates)
  for (const d of dates) await expect(second.locator(`section.plan-group .days > li[data-date="${d}"] button.dish`)).toHaveText(await dishName(page, d))
  await shotSecond('plan dukker op')

  const day = addDays(today, 1)
  const old = await dishName(page, day)
  await cardOn(page, day).getByRole('button', { name: `Byt ${shortDate(day)}`, exact: true }).click()
  await settled(page)
  const now = await dishName(page, day)
  expect(now).not.toBe(old)
  await expect(cardOn(second, day).locator('button.dish')).toHaveText(now, { timeout: 15_000 })
  await shotSecond('byttet live')

  await cardOn(page, today).getByRole('button', { name: `Behold ${shortDate(today)}`, exact: true }).click()
  await expect(cardOn(second, today).getByRole('button', { name: `Behold ikke ${shortDate(today)}`, exact: true })).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  await shot('e2e-1 efter aendringer')
})

test('B12 a plan made ready with both members open fills the list once', async ({ page, second, openApp, shot, shotSecond }) => {
  const today = await noonToday(page)
  await second.clock.setFixedTime(copenhagenAt(copenhagenToday(), '12:00'))
  await openApp()
  await openApp(second)
  const dates = [today, addDays(today, 1), addDays(today, 2)]
  await createPlan(page, { dates })
  await waitForDinners(second, dates)

  await page.getByRole('button', { name: 'Madplanen er klar' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  await expect(second.getByRole('button', { name: 'Redigér madplanen' })).toBeVisible({ timeout: 15_000 })
  await shotSecond('klar hos den anden')

  const pending = async (p: typeof page) => {
    await tab(p, 'Lister').click()
    const news = p.getByRole('status').filter({ hasText: /\d+ nye? varer? fra madplanen/ })
    await expect(news).toBeVisible({ timeout: 20_000 })
    return Number((await news.textContent())!.match(/\d+/)![0])
  }
  await page.waitForTimeout(3000)
  const one = await pending(page)
  const two = await pending(second)
  expect(two).toBe(one)
  await shot('nye varer e2e-1')
  await shotSecond('nye varer e2e-2')

  await page.getByRole('button', { name: 'Se dem' }).click()
  const names: string[] = []
  for (let guard = 0; guard < 5; guard++) {
    await expect(page.locator('.have-item').first()).toBeVisible()
    names.push(...(await page.locator('.have-item .have-name').allTextContents()).map((n) => n.trim().toLowerCase()))
    await shot(`gennemgang trin ${guard + 1}`)
    const next = page.getByRole('button', { name: /^Næste: / })
    if (!(await next.count())) break
    await next.click()
  }
  observe('pending lines with two members open', names)
  const dupes = names.filter((n, i) => names.indexOf(n) !== i)
  expect(dupes, 'no line twice').toEqual([])
})
