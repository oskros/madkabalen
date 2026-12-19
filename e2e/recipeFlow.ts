import type { Locator, Page } from '@playwright/test'
import { signIn } from './accounts'
import { ORIGIN, type TestUser } from './env'
import { expect, test } from './fixtures'
import { observe } from './observe'
import { findSelf, openCards, openCreate, removeSides } from './plans'
import { openSettings } from './nav'

export async function farExpirySession(user: TestUser) {
  const { storage } = await signIn(user)
  const later = (value: string) => {
    const session = JSON.parse(value) as { expires_at?: number }
    if (typeof session?.expires_at !== 'number') return value
    return JSON.stringify({ ...session, expires_at: session.expires_at + 3 * 86_400 })
  }
  return { cookies: [], origins: [{ origin: ORIGIN, localStorage: [...storage].map(([name, value]) => ({ name, value: name.endsWith('-auth-token') ? later(value) : value })) }] }
}

/** 21:00 Copenhagen time on `date`: past the test household's 18:00 dinner plus the two hours before it asks for a rating. */
export const afterDinner = (date: string) => new Date(`${date}T21:00:00+01:00`)

export type Tab = 'Madplan' | 'Lister' | 'Opskrifter' | 'Indstillinger'

/** A main nobody else is likely to see; the only recipe these specs review. */
export const OBSCURE = 'Bagte jordskokker i rød peberfrugtsauce med grünkern'
/** Pre-prep 720 min, so the sheet says "Natten over" with the note "Gnid svinekammen med salt, og stil den på køl." */
export const OVERNIGHT = 'Langtidsstegt flæskesteg med persillerødder, pesto og syltede rødløg'
export const REVIEW_TEXT = 'Testanmeldelse'

export const tabs = (page: Page) => page.locator('nav.tabs')

export async function goTab(page: Page, name: Tab) {
  if (name === 'Indstillinger') return openSettings(page)
  await tabs(page).getByRole('link', { name }).click()
  await expect(tabs(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
}

export async function recipesTab(page: Page, name: 'Alle' | 'Forslag' | 'Favoritter' | 'Egne') {
  const tab = page.getByRole('tab', { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}

export type SettingsSection = 'Familie' | 'Madplan' | 'Påmindelser' | 'Appen'

/** Phones list the settings sections and open one at a time; desktop shows them all on one page. */
export async function settingsSection(page: Page, section: SettingsSection) {
  await goTab(page, 'Indstillinger')
  const link = page.getByRole('navigation', { name: 'Afsnit' }).getByRole('link', { name: new RegExp(`^${section}`) })
  if (await link.count()) await link.click()
  await expect(page.getByRole('heading', { name: section, exact: true }).first()).toBeVisible()
}

export const shelf = (page: Page, title: string) => page.getByRole('region', { name: title })

export type Card = { name: string; meta: string; protein: string; time: string; minutes: number | null; prep: string | null; source: string | null; rating: string | null }

export async function cards(scope: Locator): Promise<Card[]> {
  return scope.locator('.recipe-card').evaluateAll((els) =>
    els.map((e) => {
      const time = e.querySelector('.recipe-card-time')?.textContent ?? ''
      const m = /(\d+)\s*min/.exec(time)
      return {
        name: e.querySelector('.recipe-card-name')?.textContent ?? '',
        meta: e.querySelector('.recipe-card-meta')?.textContent ?? '',
        protein: e.querySelector('.recipe-card-protein')?.textContent ?? '',
        time,
        minutes: m ? Number(m[1]) : null,
        prep: e.querySelector('.prep-chip')?.getAttribute('aria-label') ?? null,
        source: e.querySelector('.recipe-card-source')?.textContent ?? null,
        rating: e.querySelector('.recipe-card-rating')?.getAttribute('aria-label') ?? null,
      }
    }),
  )
}

export const grid = (page: Page) => page.locator('ul.recipe-grid')

export async function results(page: Page) {
  const count = page.locator('.result-count')
  await expect(count).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('ul.recipe-grid.stale')).toHaveCount(0, { timeout: 20_000 })
  await expect(count.locator('svg')).toHaveCount(0, { timeout: 20_000 })
  const text = (await count.textContent()) ?? ''
  const n = /^Ingen/.test(text) ? 0 : Number(text.replace(/\D/g, ''))
  return { text, total: n }
}

export async function search(page: Page, text: string) {
  await page.getByPlaceholder('Søg opskrifter').fill(text)
  await page.waitForTimeout(400)
  return results(page)
}

export function recipeCard(scope: Page | Locator, name: string) {
  const page = 'page' in scope && typeof scope.page === 'function' ? (scope as Locator).page() : (scope as Page)
  return scope.getByRole('button').filter({ has: page.locator('.recipe-card-name').getByText(name, { exact: true }) }).first()
}

export const sheet = (page: Page) => page.getByRole('dialog').filter({ has: page.locator('.recipe-main') }).last()

export type SheetInfo = { name: string; meta: string; active: number | null; total: number | null; ahead: string | null; prePrep: string[]; season: string | null; servings: string | null; ingredients: string[]; steps: number }

export async function openRecipe(page: Page, card: Locator): Promise<SheetInfo> {
  await card.click()
  const s = sheet(page)
  await expect(s).toBeVisible()
  await expect(s.getByRole('status', { name: 'Henter opskrift' })).toHaveCount(0, { timeout: 15_000 })
  return readSheet(s)
}

export async function readSheet(s: Locator): Promise<SheetInfo> {
  return s.evaluate((root) => {
    const meta = root.querySelector('.recipe-meta')?.textContent ?? ''
    const active = /(\d+) min arbejdstid/.exec(meta)
    const total = /(\d+) min i alt/.exec(meta)
    return {
      name: root.querySelector('.sheet-head h2')?.textContent ?? '',
      meta,
      active: active ? Number(active[1]) : null,
      total: total ? Number(total[1]) : active ? Number(active[1]) : null,
      ahead: root.querySelector('.pre-prep-row strong')?.textContent ?? null,
      prePrep: [...root.querySelectorAll('.pre-prep')].map((e) => e.textContent ?? ''),
      season: root.querySelector('.recipe-meta .season')?.textContent ?? null,
      servings: [...root.querySelectorAll('.recipe-meta span')].map((e) => e.textContent ?? '').find((t) => /^Til \d+ personer$/.test(t)) ?? null,
      ingredients: [...root.querySelectorAll('.ing tr')].map((e) => (e.textContent ?? '').trim()),
      steps: root.querySelectorAll('.steps li').length,
    }
  })
}

export async function closeSheet(page: Page) {
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toBeHidden()
}

export const filterColumn = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024

export const filterSheet = (page: Page) =>
  filterColumn(page) ? page.getByRole('complementary', { name: 'Filtre' }) : page.getByRole('dialog', { name: 'Filtre' })

export async function openFilters(page: Page) {
  if (!filterColumn(page)) await page.getByRole('button', { name: /^Filtre/ }).click()
  await expect(filterSheet(page)).toBeVisible()
  return filterSheet(page)
}

export async function applyFilters(page: Page) {
  if (filterColumn(page)) {
    await page.waitForTimeout(400)
    return (await results(page)).total
  }
  const apply = filterSheet(page).getByRole('button', { name: /^Vis / })
  await expect(apply).toHaveText(/^Vis [\d.]+ opskrift(er)?$/, { timeout: 15_000 })
  const n = Number(((await apply.textContent()) ?? '').replace(/\D/g, ''))
  await apply.click()
  await expect(filterSheet(page)).toBeHidden()
  return n
}

export async function makeReadyPlan(page: Page, dishes: readonly string[]) {
  await goTab(page, 'Madplan')
  const create = await openCreate(page)
  const days = create.getByRole('group', { name: 'Dage i madplanen' }).getByRole('button')
  await expect(days.first()).toBeVisible()
  const pressed = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-pressed') === 'true'))
  expect(pressed).toBeGreaterThanOrEqual(0)
  for (let k = 1; k < dishes.length; k++) await days.nth(pressed + k).click()
  await create.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(create).toBeHidden()

  await expect(openCards(page)).toHaveCount(dishes.length, { timeout: 20_000 })
  for (let i = 0; i < dishes.length; i++) {
    await findSelf(page, openCards(page).nth(i))
    await page.getByPlaceholder('Søg opskrifter').fill(dishes[i])
    await recipeCard(page, dishes[i]).click()
    await page.getByRole('button', { name: /^Brug til / }).click()
    await expect(page.getByRole('button', { name: dishes[i], exact: true })).toBeVisible({ timeout: 15_000 })
  }
  await removeSides(page)
  const dates = await page.locator('li.day[data-date]').evaluateAll((els) => els.map((e) => e.getAttribute('data-date')!))
  await page.getByRole('button', { name: 'Gem madplanen' }).click()
  await expect(page.getByRole('button', { name: 'Redigér madplanen' })).toBeVisible()
  return dates
}

export async function draftPlan(page: Page, evenings: number, configure?: (create: Locator) => Promise<void>) {
  await goTab(page, 'Madplan')
  const create = await openCreate(page)
  const days = create.getByRole('group', { name: 'Dage i madplanen' }).getByRole('button')
  await expect(days.first()).toBeVisible()
  const pressed = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-pressed') === 'true'))
  for (let k = 1; k < evenings; k++) await days.nth(pressed + k).click()
  await expect(create.getByRole('status')).toHaveText(new RegExp(`^${evenings} middage?, `))
  if (configure) {
    await create.getByRole('button', { name: /^Konfigurér madplan/ }).click()
    await configure(create)
  }
  await create.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(create).toBeHidden()
  await expect(page.getByRole('button', { name: 'Gem madplanen' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('li.day[data-date]')).toHaveCount(evenings)
  return planDishes(page)
}

export async function planDishes(page: Page) {
  return page.locator('li.day[data-date]').evaluateAll((els) =>
    els.map((e) => ({
      date: e.getAttribute('data-date'),
      main: e.querySelector('.dish')?.textContent ?? null,
      side: e.querySelector('.side')?.textContent?.replace(/^Tilbehør/, '') ?? null,
      meta: [...e.querySelectorAll('.dish-meta')].map((m) => m.textContent ?? ''),
      badge: e.querySelector('.day-top')?.textContent ?? '',
      empty: e.querySelector('.empty-day')?.textContent ?? null,
    })),
  )
}

/** A catalogue problem seen on screen, for the data review; it does not fail the test. */
export function dataIssue(text: string) {
  test.info().annotations.push({ type: 'data-issue', description: text })
  observe(`data issue: ${text}`, [])
  console.log(`data-issue: ${text}`)
}
