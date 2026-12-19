import type { Page, Route } from '@playwright/test'
import { expect, test } from './fixtures'
import { signIn, wipe } from './accounts'
import { reload, trackWrites } from './network'
import { observe } from './observe'
import { copenhagenToday } from './plans'
import { settingsSection } from './recipeFlow'
import { openSettings } from './nav'

test.beforeAll(wipe)
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop-light', 'Sous runs in desktop-light only, to keep the model spend small')
})

const ANSWER_MS = 90_000

const tab = (page: Page, name: string) => page.locator('nav.tabs').getByRole('link', { name, exact: true })
const sous = (page: Page) => page.getByRole('dialog', { name: 'Sous' })
const field = (page: Page) => sous(page).getByRole('textbox', { name: 'Besked til Sous' })
const sendButton = (page: Page) => sous(page).getByRole('button', { name: 'Send til Sous' })
const answers = (page: Page) => sous(page).locator('.chat-msg.assistant')
const lastAnswer = (page: Page) => answers(page).last()

const sousButton = (page: Page) => page.getByRole('button', { name: 'Spørg Sous', exact: true })

async function openSous(page: Page) {
  await sousButton(page).click()
  await expect(sous(page)).toBeVisible()
  await expect(sous(page).getByText('Henter samtalen…')).toHaveCount(0)
}

async function closeSous(page: Page) {
  await sous(page).getByRole('button', { name: 'Luk' }).click()
  await expect(sous(page)).toBeHidden()
}

async function ask(page: Page, text: string) {
  const before = await answers(page).count()
  await field(page).fill(text)
  await field(page).press('Enter')
  await expect(answers(page)).toHaveCount(before + 1, { timeout: ANSWER_MS })
  await expect(sous(page).locator('.chat-error')).toHaveCount(0)
  const reply = (await lastAnswer(page).locator('p').first().innerText()).trim()
  expect(reply.length).toBeGreaterThan(0)
  return reply
}

async function makePlan(page: Page) {
  await tab(page, 'Madplan').click()
  await page.getByRole('button', { name: /^Ny madplan/ }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Ny madplan' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(sheet).toBeHidden()
  const dish = page.locator('li.day button.dish').first()
  await expect(dish).toBeVisible({ timeout: 30_000 })
  return dish
}

type Row = { id: string; name: string }
async function recipeFromExplore(page: Page): Promise<Row> {
  const seen: Promise<Row | null>[] = []
  page.on('response', (r) => {
    if (!r.url().includes('/rest/v1/') || !r.ok()) return
    seen.push(r.json().then((rows) => {
      const row = Array.isArray(rows) ? rows.find((x) => typeof x?.id === 'string' && typeof x?.name === 'string' && 'source_url' in x) : null
      return row ? { id: row.id, name: row.name } : null
    }, () => null))
  })
  await tab(page, 'Opskrifter').click()
  await expect(page.locator('.recipe-card').first()).toBeVisible()
  const row = (await Promise.all(seen)).find(Boolean)
  if (!row) throw new Error('No recipe rows seen on Opskrifter')
  return row
}

const done = (reply: string, changes: unknown[] = []) => (route: Route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/x-ndjson',
    body: `${JSON.stringify({ type: 'status', text: 'Tænker…' })}\n${JSON.stringify({ type: 'done', reply, changes, budget: { spent: 1000, budget: 200000 } })}\n`,
  })

test('on desktop Sous pops up from the round button, leaves the page usable and closes with the button or Escape', async ({ page, openApp, shot }) => {
  await openApp()
  await openSettings(page)
  const button = sousButton(page)
  await expect(page.getByRole('navigation', { name: 'Hovedmenu' }).getByRole('button', { name: 'Spørg Sous' })).toHaveCount(0)
  await expect(button).toHaveAttribute('aria-expanded', 'false')

  await openSous(page)
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(field(page)).toBeFocused()
  const [fab, panel] = [await button.boundingBox(), await sous(page).boundingBox()]
  expect(panel!.y + panel!.height).toBeLessThanOrEqual(fab!.y)
  expect(Math.round(panel!.x + panel!.width)).toBe(Math.round(fab!.x + fab!.width))
  await expect(page.locator('.scrim')).toHaveCount(0)
  await shot('Sous open above its button')

  await tab(page, 'Madplan').click()
  await expect(tab(page, 'Madplan')).toHaveAttribute('aria-current', 'page')
  await expect(sous(page)).toBeVisible()
  await button.click()
  await expect(sous(page)).toBeHidden()
  await expect(button).toBeFocused()
  await expect(button).toHaveAttribute('aria-expanded', 'false')

  await openSous(page)
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sous(page)).toBeHidden()
  await expect(button).toBeFocused()
})

test('Spørg Sous on a recipe answers about it and blocks a second send while answering', async ({ page, openApp, shot }) => {
  await openApp()
  await tab(page, 'Opskrifter').click()
  await page.locator('.recipe-card').first().click()
  const sheet = page.locator('.recipe-sheet[role="dialog"]')
  await expect(sheet).toBeVisible()
  const recipe = (await sheet.getByRole('heading', { level: 2 }).innerText()).trim()
  await sheet.getByRole('button', { name: 'Spørg Sous' }).click()

  await expect(sous(page)).toBeVisible()
  await expect(sous(page).getByRole('heading', { name: 'Sous' })).toBeVisible()
  await expect(sous(page)).toHaveAttribute('data-scope', recipe)
  await expect(sous(page).getByText('Hej, jeg er Sous, din souschef.')).toBeVisible()
  const chips = await sous(page).locator('.chat-starters .sous-starter').allInnerTexts()
  observe('recipe chips', chips)
  expect(chips.length).toBeGreaterThan(0)
  await expect(field(page)).toBeFocused()
  await shot('Sous on a recipe')

  await field(page).fill('Hvilke ingredienser skal jeg bruge?')
  await field(page).press('Enter')
  await expect(sous(page).getByRole('status')).toBeVisible()
  await expect(field(page)).toBeDisabled()
  await expect(sendButton(page)).toBeDisabled()
  await shot('Sous answering, field locked')
  await sendButton(page).click({ force: true })

  await expect(answers(page)).toHaveCount(1, { timeout: ANSWER_MS })
  await expect(sous(page).locator('.chat-msg.user')).toHaveCount(1)
  await expect(field(page)).toBeEnabled()
  await expect(sous(page).locator('.chat-error')).toHaveCount(0)
  const reply = (await lastAnswer(page).innerText()).trim()
  observe('recipe answer', [{ recipe, reply }])
  expect(reply.length).toBeGreaterThan(0)
  await expect(sous(page).locator('.chat-budget')).toHaveText(/^Kvote i dag: \d+ % tilbage$/)
  await shot('recipe answer')
})

test('Sous swaps a dinner in the draft plan and Fortryd puts it back, then the card says Madplan slettet', async ({ page, openApp, shot }) => {
  await openApp()
  const dish = await makePlan(page)
  const before = (await dish.innerText()).trim()
  await shot('draft plan')

  await openSous(page)
  await expect(sous(page)).toHaveAttribute('data-scope', 'Madplan')
  await expect(field(page)).toHaveAttribute('placeholder', 'Spørg eller byt…')
  const reply = await ask(page, 'Byt aftensmaden ud med en anden ret.')
  observe('swap reply', [{ before, reply }])
  const card = lastAnswer(page).locator('.change-card')
  await expect(card).toHaveCount(1)
  await expect(card.locator('s')).toHaveText(before)
  const to = (await card.locator('.change-to').innerText()).trim()
  await expect(card.getByRole('button', { name: 'Fortryd' })).toBeEnabled()
  await shot('swap card')
  await closeSous(page)

  await expect(dish).toHaveText(to)
  expect(to).not.toBe(before)
  observe('swap', [{ before, after: to, reply }])
  await shot('plan after swap')

  await openSous(page)
  await lastAnswer(page).getByRole('button', { name: 'Fortryd' }).click()
  await expect(lastAnswer(page).locator('.change-card').getByText('Fortrudt')).toBeVisible()
  await shot('swap undone')
  await closeSous(page)
  await expect(dish).toHaveText(before)

  await page.getByRole('button', { name: 'Kassér forslaget' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kassér', exact: true }).click()
  await expect(page.getByText('Ingen middage planlagt.')).toBeVisible()
  await page.reload()
  await expect(page.locator('nav.tabs')).toBeVisible()
  await openSous(page)
  await expect(sous(page).locator('.change-card.gone').getByText('Madplan slettet')).toBeVisible()
  await shot('card after plan deleted')
})

test('on a saved plan Sous only proposes; Byt swaps the dinner, keeps the plan saved and the list follows', async ({ page, openApp, shot }) => {
  await openApp()
  const recipe = await recipeFromExplore(page)
  await makePlan(page)
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeVisible()

  const { client } = await signIn('e2e-1')
  const { data: slots, error } = await client.from('plan_slots').select('plan_id, date, main_id').gte('date', copenhagenToday()).order('date').limit(1)
  if (error || !slots?.length) throw new Error(`No saved dinner ahead: ${error?.message}`)
  const slot = slots[0] as { plan_id: string; date: string; main_id: string }
  expect(slot.main_id).not.toBe(recipe.id)
  const dish = page.locator(`li.day[data-date="${slot.date}"] button.dish`)
  const before = (await dish.innerText()).trim()
  const proposal = { date: slot.date, part: 'main', recipe_id: recipe.id, from: before, from_id: slot.main_id, to: recipe.name, plan_id: slot.plan_id, proposed: true }
  await page.route('**/functions/v1/chat', done('Forslag klar.', [proposal]))

  await openSous(page)
  await expect(sous(page)).toHaveAttribute('data-scope', 'Madplan')
  await field(page).fill('Byt middagen til noget med kylling under en halv time')
  await field(page).press('Enter')
  const card = lastAnswer(page).locator('.change-card')
  await expect(card).toHaveClass(/\bask\b/)
  await expect(card.locator('s')).toHaveText(before)
  await expect(card.getByRole('button', { name: /^Behold / })).toBeEnabled()
  await shot('proposal on saved plan')
  await closeSous(page)
  await expect(dish).toHaveText(before)

  const lines = async () => {
    const { data } = await client.from('list_items').select('recipe_id').eq('plan_id', slot.plan_id)
    return ((data ?? []) as { recipe_id: string | null }[]).map((r) => r.recipe_id)
  }
  await expect.poll(async () => (await lines()).includes(slot.main_id), { timeout: 15_000 }).toBe(true)

  await openSous(page)
  const to = (await card.locator('.change-to').innerText()).trim()
  await card.getByRole('button', { name: /^Byt / }).click()
  await expect(card.getByRole('button', { name: 'Fortryd' })).toBeEnabled()
  await closeSous(page)
  await expect(dish).toHaveText(to)
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeVisible()
  await shot('saved plan after Byt')

  await expect.poll(async () => (await lines()).includes(slot.main_id), { timeout: 15_000 }).toBe(false)
  observe('list after Byt', [{ before, to, newDishLines: (await lines()).filter((id) => id === recipe.id).length }])
})

test('Sous refuses to rename the family; the conversation follows across tabs and stays private', async ({ page, second, openApp, shot, shotSecond }) => {
  await openApp()
  await openSettings(page)
  await openSous(page)
  await expect(sous(page)).toHaveAttribute('data-scope', 'Indstillinger')
  const reply = await ask(page, 'Skift familienavnet til Pizzabanden.')
  observe('refused rename', [{ reply }])
  await expect(lastAnswer(page).locator('.change-card')).toHaveCount(0)
  await shot('rename refused')
  await closeSous(page)
  await page.reload()
  await settingsSection(page, 'Familie')
  await expect(page.getByRole('textbox', { name: 'Familienavn' })).toHaveValue('E2E')

  await tab(page, 'Lister').click()
  await openSous(page)
  await expect(sous(page)).toHaveAttribute('data-scope', /^(Lister|Indkøb)$/)
  await expect(sous(page).locator('.chat-msg.user').last()).toContainText('Skift familienavnet til Pizzabanden.')
  await expect(sous(page).getByText('Hej, jeg er Sous, din souschef.')).toHaveCount(0)
  observe('history', [{ userMessages: await sous(page).locator('.chat-msg.user').count() }])
  await shot('history on Lister')

  await openApp(second)
  await openSous(second)
  await expect(sous(second).getByText('Hej, jeg er Sous, din souschef.')).toBeVisible()
  await expect(sous(second).locator('.chat-msg')).toHaveCount(0)
  await shotSecond('empty history for e2e-2')
})

test('Sous changes dinner time and adds to Indkøb, each with a Fortryd card', async ({ page, openApp, shot }) => {
  const writesDone = trackWrites(page)
  await openApp()
  await settingsSection(page, 'Madplan')
  await expect(page.locator('#dinner-time')).toHaveValue('18:00')
  await openSous(page)
  const reply = await ask(page, 'Vi spiser kl. 18.30. Tilføj også mælk til Indkøb.')
  const cards = lastAnswer(page).locator('.change-card')
  observe('setting and list cards, as first drawn', [{ reply, cards: await cards.allInnerTexts() }])
  const setting = cards.filter({ hasText: '18.30' })
  const list = cards.filter({ hasText: /mælk/i })
  await expect(setting).toHaveCount(1)
  await expect(setting.locator('s')).toHaveText('18.00')
  await expect(setting.getByRole('button', { name: 'Fortryd' })).toBeVisible()
  await expect(list).toHaveCount(1)
  await expect(list).toContainText('Indkøb')
  await expect(list.getByRole('button', { name: 'Fortryd' })).toBeVisible()
  await shot('setting and list cards')
  await closeSous(page)

  await writesDone()
  await reload(page)
  await settingsSection(page, 'Madplan')
  await expect(page.locator('#dinner-time')).toHaveValue('18:30')
  await openSous(page)
  await setting.getByRole('button', { name: 'Fortryd' }).click()
  await expect(setting.getByText('Fortrudt')).toBeVisible()
  await shot('setting undone')
  await closeSous(page)
  await writesDone()
  await reload(page)
  await settingsSection(page, 'Madplan')
  await expect(page.locator('#dinner-time')).toHaveValue('18:00')

  await tab(page, 'Lister').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Indkøb' })).toBeVisible()
  await expect(page.locator('main').getByText(/^mælk$/i).first()).toBeVisible()
  await shot('milk on Indkøb')
})

test('a recipe card in an answer opens the recipe', async ({ page, openApp, shot }) => {
  await openApp()
  const recipe = await recipeFromExplore(page)
  await page.route('**/functions/v1/chat', done('Prøv denne.', [{ kind: 'recipe', id: recipe.id, name: recipe.name, minutes: 30, host: 'eksempel.dk' }]))
  await openSous(page)
  await field(page).fill('Noget med laks')
  await field(page).press('Enter')
  const card = lastAnswer(page).locator('.chat-recipe')
  await expect(card).toHaveCount(1)
  await shot('recipe card in answer')
  await card.click()
  await expect(sous(page)).toBeHidden()
  await expect(page.locator('.recipe-sheet[role="dialog"]')).toBeVisible()
  observe('opened from chat', [recipe])
  await shot('recipe opened from chat')
})

test('a failed answer shows the error and gives the text back', async ({ page, openApp, shot }) => {
  await openApp()
  await page.route('**/functions/v1/chat', (route) => route.abort('failed'))
  await openSous(page)
  await field(page).fill('Hvad skal vi have i dag?')
  await field(page).press('Enter')
  await expect(sous(page).getByText('Sous svarede ikke. Prøv igen.')).toBeVisible()
  await expect(field(page)).toHaveValue('Hvad skal vi have i dag?')
  await shot('no answer')
})

test('the server refuses a second answer at a time with Sous svarer allerede', async ({ page, openApp, shot }) => {
  await openApp()
  await page.route('**/functions/v1/chat', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Sous svarer allerede.' }) }))
  await openSous(page)
  await field(page).fill('Hej')
  await field(page).press('Enter')
  await expect(sous(page).getByText('Sous svarer allerede.')).toBeVisible()
  await expect(field(page)).toHaveValue('Hej')
  await shot('already answering')
})

test('a spent budget gives Sous the rest of the day off', async ({ page, openApp, shot }) => {
  await page.route('**/rest/v1/rpc/my_llm_budget', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ spent_micro_usd: 200000, budget_micro_usd: 200000 }]) }))
  await openApp()
  await openSous(page)
  await expect(sous(page).getByText('Sous har fri resten af dagen.')).toBeVisible()
  await expect(field(page)).toBeDisabled()
  await expect(field(page)).toHaveAttribute('placeholder', 'Prøv igen i morgen')
  await shot('budget spent')
})

test('Chat med Sous off hides the button on every tab for this person only', async ({ page, second, openApp, shot }) => {
  await openApp()
  await settingsSection(page, 'Appen')
  const toggle = page.getByRole('switch', { name: 'Chat med Sous' })
  await expect(toggle).toBeChecked()
  const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/person_prefs') && r.request().method() === 'POST')
  await toggle.click()
  const res = await saved
  observe('chat_off save', [{ status: res.status(), body: (await res.text()).slice(0, 300) }])
  await expect(toggle).not.toBeChecked()
  expect(res.ok()).toBe(true)
  for (const name of ['Madplan', 'Lister', 'Opskrifter', 'Indstillinger']) {
    await (name === 'Indstillinger' ? openSettings(page) : tab(page, name).click())
    await expect(sousButton(page)).toHaveCount(0)
  }
  await shot('Sous off')

  await openApp(second)
  await expect(sousButton(second)).toBeVisible()

  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(sousButton(page)).toBeVisible()
})
