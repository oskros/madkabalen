import type { Locator } from '@playwright/test'
import { expect, test } from './fixtures'
import { goTab, grid, openRecipe, recipeCard, search, sheet } from './recipeFlow'

test.beforeEach(({}, info) => {
  test.skip(!info.project.name.startsWith('phone'), 'text selection on tap is a phone complaint')
})

const userSelect = (l: Locator) => l.evaluate((el) => getComputedStyle(el).userSelect)

async function expectSelect(l: Locator, value: 'none' | 'text') {
  await expect(l).toBeVisible()
  expect(await userSelect(l), await l.evaluate((el) => el.outerHTML.slice(0, 120))).toBe(value)
}

test('buttons, tabs, headings and cards do not select on tap; recipe text, Sous answers and fields do', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  const tabs = page.locator('nav.tabs')
  await expectSelect(tabs.getByRole('link', { name: 'Madplan', exact: true }), 'none')
  await expectSelect(page.getByRole('heading', { level: 1, name: 'Opskrifter' }), 'none')

  const field = page.getByPlaceholder('Søg opskrifter')
  await expectSelect(field, 'text')
  await field.click()
  await page.keyboard.type('Chili')
  await page.keyboard.press('Home')
  await page.keyboard.insertText('X ')
  await expect(field).toHaveValue('X Chili')
  await field.fill('')

  await search(page, 'Chili con carne')
  const card = recipeCard(grid(page), 'Chili con carne')
  await expectSelect(card, 'none')
  await expectSelect(card.locator('.recipe-card-name'), 'none')
  await openRecipe(page, card)
  const s = sheet(page)
  await expectSelect(s.getByRole('heading', { name: 'Ingredienser' }), 'none')
  await expectSelect(s.locator('.ing td.item').first(), 'text')
  await expectSelect(s.locator('.steps li p').first(), 'text')
  await shot('recipe sheet')
  await page.keyboard.press('Escape')
  await expect(s).toBeHidden()

  await page.route('**/functions/v1/chat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: `${JSON.stringify({ type: 'done', reply: 'Prøv en linsesuppe.', changes: [], budget: { spent: 1000, budget: 200000 } })}\n`,
    }))
  await tabs.getByRole('button', { name: 'Spørg Sous', exact: true }).click()
  const sous = page.getByRole('dialog', { name: 'Sous' })
  await expect(sous).toBeVisible()
  await expectSelect(sous.getByRole('heading', { name: 'Sous' }), 'none')
  await expectSelect(sous.getByRole('button', { name: 'Luk' }), 'none')
  const message = sous.getByRole('textbox', { name: 'Besked til Sous' })
  await expectSelect(message, 'text')
  await message.click()
  await page.keyboard.type('suppe')
  await page.keyboard.press('Home')
  await page.keyboard.insertText('Noget med ')
  await expect(message).toHaveValue('Noget med suppe')
  await message.press('Enter')
  const answer = sous.locator('.chat-msg.assistant p').last()
  await expect(answer).toHaveText('Prøv en linsesuppe.')
  await expectSelect(answer, 'text')
  await expectSelect(sous.locator('.chat-msg.user p').last(), 'text')
  await shot('Sous answer')
})
