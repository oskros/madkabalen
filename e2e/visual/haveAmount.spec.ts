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

const amountOf = (page: Page, name: string) => page.getByRole('button', { name: `Mængde af ${name}` })
const reviewAmountOf = (page: Page, name: string) => page.getByRole('button', { name: `Har allerede af ${name}` })
const toast = (page: Page) => page.getByRole('status').filter({ has: page.getByRole('button', { name: 'Fortryd' }) })

test('a plan line the household has some of shows what is left to buy, and its amount opens a stepper', async ({ page }, info) => {
  const { unknown, errors, tables } = await boot(page, { tweak: withPlanLines(false), hash: '#lister/l-indkob' }, false)
  const cucumber = amountOf(page, 'agurk')
  await expect(cucumber).toHaveText('1 stk')
  await expect(page.locator('.item-tap span.row-qty')).toHaveCount(0)
  await expect(amountOf(page, 'Æbler')).toHaveText('6 stk')
  await cucumber.scrollIntoViewIfNeeded()
  await shoot(page, 'list-pills', info.project.name)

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
  await expect(toast(page)).toContainText('Har agurk.')
  await shoot(page, 'undo-toast', info.project.name)
  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(amountOf(page, 'agurk')).toHaveText('1 stk')
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBe(1)
  expect(tables.list_items.find((i) => i.id === 'have-agurk')?.have_at).toBeNull()

  await amountOf(page, 'hakket oksekød').click()
  const meat = page.getByRole('dialog', { name: 'Hakket oksekød' })
  for (let i = 0; i < 4; i++) await meat.getByRole('button', { name: 'Mere' }).click()
  await expect(meat.locator('.have-amount-buy')).toHaveText('Køb 300 g')
  await meat.getByRole('button', { name: 'Gem' }).click()
  await expect(amountOf(page, 'hakket oksekød')).toHaveText('300 g')

  await amountOf(page, 'Mælk').click()
  const edit = page.getByRole('dialog', { name: 'Mælk' })
  await expect(edit.getByRole('textbox', { name: 'Mængde' })).toHaveValue('2')
  await shoot(page, 'typed-edit', info.project.name)

  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

test('Tjek hvad I har takes part of an item beside yes and no', async ({ page }, info) => {
  const { unknown, errors, tables } = await boot(page, { tweak: withPlanLines(true), hash: '#lister/l-indkob' }, false)
  await page.getByRole('button', { name: 'Tjek hvad I har' }).click()
  await expect(page.locator('.have-review h2')).toBeVisible()
  const fresh = page.getByRole('button', { name: 'Næste: Friske varer' })
  if (await fresh.isVisible()) await fresh.click()
  const cucumber = reviewAmountOf(page, 'agurk')
  await expect(cucumber).toHaveText('2 stk')
  await cucumber.click()
  const sheet = page.getByRole('dialog', { name: 'Agurk' })
  await sheet.getByRole('button', { name: 'Mere' }).click()
  await expect(sheet.locator('.have-amount-buy')).toHaveText('Køb 1 stk')
  await sheet.getByRole('button', { name: 'Gem' }).click()
  await expect(cucumber).toHaveText('1 stk')
  await expect(page.locator('.have-item').filter({ hasText: 'Agurk' }).getByRole('checkbox')).not.toBeChecked()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBe(1)
  await cucumber.scrollIntoViewIfNeeded()
  await shoot(page, 'review-partial', info.project.name)

  await cucumber.click()
  await sheet.getByRole('button', { name: 'Mere' }).click()
  await sheet.getByRole('button', { name: 'Gem' }).click()
  await expect(page.locator('.have-item').filter({ hasText: 'Agurk' }).getByRole('checkbox')).toBeChecked()
  await expect(toast(page)).toContainText('Har agurk.')
  await toast(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(page.locator('.have-item').filter({ hasText: 'Agurk' }).getByRole('checkbox')).not.toBeChecked()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBe(1)

  await page.locator('.have-item').filter({ hasText: 'Agurk' }).getByRole('checkbox').click()
  await expect.poll(() => tables.list_items.find((i) => i.id === 'have-agurk')?.have_qty).toBeNull()
  await expect(cucumber).toHaveText('2 stk')

  expect([...unknown]).toEqual([])
  expect(errors).toEqual([])
})

function withLastAmounts(w: World) {
  withPlanLines(false)(w)
  const last = (list: string, id: string, name: string, category: string, qty: number, unit: string): Row => ({
    ...w.tables.list_items.find((i) => i.list_id === list)!, id, name, key: name.toLowerCase(), category, qty, unit, amount_text: null, note: null,
    plan_id: null, plan_date: null, checked_at: null, checked_by: null, have_at: null, have_qty: null, pending: false, family: null, position: 999,
  })
  w.tables.list_items.push(last('l-indkob', 'last-indkob', 'Skraldeposer', 'household', 2, 'rulle'), last('l-byg', 'last-byg', 'Spartelmasse', 'tools', 1, 'dåse'))
}

for (const [list, name] of [['l-indkob', 'Skraldeposer'], ['l-byg', 'Spartelmasse']] as const) {
  test(`the last row's amount on ${list} clears Tilføj at the bottom of the list`, async ({ page }, info) => {
    await boot(page, { tweak: withLastAmounts, hash: `#lister/${list}` }, false)
    const pill = amountOf(page, name)
    await expect(pill).toBeVisible()
    await page.evaluate(() => document.scrollingElement!.scrollTo({ top: document.scrollingElement!.scrollHeight, behavior: 'instant' }))
    await settleFrame(page)
    const fab = page.getByRole('button', { name: 'Tilføj', exact: true })
    if (info.project.name.startsWith('desktop') && !(await fab.isVisible())) return
    const a = (await pill.boundingBox())!
    const b = (await fab.boundingBox())!
    const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
    expect(apart, `pill ${JSON.stringify(a)} under Tilføj ${JSON.stringify(b)}`).toBe(true)
    if (list === 'l-indkob') await shoot(page, 'list-bottom', info.project.name)
  })
}
