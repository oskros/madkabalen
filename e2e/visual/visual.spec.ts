import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { OUTPUT_DIR } from '../env'
import { mockBackend } from './mockBackend'
import { makeWorld, NOW, SESSION, STORAGE_KEY, USER, type World, type WorldKind } from './world'

/** Where this run's screenshots go; the compare script diffs two such folders. */
const SHOTS = process.env.VISUAL_DIR ?? join(OUTPUT_DIR, 'visual', 'current')

const LOCAL_ONLY = /violates the following Content Security Policy directive: "img-src data: https:"/

type Ctx = { page: Page; wide: boolean }
/** `pose` runs after the page has settled, for hover and press states that settling would undo. */
type Screen = {
  name: string; world?: WorldKind; tweak?: (w: World) => void; hash: string
  ready?: (c: Ctx) => Promise<void>; act?: (c: Ctx) => Promise<void>; pose?: (c: Ctx) => Promise<void>
}

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const dialog = (page: Page) => page.getByRole('dialog').last()

const shown = (page: Page, selector: string) => page.locator(`${selector} >> visible=true`).first()
const hover = (page: Page, selector: string) => shown(page, selector).hover()
async function press(page: Page, selector: string) {
  await shown(page, selector).hover()
  await page.mouse.down()
}

const REVIEW = { rating: 4, comment: 'Mild og god, børnene spiste det hele.', created_at: '2026-12-02T19:00:00Z', edited_at: null, deleted: false, hidden: false, same_household: true }
const withReviews = (w: World) => {
  w.rpc.recipe_ratings_for = [
    { ...REVIEW, name: 'Anna Visuel', is_me: true, author: USER.id },
    { ...REVIEW, rating: 5, comment: 'Laver den igen.', name: 'Bo Visuel', is_me: false, author: '00000000-0000-4000-8000-000000000002' },
  ]
}
const sheetToEnd = (page: Page) => page.locator('.sheet-scroll').last().evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'instant' }))
const openFilters = async ({ page, wide }: Ctx) => {
  if (wide) return
  await page.locator('.filter-btn').click()
  await expect(dialog(page)).toBeVisible()
}
const withIngredients = (w: World) => {
  w.rpc.ingredient_search = [{ name: 'porre' }, { name: 'pastinak' }, { name: 'pommes frites' }]
}
const openRecipe = async (page: Page) => {
  await page.locator('.recipe-card', { hasText: 'Ovnbagt laks' }).first().click()
  await expect(dialog(page).getByText('Tænd ovnen på 200 grader.')).toBeVisible()
}

const SCREENS: Screen[] = [
  { name: 'madplan-current', hash: '#madplan', ready: ({ page }) => expect(page.locator('.dish').first()).toBeVisible() },
  { name: 'madplan-overview', hash: '#madplan/planer', ready: ({ page }) => expect(heading(page, 'Madplaner')).toBeVisible() },
  { name: 'madplan-draft', hash: '#madplan/p-uge51', ready: ({ page }) => expect(page.locator('.draft-actions')).toBeVisible() },
  { name: 'madplan-past', hash: '#madplan/p-uge49', ready: ({ page }) => expect(heading(page, /30\. nov/)).toBeVisible() },
  { name: 'madplan-missing', hash: '#madplan/findes-ikke', ready: ({ page }) => expect(heading(page, 'Madplan')).toBeVisible() },
  { name: 'madplan-empty', world: 'empty', hash: '#madplan', ready: ({ page }) => expect(page.getByRole('button', { name: /Ny madplan/ })).toBeVisible() },
  {
    name: 'madplan-day-menu', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await expect(dialog(page)).toBeVisible()
    },
  },
  {
    name: 'madplan-picker', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.day-more').nth(1).click()
      await dialog(page).getByRole('button', { name: /Søg/ }).click()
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
      await page.getByText('Konfigurér madplan').first().click()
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
      await expect(dialog(page).locator('.post-confirm')).toBeAttached()
    },
    pose: ({ page }) => sheetToEnd(page),
  },
  {
    name: 'sous-starters', hash: '#madplan',
    act: async ({ page, wide }) => {
      await page.locator(wide ? '.sous-fab' : '.sous-tab').click()
      await expect(page.locator('.chat-starters .chip').first()).toBeVisible()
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
    name: 'rate-sheet', hash: '#madplan',
    act: async ({ page }) => {
      await page.locator('.past-days-head').click()
      await page.locator('.past-days .collapse').evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
      await shown(page, '.rate-btn').click()
      await expect(dialog(page).locator('.star').first()).toBeVisible()
    },
  },
  {
    name: 'season-pop', hash: '#madplan/p-uge51',
    act: async ({ page }) => {
      await page.locator('.season-line .season-btn').click()
      await expect(dialog(page).locator('.season-title')).toBeVisible()
    },
  },
  {
    name: 'ingredient-drop-sheet', hash: '#madplan/planer', tweak: withIngredients,
    act: async ({ page }) => {
      await page.getByRole('button', { name: /Ny madplan/ }).click()
      await page.getByText('Konfigurér madplan').first().click()
      const input = dialog(page).locator('.isearch .add-input').first()
      await input.scrollIntoViewIfNeeded()
      await input.fill('po')
      await expect(dialog(page).locator('.add-drop .add-row').first()).toBeVisible()
    },
  },
  {
    name: 'ingredient-drop-page', hash: '#indstillinger/madplan', tweak: withIngredients,
    act: async ({ page }) => {
      const input = page.locator('.isearch .add-input').first()
      await input.fill('po')
      await expect(page.locator('.add-drop .add-row').first()).toBeVisible()
    },
  },
  {
    name: 'settings-leave-confirm', hash: '#indstillinger/appen',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Forlad familien' }).click()
      await expect(page.locator('form.row-confirm')).toBeVisible()
    },
  },
  {
    name: 'settings-remove-confirm', hash: '#indstillinger/familie',
    act: async ({ page }) => {
      await page.getByRole('button', { name: 'Fjern', exact: true }).click()
      await expect(page.locator('.row-confirm')).toBeVisible()
    },
  },
  { name: 'hover-btn', hash: '#madplan/p-uge51', pose: ({ page }) => hover(page, '.draft-actions .btn:not(.primary)') },
  { name: 'hover-btn-primary', hash: '#madplan/p-uge51', pose: ({ page }) => hover(page, '.draft-actions .btn.primary') },
  { name: 'press-btn', hash: '#madplan/p-uge51', pose: ({ page }) => press(page, '.draft-actions .btn:not(.primary)') },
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
async function settle(page: Page, pending: () => number) {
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

const SCROLLS_MAX = 4

/** One shot per viewport of page height, scrolled in place, so fixed bars sit where people see them. */
async function shoot(page: Page, info: TestInfo, name: string) {
  const height = page.viewportSize()!.height
  const total = await page.evaluate(() => document.scrollingElement!.scrollHeight)
  const layered = await page.locator('[role="dialog"], [aria-modal="true"]').count() > 0
  const steps = layered ? 1 : Math.min(SCROLLS_MAX, Math.ceil(total / height))
  for (let i = 0; i < steps; i++) {
    await page.evaluate((y) => {
      document.scrollingElement!.scrollTo({ top: y, behavior: 'instant' })
    }, i * height)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const file = join(SHOTS, info.project.name, `${name}${i ? `@${i + 1}` : ''}.png`)
    mkdirSync(dirname(file), { recursive: true })
    await page.screenshot({ path: file, animations: 'disabled', caret: 'hide', scale: 'device' })
  }
}

/** With VISUAL_STYLES=1, each screen also records every element's computed style, and each control's style when hovered, pressed and focused. */
const STYLES = process.env.VISUAL_STYLES === '1'
const CONTROLS = 'button, a[href], input, select, textarea, [role="button"], [tabindex]'
const FORCED = [['hover'], ['hover', 'active'], ['focus', 'focus-visible']]

async function dumpStyles(page: Page, info: TestInfo, name: string) {
  const plain = await page.evaluate((controls) => {
    const path = (e: Element): string => {
      const parts: string[] = []
      for (let n: Element | null = e; n && n !== document.documentElement; n = n.parentElement) {
        parts.unshift(`${n.tagName.toLowerCase()}:${n.parentElement ? [...n.parentElement.children].indexOf(n) : 0}`)
      }
      return parts.join('>')
    }
    const read = (s: CSSStyleDeclaration) => [...s].map((p) => `${p}:${s.getPropertyValue(p)}`).join(';')
    const styles: Record<string, string> = {}
    const classes: Record<string, string> = {}
    for (const e of document.querySelectorAll('body, body *')) {
      const p = path(e)
      styles[p] = read(getComputedStyle(e))
      if (e.getAttribute('class')) classes[p] = e.getAttribute('class')!
      for (const pseudo of ['::before', '::after']) {
        const s = getComputedStyle(e, pseudo)
        if (s.content !== 'none' && s.content !== 'normal') styles[`${p}${pseudo}`] = read(s)
      }
    }
    return { styles, classes, controls: [...document.querySelectorAll(controls)].map(path) }
  }, CONTROLS)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: CONTROLS })
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' })
  const forced: Record<string, string> = {}
  for (const [i, nodeId] of nodeIds.entries()) {
    for (const classes of FORCED) {
      await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: classes })
      const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId })
      forced[`${plain.controls[i]}|${classes.join('+')}`] = computedStyle.filter((p) => !/^(transition|animation)/.test(p.name)).map((p) => `${p.name}:${p.value}`).join(';')
    }
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
  }
  await cdp.detach()
  const file = join(SHOTS, info.project.name, `${name}.styles.json.gz`)
  writeFileSync(file, gzipSync(JSON.stringify({ plain: plain.styles, forced, classes: plain.classes })))
}

for (const screen of SCREENS) {
  test(screen.name, async ({ page }, info) => {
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
    const { unknown } = await mockBackend(page, world)

    await page.goto(`./${screen.hash}`)
    const c = { page, wide: (info.project.use.viewport?.width ?? 0) >= 900 }
    if (world.signedIn && screen.world !== 'setup') await expect(page.locator('nav.tabs')).toBeVisible()
    await settle(page, () => inFlight)
    await screen.ready?.(c)
    if (screen.act) {
      await screen.act(c)
      await settle(page, () => inFlight)
    }
    if (screen.pose) {
      await screen.pose(c)
      await page.waitForTimeout(300)
    }
    await shoot(page, info, screen.name)
    if (STYLES) await dumpStyles(page, info, screen.name)

    expect([...unknown], 'calls the mock does not answer').toEqual([])
    expect(errors, 'page errors').toEqual([])
  })
}
