import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

type Row = Record<string, unknown>

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.HAVE_AMOUNT_SHOTS

const NOTE = 'søn 13. og ons 16.: Lasagne, Indisk karry'

function withPlanLines(pending: boolean) {
  return (w: World) => {
    const base = w.tables.list_items.find((i) => i.list_id === 'l-indkob')!
    const line = (id: string, name: string, category: string, qty: number, unit: string, over: Row = {}): Row => ({
      ...base, id, name, key: name, category, qty, unit, amount_text: null, note: NOTE, plan_id: 'p-have', plan_date: '2026-12-13',
      checked_at: null, checked_by: null, have_at: null, have_qty: null, pending, family: null, ...over,
    })
    w.tables.list_items = [
      ...w.tables.list_items,
      line('have-agurk', 'agurk', 'vegetable', 2, 'stk', pending ? {} : { have_qty: 1 }),
      line('have-oksekod', 'hakket oksekød', 'meat', 500, 'g'),
      line('have-tomat', 'hakkede tomater', 'preserved', 2, 'dåse'),
    ]
  }
}

const settleFrame = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

async function shoot(page: Page, name: string, project: string) {
  if (!SHOTS || !project.startsWith('phone')) return
  mkdirSync(SHOTS, { recursive: true })
  await settleFrame(page)
  await page.screenshot({ path: join(SHOTS, `${name}-${project.replace('phone-', '')}.png`), animations: 'disabled', caret: 'hide' })
}

const amountOf = (page: Page, name: string) => page.getByRole('button', { name: `Har allerede af ${name}` })

test('a plan line the household has some of shows what is left to buy, and its amount opens a stepper', async ({ page }, info) => {
  const { unknown, errors, tables } = await boot(page, { tweak: withPlanLines(false), hash: '#lister/l-indkob' }, false)
  const cucumber = amountOf(page, 'agurk')
  await expect(cucumber).toHaveText('1 stk (har 1)')
  await cucumber.scrollIntoViewIfNeeded()
  await shoot(page, 'list-line', info.project.name)

  await cucumber.click()
  const sheet = page.getByRole('dialog', { name: 'Agurk' })
  await expect(sheet.locator('.have-amount-buy')).toHaveText('Køb 1 stk')
  await expect(sheet.locator('output')).toHaveText('1')
  await shoot(page, 'stepper', info.project.name)

  await sheet.getByRole('button', { name: 'Mere' }).click()
  await expect(sheet.locator('.have-amount-buy')).toHaveText('Intet at købe')
  await expect(sheet.getByRole('button', { name: 'Mere' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Gem' }).click()
  await expect(page.getByRole('checkbox', { name: 'agurk' })).toHaveCount(0)
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBe(2)
  expect(tables.list_items.find((i) => i.id === 'have-agurk')?.have_at).not.toBeNull()

  await amountOf(page, 'hakket oksekød').click()
  const meat = page.getByRole('dialog', { name: 'Hakket oksekød' })
  for (let i = 0; i < 4; i++) await meat.getByRole('button', { name: 'Mere' }).click()
  await expect(meat.locator('.have-amount-buy')).toHaveText('Køb 300 g')
  await meat.getByRole('button', { name: 'Gem' }).click()
  await expect(amountOf(page, 'hakket oksekød')).toHaveText('300 g (har 200)')

  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

test('Tjek hvad I har takes part of an item beside yes and no', async ({ page }, info) => {
  const { unknown, errors, tables } = await boot(page, { tweak: withPlanLines(true), hash: '#lister/l-indkob' }, false)
  await page.getByRole('button', { name: 'Tjek hvad I har' }).click()
  await expect(page.locator('.have-review h2')).toBeVisible()
  const fresh = page.getByRole('button', { name: 'Næste: Friske varer' })
  if (await fresh.isVisible()) await fresh.click()
  const cucumber = amountOf(page, 'agurk')
  await expect(cucumber).toHaveText('2 stk')
  await cucumber.click()
  const sheet = page.getByRole('dialog', { name: 'Agurk' })
  await sheet.getByRole('button', { name: 'Mere' }).click()
  await expect(sheet.locator('.have-amount-buy')).toHaveText('Køb 1 stk')
  await sheet.getByRole('button', { name: 'Gem' }).click()
  await expect(cucumber).toHaveText('1 stk (har 1)')
  await expect(page.locator('.have-item').filter({ hasText: 'Agurk' }).getByRole('checkbox')).not.toBeChecked()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBe(1)
  await cucumber.scrollIntoViewIfNeeded()
  await shoot(page, 'review-partial', info.project.name)

  await page.locator('.have-item').filter({ hasText: 'Agurk' }).getByRole('checkbox').click()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBeNull()
  await expect(cucumber).toHaveText('2 stk')

  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})
