import type { Locator, Page } from '@playwright/test'
import type { Pairing } from '../supabase/functions/_shared/pairing'
import { expect } from './fixtures'

const WEEKDAYS = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const DAY_MS = 86_400_000

const asDate = (date: string) => new Date(`${date}T00:00:00Z`)

export function copenhagenToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export const addDays = (date: string, n: number) => new Date(asDate(date).getTime() + n * DAY_MS).toISOString().slice(0, 10)

/** "tir 8." as the app writes it in aria-labels. */
export const shortDate = (date: string) => `${WEEKDAYS[asDate(date).getUTCDay()]} ${asDate(date).getUTCDate()}.`
/** "tir 8. dec" as on the date strip. */
export const dateLabel = (date: string) => `${shortDate(date)} ${MONTHS[asDate(date).getUTCMonth()]}`
/** "Tir 8." as on the dinner cards. */
export const dayHeading = (date: string) => shortDate(date).charAt(0).toUpperCase() + shortDate(date).slice(1)

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The moment `time` on `date` in Copenhagen. */
export function copenhagenAt(date: string, time: string): Date {
  const guess = new Date(`${date}T${time}:00Z`)
  const shown = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(guess)
  const p = Object.fromEntries(shown.map((x) => [x.type, x.value]))
  const local = new Date(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`)
  return new Date(guess.getTime() - (local.getTime() - guess.getTime()))
}

/** Fixes the browser clock at noon today in Copenhagen, so tonight's dinner is still ahead whenever the suite runs. */
export async function noonToday(page: Page): Promise<string> {
  const today = copenhagenToday()
  await page.clock.setFixedTime(copenhagenAt(today, '12:00'))
  await holdSession(page)
  return today
}

export type RecipeSeen = {
  id: string
  name: string
  active_minutes?: number
  passive_minutes?: number | null
  tags?: string[] | null
  meal_type?: string
  is_vegetarian?: boolean
  is_vegan?: boolean
  is_pescetarian?: boolean
  main_protein?: string | null
  pre_prep_minutes?: number | null
  hidden?: boolean
  pairing?: Pairing | null
}

/**
 * Lets the browser clock run past the access token's expiry. The token stays valid on the server, which keeps real
 * time; the refresh the client then asks for is answered with the same session and a later expiry by the fixed clock,
 * so one test's refresh never rotates the refresh token every other test in the run shares.
 */
export async function holdSession(page: Page) {
  await page.route('**/auth/v1/token?grant_type=refresh_token', async (route) => {
    const session = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))
      const s = key ? JSON.parse(localStorage.getItem(key)!) : null
      return s && { ...s, expires_in: 30 * 86_400, expires_at: Math.floor(Date.now() / 1000) + 30 * 86_400 }
    })
    if (!session) return route.abort()
    await route.fulfill({ json: session })
  })
}

/** Every recipe the app loaded, by display name, so observed rows can carry ids and facts. */
export function recordRecipes(page: Page): Map<string, RecipeSeen> {
  const seen = new Map<string, RecipeSeen>()
  page.on('response', async (res) => {
    const url = res.url()
    if (!/\/rest\/v1\/rpc\/(recipe_cards|plan_candidates|browse_recipes)/.test(url) || !res.ok()) return
    try {
      const rows = (await res.json()) as RecipeSeen[]
      if (!Array.isArray(rows)) return
      for (const r of rows) if (r?.id && r.name) seen.set(displayName(r.name), r)
    } catch {
      // A response the page already discarded has no body left to read.
    }
  })
  return seen
}

export const displayName = (name: string) => name.replace(/\s*\(\d+(?:\s*-\s*\d+)?\s*pers\.?\)\s*$/i, '')

export type Card = {
  date: string
  gap: boolean
  heading: string
  dish: string | null
  minutes: number | null
  badge: string | null
  dietDay: string | null
  dietNote: string | null
  side: string | null
  staple: string | null
  sideMinutes: number | null
  tonight: boolean
  prep: string | null
  empty: string | null
}

export const dayCards = (page: Page) => page.locator('section.plan-group .days > li[data-date]')
export const cardOn = (page: Page, date: string) => page.locator(`section.plan-group .days > li[data-date="${date}"]`)

/** A draft card's "⋮" menu, which holds Vælg selv, Spørg Sous, Flyt, Skub en dag and Fjern middagen. */
export async function dayMenu(page: Page, card: Locator): Promise<Locator> {
  await card.getByRole('button', { name: /^Mere for / }).click()
  const menu = page.getByRole('menu', { name: /^Mere for / })
  await expect(menu).toBeVisible()
  return menu
}

export async function findSelf(page: Page, card: Locator) {
  await (await dayMenu(page, card)).getByRole('menuitem', { name: 'Vælg selv', exact: true }).click()
}

/** Draft cards that can still change, in date order. */
export const openCards = (page: Page) => page.locator('section.plan-group .days > li.day:has(.day-more)')

export async function readCards(page: Page): Promise<Card[]> {
  return dayCards(page).evaluateAll((lis) => lis.map((li) => {
    const el = li as HTMLElement
    const text = (sel: string) => el.querySelector(sel)?.textContent?.trim() || null
    const mins = (sel: string) => {
      const t = text(sel)
      return t ? Number(t.replace(/\D+/g, '')) : null
    }
    const sideName = el.querySelector('button.side')
    return {
      date: el.dataset.date!,
      gap: el.classList.contains('gap'),
      heading: text('.day-num') ?? '',
      dish: text('button.dish'),
      minutes: mins('.day-body > .dish-meta .time'),
      badge: text('.day-top .cat-badge:not(.cat-extra)'),
      dietDay: text('.diet-day'),
      dietNote: text('.diet-note'),
      side: sideName ? (sideName.textContent ?? '').replace(/^Tilbehør/, '').trim() : null,
      staple: text('button.staple-line')?.replace(/^\+\s*/, '') ?? null,
      sideMinutes: mins('.side-row .dish-meta .time'),
      tonight: el.classList.contains('tonight'),
      prep: el.querySelector('.prep-chip')?.getAttribute('aria-label') ?? null,
      empty: text('.empty-day'),
    }
  }))
}

/** Observed rows for the data review: what each card showed plus the recipe's facts as loaded. */
export function observedRows(cards: Card[], seen: Map<string, RecipeSeen>) {
  return cards.map((c) => ({
    ...c,
    main: c.dish ? seen.get(c.dish) ?? null : null,
    sideRecipe: c.side ? seen.get(c.side) ?? null : null,
  }))
}

/** The plan is idle: no request in flight, every dinner has its dish. */
export async function settled(page: Page) {
  const plan = page.locator('section.plan-group')
  await expect(plan).toBeVisible({ timeout: 30_000 })
  await expect(plan.getByRole('button', { name: /^(Byt alle|Redigér madplanen)$/ }).first()).toBeEnabled({ timeout: 30_000 })
  await expect(page.locator('.days .spin, .plan-actions .spin')).toHaveCount(0)
}

export type NewPlan = {
  /** Dates to plan; the first free evening is preselected and is toggled off when not listed. */
  dates: string[]
  /** The same limit on every evening, set under Tid pr. aften. */
  maxMinutes?: 30 | 45 | 60 | null
  sides?: 'Når retten mangler noget' | 'Til alle retter'
  vegDays?: number
  veganDays?: number
  pescDays?: number
  include?: string[]
  shot?: (name: string) => Promise<unknown>
}

export const createSheet = (page: Page) => page.getByRole('dialog', { name: 'Ny madplan' })

export const toOverview = (page: Page) => page.getByRole('button', { name: 'Tilbage til Madplaner', exact: true }).or(page.getByRole('link', { name: 'Alle madplaner', exact: true }))

export async function openCreate(page: Page): Promise<Locator> {
  const button = page.getByRole('button', { name: /^Ny madplan( fra .+)?$/ })
  const overview = toOverview(page)
  await expect(button.or(overview).first()).toBeVisible({ timeout: 15_000 })
  if (!(await button.first().isVisible())) await overview.click()
  await button.first().click()
  const sheet = createSheet(page)
  await expect(sheet).toBeVisible()
  return sheet
}

export const stripDay = (scope: Locator, date: string) =>
  scope.getByRole('group').getByRole('button', { name: new RegExp(`^${escape(dateLabel(date))}(,|$)`) })

export async function pickDates(sheet: Locator, dates: string[]) {
  const wanted = new Set(dates)
  const pressed = await sheet.getByRole('group', { name: 'Dage i madplanen' }).getByRole('button', { pressed: true }).all()
  for (const b of pressed) {
    const label = (await b.getAttribute('aria-label')) ?? ''
    if (![...wanted].some((d) => label.startsWith(dateLabel(d)))) await b.click()
  }
  for (const d of dates) {
    const day = stripDay(sheet, d)
    while (!(await day.count())) await sheet.getByRole('button', { name: 'Flere dage' }).click()
    if ((await day.getAttribute('aria-pressed')) !== 'true') await day.click()
  }
}

export async function openSettings(sheet: Locator) {
  const toggle = sheet.getByRole('button', { name: /^Konfigurér madplan/ })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
}

export async function setDiet(scope: Locator, label: 'Vegetardage' | 'Veganske dage' | 'Fiskedage', n: number) {
  const value = scope.locator(`output[aria-label^="${label}"]`)
  for (let guard = 0; guard < 30; guard++) {
    const now = Number(await value.textContent())
    if (now === n) return
    await scope.getByRole('button', { name: `${now < n ? 'Flere' : 'Færre'} ${label.toLowerCase()}` }).click()
  }
  throw new Error(`${label} did not reach ${n}`)
}

export async function includeIngredient(scope: Locator, query: string): Promise<string> {
  const input = scope.getByRole('combobox', { name: 'Søg ingrediens, der skal med i ugen' })
  await input.fill(query)
  const option = scope.getByRole('button', { name: /^Tilføj / }).first()
  await expect(option).toBeVisible({ timeout: 15_000 })
  const name = ((await option.getAttribute('aria-label')) ?? '').replace(/^Tilføj /, '')
  await option.click()
  await input.press('Escape')
  return name
}

/** A choice chip; a chosen one carries a check mark in its name. */
export const chip = (scope: Locator, label: string) => scope.getByRole('button', { name: new RegExp(`^(✓ )?${escape(label)}$`) })

/** Taps an evening under Tid pr. aften until it shows the limit. */
export async function setLimit(sheet: Locator, date: string, limit: 30 | 45 | 60 | null) {
  const day = sheet.getByRole('button', { name: new RegExp(`^${escape(dateLabel(date))}: `) })
  const want = `${dateLabel(date)}: ${limit ? `højst ${limit} min` : 'ingen grænse'}`
  for (let guard = 0; guard < 4 && (await day.getAttribute('aria-label')) !== want; guard++) await day.click()
  await expect(day).toHaveAttribute('aria-label', want)
}

export async function fillSettings(scope: Locator, p: Omit<NewPlan, 'dates' | 'shot' | 'maxMinutes'>) {
  if (p.sides) await chip(scope, p.sides).click()
  if (p.vegDays !== undefined) await setDiet(scope, 'Vegetardage', p.vegDays)
  if (p.veganDays !== undefined) await setDiet(scope, 'Veganske dage', p.veganDays)
  if (p.pescDays !== undefined) await setDiet(scope, 'Fiskedage', p.pescDays)
  for (const q of p.include ?? []) await includeIngredient(scope, q)
}

/** Ny madplan through the sheet, then waits until every evening has its dish. */
export async function createPlan(page: Page, p: NewPlan) {
  const sheet = await openCreate(page)
  await pickDates(sheet, p.dates)
  const { dates: _d, shot, maxMinutes, ...settings } = p
  if (maxMinutes !== undefined) for (const d of p.dates) await setLimit(sheet, d, maxMinutes)
  if (Object.values(settings).some((v) => v !== undefined)) {
    await openSettings(sheet)
    await fillSettings(sheet, settings)
  }
  if (shot) await shot('ny madplan udfyldt')
  await sheet.getByRole('button', { name: 'Lav madplan' }).click()
  await expect(sheet).toBeHidden()
  await waitForDinners(page, p.dates)
}

export async function waitForDinners(page: Page, dates: string[]) {
  for (const d of dates) await expect(cardOn(page, d).getByRole('button').first()).toBeVisible({ timeout: 30_000 })
  await settled(page)
}

export const dishOn = (page: Page, date: string) => cardOn(page, date).locator('button.dish')

export async function dishName(page: Page, date: string): Promise<string> {
  return ((await dishOn(page, date).textContent()) ?? '').trim()
}

export async function dishesByDate(page: Page): Promise<Record<string, string | null>> {
  return Object.fromEntries((await readCards(page)).map((c) => [c.date, c.dish]))
}

/** The Madplan tab's h1: Madplan or Madplaner, or a plan's dates such as "7.-13. dec.". */
export const PLAN_HEADING = /^Madplan(er)?$|^\d+\.( \p{L}+\.)?(-\d+\. \p{L}+\.)?$/u

export const tab = (page: Page, name: 'Madplan' | 'Lister' | 'Opskrifter' | 'Indstillinger') =>
  page.locator('nav.tabs').getByRole('link', { name })

/** Loads the app again, so the plans come from the server and not from memory. */
export async function reloadPlans(page: Page) {
  await page.reload()
  await expect(page.locator('nav.tabs')).toBeVisible()
}

export const refusal = (page: Page) => page.locator('.toast.plan-refused')

/** Takes every side off a draft through the side's own sheet. */
export async function removeSides(page: Page) {
  const sides = page.locator('section.plan-group .days > li.day button.side')
  while (await sides.count()) {
    const before = await sides.count()
    await sides.first().click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: 'Mere', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Fjern tilbehør', exact: true }).click()
    await expect(sheet).toBeHidden()
    await expect(sides).toHaveCount(before - 1, { timeout: 15_000 })
  }
}
