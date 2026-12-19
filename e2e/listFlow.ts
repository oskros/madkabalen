import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures'
import { findSelf, openCards, openCreate, removeSides } from './plans'
import { openSettings } from './nav'

/**
 * Three dinners with known ingredients (4 servings each) so the grocery lines are predictable for the 2-person test household:
 * hakket oksekød in the first two (520 g + 300 g), gulerødder in the last two, laks and hakket oksekød for the freezer step,
 * and salt, peber, olivenolie, smør and hvedemel as staples.
 */
export const DISHES = ['Chili con carne', 'Stående bolognese', 'Faringlaseret laks med lun rodfrugtsalat'] as const
const DISH_SOURCES: Record<string, string> = { 'Chili con carne': 'skagenfood.dk' }

export const tabs = (page: Page) => page.locator('nav.tabs')

export async function goTab(page: Page, name: 'Madplan' | 'Lister' | 'Opskrifter' | 'Indstillinger') {
  if (name === 'Indstillinger') return openSettings(page)
  await tabs(page).getByRole('link', { name }).click()
  await expect(tabs(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
}

/** Ny madplan for the next free evenings, each dinner set through "Søg", sides removed, then "Gem". */
export async function makeReadyPlan(page: Page, dishes: readonly string[] = DISHES) {
  await goTab(page, 'Madplan')
  const sheet = await openCreate(page)
  const days = sheet.getByRole('group', { name: 'Dage i madplanen' }).getByRole('button')
  await expect(days.first()).toBeVisible()
  const pressed = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-pressed') === 'true'))
  expect(pressed).toBeGreaterThanOrEqual(0)
  for (let k = 1; k < dishes.length; k++) await days.nth(pressed + k).click()
  await expect(sheet.getByRole('status')).toContainText(`${dishes.length} middage`)
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(sheet).toBeHidden()

  await expect(openCards(page)).toHaveCount(dishes.length, { timeout: 20_000 })
  for (let i = 0; i < dishes.length; i++) {
    await findSelf(page, openCards(page).nth(i))
    await page.getByPlaceholder('Søg opskrifter').fill(dishes[i])
    await recipeCard(page, dishes[i], DISH_SOURCES[dishes[i]]).click()
    await page.getByRole('button', { name: /^Brug til / }).click()
    await expect(dish(page, dishes[i])).toBeVisible({ timeout: 15_000 })
  }
  await removeSides(page)
  await settle(page)
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeEnabled()
  await settle(page)
}

/** Lets the plan's saves and grocery fetches finish, as a person reading the plan before pressing on would. */
export async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
  await page.waitForLoadState('networkidle')
}

/** The dates of the plan's dinners, in day order, as the plan view holds them. */
export const planDates = (page: Page) => page.locator('li.day[data-date]').evaluateAll((els) => els.map((e) => e.getAttribute('data-date')!))

const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag']
export const weekday = (iso: string) => WEEKDAYS[new Date(`${iso}T12:00:00`).getDay()]
const SHORT = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']
/** "tor 10." as list lines name a dinner. */
export const shortDay = (iso: string) => `${SHORT[new Date(`${iso}T12:00:00`).getDay()]} ${Number(iso.slice(8))}.`

export const recipeCard = (page: Page, name: string, source?: string) => {
  const cards = page.getByRole('button').filter({ has: page.getByText(name, { exact: true }) })
  return (source ? cards.filter({ hasText: source }) : cards).first()
}

export const dish = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** The rows a person sees on an open list: name, amount, sub-text (days and dishes, or who), checked state, aisle. */
export async function listLines(page: Page) {
  return page.locator('.section-card').evaluateAll((sections) =>
    sections.flatMap((s) => {
      const aisle = s.querySelector('h2 > span')?.textContent ?? s.querySelector('h2')?.textContent ?? ''
      return [...s.querySelectorAll('li.item-row')].map((li) => ({
        aisle,
        name: li.querySelector('.strike')?.textContent ?? '',
        optional: !!li.querySelector('.row-optional'),
        amount: li.querySelector('.row-qty')?.textContent ?? '',
        sub: li.querySelector('.row-hint')?.textContent ?? '',
        checked: li.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true',
      }))
    }),
  )
}

/** A list row's line by its item name. */
export function rowLine(scope: Page | Locator, name: string) {
  const page = 'context' in scope ? scope : scope.page()
  return scope.locator('li.item-row').filter({ has: page.locator('.strike').getByText(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) })
}

/** A list row's checkmark by its item name: the only part of the row that ticks it. */
export const row = (scope: Page | Locator, name: string) => rowLine(scope, name).getByRole('checkbox')

/** The have-review items of the current stage: name, meta (amount, evt., day), ticked. */
export async function reviewItems(page: Page) {
  return page.locator('.have-item').evaluateAll((els) =>
    els.map((e) => ({
      group: e.closest('section')?.getAttribute('aria-label') ?? '',
      name: (e.querySelector('.have-name')?.textContent ?? '').toLocaleLowerCase('da-DK'),
      meta: e.querySelector('.have-meta')?.textContent ?? '',
      had: (e.querySelector('input') as HTMLInputElement | null)?.checked ?? false,
    })),
  )
}

/** List changes waiting in this device's queue to reach the server. */
export const queued = (page: Page) => page.evaluate(() =>
  Object.keys(localStorage).filter((k) => k.startsWith('madplan-list-queue:')).reduce((n, k) => n + (JSON.parse(localStorage.getItem(k) ?? '[]') as unknown[]).length, 0))

/** Waits until this device has sent every list change, as a person's phone would before they close it. */
export async function synced(page: Page) {
  await expect.poll(() => queued(page), { timeout: 15_000 }).toBe(0)
  await settle(page)
}

/** The current step's items, once the slide from the previous step has finished and only this step is on screen. */
export async function stageItems(page: Page) {
  const total = Number((await page.locator('.have-progress').textContent())!.match(/af (\d+) har I$/)![1])
  await expect.poll(async () => (await reviewItems(page)).length).toBe(total)
  return reviewItems(page)
}

