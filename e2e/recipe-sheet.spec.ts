import { wipe } from './accounts'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { closeSheet, goTab, grid, openRecipe, OVERNIGHT, recipeCard, search, sheet } from './recipeFlow'

test.beforeAll(wipe)

test('sheet shows photo, meta line, ingredients and method', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'Chili con carne')
  const info = await openRecipe(page, recipeCard(grid(page), 'Chili con carne'))
  const s = sheet(page)
  await shot('opskrift')
  observe('Chili con carne sheet', [info])

  expect(info.meta).toMatch(/^\d+ min arbejdstid(, \d+ min i alt)?/)
  expect(info.servings).toMatch(/^Til \d+ personer$/)
  const link = s.locator('.recipe-meta a')
  if (await link.count()) {
    await expect(link).toHaveAttribute('target', '_blank')
    expect(new URL((await link.getAttribute('href'))!).hostname.replace(/^www\./, '')).toBe(((await link.textContent()) ?? '').trim())
  }
  await expect(s.getByRole('heading', { name: 'Ingredienser' })).toBeVisible()
  expect(info.ingredients.length).toBeGreaterThan(3)
  await expect(s.getByRole('heading', { name: 'Fremgangsmåde' })).toBeVisible()
  expect(info.steps).toBeGreaterThan(0)

  const photo = s.locator('img.dish-photo-img')
  if (await photo.count()) {
    await expect(photo).toHaveAttribute('alt', info.name)
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 15_000 }).toBe(true)
    if (await link.count()) {
      const credit = s.locator('.dish-photo a.photo-credit')
      await expect(credit).toHaveText(`Foto: ${((await link.textContent()) ?? '').trim()}`)
      await expect(credit).toHaveAttribute('href', (await link.getAttribute('href'))!)
    }
  }
  await s.locator('.steps').scrollIntoViewIfNeeded()
  await shot('fremgangsmåde')
})

test('pre-prep: "Natten over" in the meta line and the note first in the method', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, OVERNIGHT)
  const card = recipeCard(grid(page), OVERNIGHT)
  await expect(card.getByRole('img', { name: 'Start natten over' })).toBeVisible()
  const info = await openRecipe(page, card)
  observe('pre-prep sheet', [info])
  await shot('natten over')
  expect(info.ahead).toBe('Natten over')
  expect(info.prePrep).toEqual(['Natten overGnid svinekammen med salt, og stil den på køl.'])
  const first = await sheet(page).locator('.recipe-body > *').first().getAttribute('class')
  expect(first, 'pre-prep box comes first').toContain('pre-prep')
})

test('Hold skærmen tændt sits by Fremgangsmåde and stays on for the session', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'Chili con carne')
  await openRecipe(page, recipeCard(grid(page), 'Chili con carne'))
  const s = sheet(page)
  const wake = s.getByRole('switch', { name: 'Hold skærmen tændt' })
  const heading = s.getByRole('heading', { name: 'Fremgangsmåde' })
  await expect(wake).toBeVisible()
  await expect(heading).toBeVisible()
  await expect(wake).not.toBeChecked()

  const w = (await wake.locator('xpath=ancestor::label[1]').boundingBox())!
  const h = (await heading.boundingBox())!
  observe('wake toggle and Fremgangsmåde boxes', [{ wake: w, heading: h }])
  expect(await wake.evaluate((el) => Boolean(el.closest('.method')))).toBe(true)
  expect(await wake.evaluate((el) => Boolean(el.closest('.recipe-actions')))).toBe(false)
  expect(Math.abs(w.y + w.height / 2 - (h.y + h.height / 2)), 'same row as the heading').toBeLessThan(16)
  expect(w.x, 'right of the heading').toBeGreaterThanOrEqual(h.x + h.width - 2)

  await wake.click()
  await expect(wake).toBeChecked()
  await shot('skærmen tændt')
  await closeSheet(page)
  await search(page, OVERNIGHT)
  await openRecipe(page, recipeCard(grid(page), OVERNIGHT))
  await expect(sheet(page).getByRole('switch', { name: 'Hold skærmen tændt' })).toBeChecked()
  await sheet(page).getByRole('switch', { name: 'Hold skærmen tændt' }).click()
  await expect(sheet(page).getByRole('switch', { name: 'Hold skærmen tændt' })).not.toBeChecked()
})

test('Spørg Sous opens the chat about the recipe', async ({ page, openApp, shot }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'Chili con carne')
  await openRecipe(page, recipeCard(grid(page), 'Chili con carne'))
  await sheet(page).getByRole('button', { name: 'Spørg Sous' }).click()
  const chat = page.getByRole('dialog', { name: 'Sous' })
  await expect(chat).toBeVisible()
  await expect(chat.locator('.chat-where')).toContainText('Chili con carne')
  await expect(chat.getByText('Hej, jeg er Sous, din souschef.')).toBeVisible()
  await shot('sous om opskriften')
  await chat.getByRole('button', { name: 'Luk' }).click()
  await expect(chat).toBeHidden()
  await expect(sheet(page)).toBeVisible()
})

test('the sheet closes with Esc, the scrim and the back button, and the page stays', async ({ page, openApp }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'Chili con carne')
  const card = recipeCard(grid(page), 'Chili con carne')

  await openRecipe(page, card)
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toBeHidden()

  await openRecipe(page, card)
  await page.locator('.scrim').click({ position: { x: 10, y: 10 } })
  await expect(sheet(page)).toBeHidden()

  await openRecipe(page, card)
  await page.goBack()
  await expect(sheet(page)).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: 'Opskrifter' })).toBeVisible()
  await expect(page.getByPlaceholder('Søg opskrifter')).toHaveValue('Chili con carne')
})
