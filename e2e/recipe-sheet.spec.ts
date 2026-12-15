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
  await s.locator('.steps').first().scrollIntoViewIfNeeded()
  await shot('fremgangsmåde')
})

test('a recipe lacking amounts says so above its ingredients, others do not', async ({ page, openApp, shot }) => {
  await page.route('**/rest/v1/rpc/browse_recipes*', async (route) => {
    const rows = (await (await route.fetch()).json()) as Record<string, unknown>[]
    await route.fulfill({ json: rows.map((r) => ({ ...r, amounts_missing: r.name === 'Chili con carne' })) })
  })
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'Chili con carne')
  await openRecipe(page, recipeCard(grid(page), 'Chili con carne'))
  const note = sheet(page).getByText('Mangler mængder.')
  await expect(note).toBeVisible()
  const ingredients = sheet(page).locator('section.ing')
  expect(await note.evaluate((el) => Boolean(el.closest('section.ing'))), 'note sits with the ingredients').toBe(true)
  const n = (await note.boundingBox())!
  const h = (await ingredients.getByRole('heading', { name: 'Ingredienser' }).boundingBox())!
  const t = (await ingredients.locator('table').boundingBox())!
  expect(n.y, 'under the heading').toBeGreaterThanOrEqual(h.y + h.height - 2)
  expect(n.y + n.height, 'above the lines').toBeLessThanOrEqual(t.y + 2)
  await shot('mangler mængder')
  await closeSheet(page)

  await search(page, OVERNIGHT)
  await openRecipe(page, recipeCard(grid(page), OVERNIGHT))
  await expect(sheet(page).getByRole('heading', { name: 'Ingredienser' })).toBeVisible()
  await expect(sheet(page).getByText('Mangler mængder.')).toHaveCount(0)
})

test('pre-prep: "Natten over" heads the banner, first in the method', async ({ page, openApp, shot }) => {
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

test('Hold skærmen tændt sits under Fremgangsmåde and stays on for the session', async ({ page, openApp, shot }) => {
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
  expect(w.y, 'on its own row under the heading').toBeGreaterThanOrEqual(h.y + h.height - 2)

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

test('the recipe sheet closes from a back arrow on a phone and an X on desktop, and has no Spørg Sous', async ({ page, openApp }) => {
  await openApp()
  await goTab(page, 'Opskrifter')
  await search(page, 'Chili con carne')
  await openRecipe(page, recipeCard(grid(page), 'Chili con carne'))
  const wide = (page.viewportSize()?.width ?? 0) >= 760
  await expect(sheet(page).getByRole('button', { name: wide ? 'Luk' : 'Tilbage' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: wide ? 'Tilbage' : 'Luk' })).toBeHidden()
  await expect(sheet(page).getByRole('button', { name: 'Spørg Sous' })).toHaveCount(0)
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
