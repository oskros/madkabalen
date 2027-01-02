import { expect, test, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { boot } from './harness'
import type { World } from './world'

/** Where the screenshots of a run go, when asked for; the assertions run either way. */
const SHOTS = process.env.SOUS_ORDER_SHOTS

const ASKED = 'Byt torsdag d 17 ud med noget simpelt med hvid fisk'
const SWAPPED = 'Torsdag er nu torsk i fad med spinat.'

/** The database stores a turn's question and answer in one insert, so both carry the same `created_at`. */
function swapConversation(w: World) {
  const slot = (date: string) => w.tables.plan_slots.find((s) => s.plan_id === 'p-uge51' && s.date === date)!
  slot('2026-12-15').main_id = 'laks-citron'
  slot('2026-12-17').main_id = 'torsk-fad'
  const turn = '2026-12-09T14:50:00.123456+00:00'
  w.tables.chat_messages = [
    { id: 'm-1', role: 'user', content: 'Har du en nem vegetarret?', changes: [], created_at: '2026-12-09T14:45:00.5+00:00', context: null, plan_id: 'p-uge51' },
    {
      id: 'm-2', role: 'assistant', content: 'Prøv porretærten.', created_at: '2026-12-09T14:45:00.5+00:00', context: null, plan_id: 'p-uge51',
      changes: [{ kind: 'recipe', id: 'porretaerte', name: 'Porretærte med gedeost', minutes: 60, active: 25, host: null }],
    },
    { id: 'm-3', role: 'user', content: ASKED, changes: [], created_at: turn, context: null, plan_id: 'p-uge51' },
    {
      id: 'm-4', role: 'assistant', content: SWAPPED, created_at: turn, context: null, plan_id: 'p-uge51',
      changes: [{ date: '2026-12-17', part: 'main', recipe_id: 'torsk-fad', from: 'Frikadeller med kartofler og brun sovs', from_id: 'frikadeller', to: 'Torsk i fad med spinat', plan_id: 'p-uge51' }],
    },
  ]
}

function shotPath(info: TestInfo) {
  const size = info.project.name.startsWith('phone') ? 'phone' : 'pc'
  const dark = info.project.use.colorScheme === 'dark' ? 'dark' : 'light'
  return join(SHOTS!, `sous-order-${size}-${dark}.png`)
}

test('Sous shows each question before its answer', async ({ page }, info) => {
  const { unknown, errors, settled } = await boot(page, { tweak: swapConversation, hash: '#madplan/p-uge51' }, false)
  await page.locator('.sous-tab, .sous-fab').filter({ visible: true }).click()
  const messages = page.locator('.chat-msg')
  await expect(messages).toHaveCount(4)
  await expect(messages.nth(3)).toContainText(SWAPPED)
  await expect(messages.nth(3).locator('.chat-changes')).toContainText('Tor 17.')
  expect(await messages.evaluateAll((els) => els.map((el) => `${el.classList.contains('user') ? 'user' : 'assistant'}: ${el.querySelector('p')?.textContent}`))).toEqual([
    'user: Har du en nem vegetarret?',
    'assistant: Prøv porretærten.',
    `user: ${ASKED}`,
    `assistant: ${SWAPPED}`,
  ])
  await settled()
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await page.locator('.chat-panel').screenshot({ path: shotPath(info), animations: 'disabled', caret: 'hide' })
  }
  expect([...unknown], 'calls the mock does not answer').toEqual([])
  expect(errors, 'page errors').toEqual([])
})
