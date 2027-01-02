import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot, dialog, openRecipe } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.AMOUNT_SHOTS

const NUMBER = /\d+,\d+|\d*[¼½¾]/

function withAmounts(w: World) {
  const laks = w.tables.recipes.find((r) => r.id === 'laks-citron')!
  const ingredients = structuredClone(laks.ingredients) as { item: string }[]
  ingredients[3].item = '0,25 tsk stødt spidskommen'
  ingredients[5].item = '1,5 dl creme fraiche'
  ingredients[6].item = '½ tsk revet hvidløg'
  laks.ingredients = ingredients
  laks.corrections = [{ target: 'line', idx: 5, source: '15 dl creme fraiche' }]
  w.tables.list_items[0] = { ...w.tables.list_items[0], name: 'Fløde', key: 'fløde', qty: 2.4, unit: 'kg' }
  w.rpc.household_staples = (w.rpc.household_staples as Record<string, unknown>[]).map((s) => s.id === 'ris' ? { ...s, per_person: 400 } : s)
  const evening = w.tables.plan_slots.find((s) => s.plan_id === 'p-uge51' && s.date === '2026-12-16')!
  evening.staple_id = 'ris'
  w.tables.chat_messages = [
    { id: 'm-1', role: 'user', content: 'Hvor meget fløde?', changes: [], created_at: '2026-12-09T17:00:00Z', context: null, plan_id: null },
    { id: 'm-2', role: 'assistant', content: 'Brug 1,5 dl fløde og ½ tsk salt.', changes: [], created_at: '2026-12-09T17:00:05Z', context: null, plan_id: null },
  ]
}

async function phone(page: Page, info: TestInfo) {
  if (info.project.name.startsWith('phone')) await page.setViewportSize({ width: 412, height: 915 })
}

async function shot(info: TestInfo, name: string, element: Locator) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await element.page().evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const size = info.project.name.startsWith('phone') ? 'phone' : 'pc'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  await element.screenshot({ path: join(SHOTS, `${name}-${size}-${dark}.png`), animations: 'disabled', caret: 'hide' })
}

/**
 * Each number in `element` measured as laid out, beside the same text set in the same font with no
 * font features, spacing or splitting: a gap around the comma makes the first wider than the second.
 */
function numberWidths(element: Locator) {
  return element.evaluate((el, source) => {
    const pattern = new RegExp(source, 'g')
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const out: { text: string; laidOut: number; plain: number }[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const m of node.textContent!.matchAll(pattern)) {
        const range = document.createRange()
        range.setStart(node, m.index)
        range.setEnd(node, m.index + m[0].length)
        const css = getComputedStyle(node.parentElement!)
        const plain = document.createElement('span')
        plain.textContent = m[0]
        Object.assign(plain.style, {
          position: 'absolute', whiteSpace: 'pre', fontFamily: css.fontFamily, fontSize: css.fontSize, fontWeight: css.fontWeight,
          fontStyle: css.fontStyle, fontStretch: css.fontStretch, fontVariationSettings: css.fontVariationSettings,
          fontFeatureSettings: 'normal', fontVariantNumeric: 'normal', letterSpacing: 'normal', wordSpacing: 'normal',
        })
        document.body.append(plain)
        out.push({ text: m[0], laidOut: Math.round(range.getBoundingClientRect().width * 10) / 10, plain: Math.round(plain.getBoundingClientRect().width * 10) / 10 })
        plain.remove()
      }
    }
    return out
  }, NUMBER.source)
}

async function expectTight(element: Locator, expected: string[]) {
  const widths = await numberWidths(element)
  expect(widths.map((w) => w.text)).toEqual(expect.arrayContaining(expected))
  for (const w of widths) expect(w.laidOut, `width of "${w.text}"`).toBeLessThanOrEqual(w.plain + 1)
}

test('decimal amounts in the recipe sheet read as one number and the amount column stays right-aligned', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors, settled } = await boot(page, { tweak: withAmounts, hash: '#opskrifter' }, false)
  await openRecipe(page)
  const ing = dialog(page).locator('section.ing')
  await expect(ing).toContainText('1,5 dl')
  await expect(ing.getByRole('button', { name: 'Rettet. Vis kildens tekst' })).toBeVisible()
  await settled()
  await shot(info, 'recipe', ing)

  await expectTight(ing, ['0,25', '1,5', '½'])
  const rights = await ing.locator('td.amt').evaluateAll((cells) => cells.filter((c) => c.textContent).map((c) => {
    const range = document.createRange()
    range.selectNodeContents(c)
    return Math.round(range.getBoundingClientRect().right)
  }))
  expect(new Set(rights).size, `right edges ${rights.join(', ')}`).toBe(1)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a decimal amount on the shopping list reads as one number', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors } = await boot(page, { tweak: withAmounts, hash: '#lister/l-indkob' }, false)
  const row = page.locator('.item-tap', { hasText: 'Fløde' }).filter({ visible: true }).first()
  await expect(row.locator('.row-qty')).toHaveText('2,4 kg')
  await shot(info, 'list', row)
  await expectTight(row.locator('.row-qty'), ['2,4'])
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('a decimal amount in a Sous answer reads as one number', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors } = await boot(page, { tweak: withAmounts, hash: '#madplan' }, false)
  await page.locator('.sous-tab, .sous-fab').filter({ visible: true }).click()
  const answer = page.locator('.chat-msg.assistant', { hasText: '1,5 dl' })
  await expect(answer).toBeVisible()
  await shot(info, 'sous', answer)
  await expectTight(answer, ['1,5', '½'])
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})

test('the staple line shows no amount; its recipe does', async ({ page }, info) => {
  await phone(page, info)
  const { unknown, errors } = await boot(page, { tweak: withAmounts, hash: '#madplan/p-uge51' }, false)
  const evening = page.locator('li.day[data-date="2026-12-16"]')
  await expect(evening.locator('.side-row')).not.toContainText('1¾ kg')
  await evening.locator('.staple-line', { hasText: 'Ris' }).click()
  const amount = dialog(page).locator('.ing td.amt').first()
  await expect(amount).toHaveText(/^\d+ dl$/)
  await shot(info, 'staple', amount)
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
