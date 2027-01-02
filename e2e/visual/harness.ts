import { expect, type Page } from '@playwright/test'
import { mockBackend } from './mockBackend'
import { makeWorld, NOW, SESSION, STORAGE_KEY, USER, type World, type WorldKind } from './world'

export const LOCAL_ONLY = /violates the following Content Security Policy directive: "img-src data: https:[^"]*"/

export type Ctx = { page: Page; wide: boolean }
/** `pose` runs after the page has settled, for hover and press states that settling would undo. */
export type Screen = {
  name: string; world?: WorldKind; tweak?: (w: World) => void; hash: string
  ready?: (c: Ctx) => Promise<void>; act?: (c: Ctx) => Promise<void>; pose?: (c: Ctx) => Promise<void>
}

export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
export const dialog = (page: Page) => page.getByRole('dialog').last()
export async function recipesTab(page: Page, name: 'Alle' | 'Forslag' | 'Favoritter' | 'Egne') {
  const tab = page.getByRole('tab', { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}

export const shown = (page: Page, selector: string) => page.locator(`${selector} >> visible=true`).first()
export const hover = (page: Page, selector: string) => shown(page, selector).hover()
export async function press(page: Page, selector: string) {
  await shown(page, selector).hover()
  await page.mouse.down()
}

const REVIEW = { rating: 4, comment: 'Mild og god, børnene spiste det hele.', created_at: '2026-12-02T19:00:00Z', edited_at: null, deleted: false, hidden: false, same_household: true }
export const withReviews = (w: World) => {
  w.rpc.recipe_ratings_for = [
    { ...REVIEW, name: 'Anna Visuel', is_me: true, author: USER.id },
    { ...REVIEW, rating: 5, comment: 'Laver den igen.', name: 'Bo Visuel', is_me: false, author: '00000000-0000-4000-8000-000000000002' },
  ]
}
export const sheetToEnd = (page: Page) => page.locator('.sheet-scroll').last().evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'instant' }))
export const openFilters = async ({ page, wide }: Ctx) => {
  if (wide) return
  await page.locator('.filter-btn').click()
  await expect(dialog(page)).toBeVisible()
}
export const withIngredients = (w: World) => {
  w.rpc.ingredient_search = [{ name: 'porre' }, { name: 'pastinak' }, { name: 'pommes frites' }]
}
export const openRecipe = async (page: Page) => {
  await page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()
  await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
}

export const SCREENS: Screen[] = [
  { name: 'madplan-current', hash: '#madplan', ready: ({ page }) => expect(page.locator('.dish').first()).toBeVisible() },
  { name: 'madplan-overview', hash: '#madplan/planer', ready: ({ page }) => expect(heading(page, 'Madplaner')).toBeVisible() },
  {
    name: 'madplan-trash-open', hash: '#madplan/planer',
    act: async ({ page }) => {
      await page.getByRole('button', { name: /^Slettede madplaner/ }).click()
      await expect(page.getByRole('button', { name: /^Gendan/ })).toBeVisible()
    },
  },
  {
    name: 'madplan-draft', hash: '#madplan/p-uge51',
    ready: async ({ page }) => {
      await expect(page.locator('.draft-actions')).toBeVisible()
      await expect(page.locator('.add-day.before + .days.dated')).toBeVisible()
    },
  },
  { name: 'madplan-past', hash: '#madplan/p-uge49', ready: ({ page }) => expect(heading(page, /30\. nov/)).toBeVisible() },
  { name: 'madplan-missing', hash: '#madplan/findes-ikke', ready: ({ page }) => expect(heading(page, 'Madplan')).toBeVisible() },
  { name: 'madplan-empty', world: 'empty', hash: '#madplan', ready: ({ page }) => expect(page.getByRole('button', { name: /Ny madplan/ })).toBeVisible() },
  {
    name: 'madplan-day-menu', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await expect(page.getByRole('menu')).toBeVisible()
    },
  },
  {
    name: 'madplan-picker', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await page.getByRole('menu').getByRole('menuitem', { name: 'Vælg selv', exact: true }).click()
      await expect(page.locator('.picker-layer .recipe-card').first()).toBeVisible()
    },
  },
  {
    name: 'madplan-recipe-sheet', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.dish', { hasText: 'Torsk i fad' }).click()
      await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
    },
  },
  {
    name: 'madplan-create-configure', hash: '#madplan/planer',
    act: async ({ page }) => {
      await page.getByRole('button', { name: /Ny madplan/ }).click()
      await page.getByRole('button', { name: /^Konfigurér madplan/ }).first().click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-notifications', hash: '#madplan/p-uge50',
    act: async ({ page }) => {
      await page.locator('.bell').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'nav-menu', hash: '#lister/alle',
    act: async ({ page }) => {
      await page.locator('.menu-tab').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  { name: 'lister-overview', hash: '#lister/alle', ready: ({ page }) => expect(heading(page, 'Lister')).toBeVisible() },
  { name: 'lister-grouped', hash: '#lister/l-indkob', ready: ({ page }) => expect(heading(page, 'Indkøb')).toBeVisible() },
  { name: 'lister-plain', hash: '#lister/l-byg', ready: ({ page }) => expect(heading(page, 'Byggemarked')).toBeVisible() },
  { name: 'lister-empty', hash: '#lister/l-jul', ready: ({ page }) => expect(heading(page, 'Juleaften')).toBeVisible() },
  { name: 'lister-missing', hash: '#lister/findes-ikke', ready: ({ page }) => expect(heading(page, 'Lister')).toBeVisible() },
  {
    name: 'lister-add', hash: '#lister/l-indkob',
    act: async ({ page, wide }) => {
      if (wide) await page.locator('.add-input').first().click()
      else {
        await page.getByRole('button', { name: 'Tilføj', exact: true }).click()
        await expect(dialog(page)).toBeVisible()
      }
    },
  },
  {
    name: 'lister-notifications', hash: '#lister/alle',
    act: async ({ page }) => {
      await page.locator('.bell').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  { name: 'opskrifter', hash: '#opskrifter', ready: ({ page }) => expect(page.locator('.recipe-card').first()).toBeVisible() },
  {
    name: 'opskrifter-filters', hash: '#opskrifter',
    act: async ({ page, wide }) => {
      if (wide) return
      await page.locator('.filter-btn').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'opskrifter-recipe-sheet', hash: '#opskrifter',
    act: async ({ page }) => {
      await page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()
      await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
    },
  },
  {
    name: 'opskrifter-no-results', hash: '#opskrifter',
    act: async ({ page }) => {
      await page.getByRole('searchbox').first().fill('xyzzy')
      await expect(page.locator('.recipe-card', { hasText: 'Ovnbagt laks' })).toHaveCount(0)
    },
  },
  { name: 'indstillinger', hash: '#indstillinger', ready: ({ page }) => expect(heading(page, 'Indstillinger')).toBeVisible() },
  ...(['familie', 'madplan', 'lister', 'paamindelser', 'appen'] as const).map((section): Screen => ({
    name: `indstillinger-${section}`, hash: `#indstillinger/${section}`, ready: ({ page }) => expect(page.locator('h1')).toBeVisible(),
  })),
  {
    name: 'indstillinger-news', hash: '#indstillinger',
    act: async ({ page }) => {
      await page.locator('.news-pill').click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'explainer', hash: '#indstillinger/appen',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Sådan virker Madkabalen' }).click()
      await expect(page.frameLocator('.explainer-frame').locator('body')).toBeVisible()
    },
  },
  { name: 'setup', world: 'setup', hash: '', ready: ({ page }) => expect(page.locator('.setup-card, main').first()).toBeVisible() },
  {
    name: 'setup-next-step', world: 'setup', hash: '',
    act: async ({ page }) => {
      const count = page.locator('.setup-count')
      const first = await count.textContent()
      await page.locator('.setup-next').click()
      await expect(count).not.toHaveText(first ?? '')
    },
  },
  {
    name: 'review-composer', hash: '#madplan/p-uge50',
    act: async ({ page }) => {
      await page.locator('.dish').first().click()
      await expect(dialog(page).locator('.composer')).toBeAttached()
    },
    pose: ({ page }) => sheetToEnd(page),
  },
  {
    name: 'review-delete-confirm', hash: '#opskrifter', tweak: withReviews,
    act: async ({ page }) => {
      await openRecipe(page)
      await dialog(page).locator('.my-review .link-btn.danger').click()
      await expect(page.getByRole('dialog', { name: 'Slet anmeldelse?' })).toBeVisible()
    },
    pose: ({ page }) => sheetToEnd(page),
  },
  {
    name: 'sous-starters', hash: '#madplan',
    act: async ({ page }) => {
      await page.locator('.sous-tab, .sous-fab').filter({ visible: true }).click()
      await expect(page.locator('.chat-starters .sous-starter').first()).toBeVisible()
    },
  },
  { name: 'start', world: 'setup', tweak: (w) => { w.tables.households = [] }, hash: '', ready: ({ page }) => expect(page.locator('.setup-next')).toBeVisible() },
  {
    name: 'start-join', world: 'setup', tweak: (w) => { w.tables.households = [] }, hash: '',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Har en kode' }).click()
      await expect(page.locator('#join-code')).toBeVisible()
    },
  },
  {
    name: 'madplan-eaten', hash: '#madplan',
    tweak: (w) => {
      const cards = w.rpc.recipe_cards as (args: Record<string, unknown>) => Record<string, unknown>[]
      w.rpc.recipe_cards = (args) => cards(args).map((r) => r.id === 'groen-salat' ? { ...r, rating: 5 } : r)
    },
    act: async ({ page }) => {
      await page.locator('.past-days-head').click()
      await page.locator('.past-days .collapse').evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
      await shown(page, '.past-days').scrollIntoViewIfNeeded()
    },
  },
  {
    name: 'rate-sheet', hash: '#madplan',
    act: async ({ page }) => {
      await page.locator('.past-days-head').click()
      await page.locator('.past-days .collapse').evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
      await shown(page, '.rate-btn').click()
      await expect(dialog(page).locator('.star').first()).toBeVisible()
    },
  },
  {
    name: 'season-list', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.season-line .link-btn').click()
      await expect(dialog(page).locator('.season-kind').first()).toBeVisible()
    },
  },
  {
    name: 'ingredient-drop-sheet', hash: '#madplan/planer', tweak: withIngredients,
    act: async ({ page }) => {
      await page.getByRole('button', { name: /Ny madplan/ }).click()
      await page.getByRole('button', { name: /^Konfigurér madplan/ }).first().click()
      const input = dialog(page).locator('.isearch .add-input').first()
      await input.scrollIntoViewIfNeeded()
      await input.fill('po')
      await expect(dialog(page).locator('.add-drop .add-row').first()).toBeVisible()
    },
  },
  {
    name: 'ingredient-drop-page', hash: '#indstillinger/madplan', tweak: withIngredients,
    act: async ({ page }) => {
      await page.getByRole('button', { name: /^Spiser ikke/ }).click()
      await page.getByRole('group', { name: 'Spiser ikke' }).getByRole('button', { name: 'Ingrediens', exact: true }).click()
      const input = page.locator('.isearch .add-input').first()
      await input.fill('po')
      await expect(page.locator('.add-drop .add-row').first()).toBeVisible()
    },
  },
  {
    name: 'settings-leave-confirm', hash: '#indstillinger/appen',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Forlad familien' }).click()
      await expect(page.getByRole('dialog', { name: 'Forlad familien?' })).toBeVisible()
    },
  },
  {
    name: 'settings-remove-confirm', hash: '#indstillinger/familie',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Fjern', exact: true }).click()
      await expect(page.getByRole('dialog', { name: /^Fjern .+\?$/ })).toBeVisible()
    },
  },
  { name: 'hover-btn', hash: '#madplan/p-uge51', pose: ({ page }) => hover(page, '.day-actions .swap-btn') },
  { name: 'hover-btn-primary', hash: '#madplan/p-uge51', pose: ({ page }) => hover(page, '.draft-actions .btn.primary') },
  { name: 'press-btn', hash: '#madplan/p-uge51', pose: ({ page }) => press(page, '.day-actions .swap-btn') },
  { name: 'hover-icon-btn', hash: '#madplan/p-uge51', pose: ({ page }) => hover(page, '.day-more') },
  { name: 'press-icon-btn', hash: '#madplan/p-uge51', pose: ({ page }) => press(page, '.day-more') },
  { name: 'hover-bell', hash: '#madplan', pose: ({ page }) => hover(page, '.bell') },
  { name: 'press-bell', hash: '#madplan', pose: ({ page }) => press(page, '.bell') },
  { name: 'hover-chip', hash: '#opskrifter', act: openFilters, pose: ({ page }) => hover(page, '.chip:not(.on)') },
  { name: 'press-chip', hash: '#opskrifter', act: openFilters, pose: ({ page }) => press(page, '.chip:not(.on)') },
  { name: 'hover-quiet', hash: '#lister/alle', pose: ({ page }) => hover(page, '.list-card-more') },
  { name: 'press-quiet', hash: '#lister/alle', pose: ({ page }) => press(page, '.list-card-more') },
  { name: 'login', world: 'signedOut', hash: '', ready: ({ page }) => expect(page.getByRole('button').first()).toBeVisible() },
]

/** Waits until the app has made no request for a while, its fonts are in and a frame has painted. */
export async function settle(page: Page, pending: () => number) {
  await expect.poll(async () => {
    if (pending() > 0) return false
    await page.waitForTimeout(400)
    return pending() === 0
  }, { timeout: 15_000, intervals: [100] }).toBe(true)
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  const scrolls = () => page.evaluate(() => [...document.querySelectorAll('*')].map((e) => `${e.scrollTop},${e.scrollLeft}`).join('|'))
  let last = ''
  await expect.poll(async () => {
    const now = await scrolls()
    const still = now === last
    last = now
    return still
  }, { timeout: 10_000, intervals: [250] }).toBe(true)
}

/** Opens `hash` on the mocked backend with the fixed clock and waits until the app has settled. */
export async function boot(page: Page, screen: Pick<Screen, 'world' | 'tweak' | 'hash'>, wide: boolean) {
  const world = makeWorld(screen.world)
  screen.tweak?.(world)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !LOCAL_ONLY.test(m.text())) errors.push(`console: ${m.text()}`)
  })
  let inFlight = 0
  page.on('request', () => inFlight++)
  page.on('requestfinished', () => inFlight--)
  page.on('requestfailed', () => inFlight--)

  await page.clock.setFixedTime(NOW)
  if (world.signedIn) {
    await page.addInitScript(([key, session]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, session)
    }, [STORAGE_KEY, JSON.stringify(SESSION)] as const)
  }
  const { unknown, tables, files, broadcast } = await mockBackend(page, world)

  await page.goto(`./${screen.hash}`)
  if (world.signedIn && screen.world !== 'setup') await expect(page.locator('nav.tabs')).toBeVisible()
  const pending = () => inFlight
  await settle(page, pending)
  return { ctx: { page, wide } satisfies Ctx, unknown, errors, tables, files, broadcast, settled: () => settle(page, pending) }
}
