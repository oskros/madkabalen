import type { BrowserContext, Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { wipe } from './accounts'
import { observe } from './observe'
import { createSheet, PLAN_HEADING, toOverview } from './plans'
import { settingsSection } from './recipeFlow'
import { burger, burgerMenu, openSettings } from './nav'

test.beforeAll(wipe)

const LOCAL_ONLY = /^Loading the image 'http:\/\/localhost:\d+\/.*violates the following Content Security Policy directive/

function consoleErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !LOCAL_ONLY.test(m.text())) errors.push(`console: ${m.text()}`)
  })
  return errors
}

const tabs = (page: Page) => page.locator('nav.tabs')
const tab = (page: Page, name: string) => tabs(page).getByRole('link', { name, exact: true })
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const go = (page: Page, name: string) => (name === 'Indstillinger' ? openSettings(page) : tab(page, name).click())

async function openList(page: Page, name: string) {
  await tab(page, 'Lister').click()
  const all = page.getByRole('button', { name: 'Tilbage til alle lister', exact: true })
  const card = page.locator('.list-card-open', { hasText: name }).first()
  await expect(all.or(card)).toBeVisible()
  if (await all.isVisible()) await all.click()
  await expect(heading(page, 'Lister')).toBeVisible()
  await page.locator('.list-card-open', { hasText: name }).first().click()
  await expect(heading(page, name)).toBeVisible()
  expect(new URL(page.url()).hash).toMatch(/^#lister\/[\w-]+$/)
}

async function tabUntilFocused(page: Page, target: Locator, max = 60) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return
    await page.keyboard.press('Tab')
  }
  throw new Error('Tab never reached the element')
}

test('tab bar marks the open tab and shows names and brand on desktop', async ({ page, openApp, shot }, info) => {
  await openApp()
  await expect(tabs(page).getByRole('link')).toHaveCount(4)
  await expect(tab(page, 'Madplan')).toHaveAttribute('aria-current', 'page')
  const wide = (info.project.use.viewport?.width ?? 0) >= 900
  const labels = page.locator('nav.tabs .tab-label')
  const brand = page.locator('.bar-brand')
  if (wide) {
    await expect(labels.first()).toBeVisible()
    await expect(brand).toBeVisible()
    await expect(brand).toHaveAccessibleName('Madkabalen')
    await expect(brand.locator('.bar-brand-name')).toHaveText('Madkabalen')
    await expect(brand.locator('.bar-brand-name')).toHaveAttribute('aria-hidden', 'true')
  }
  const box = await page.locator('.bar').boundingBox()
  if (wide) {
    const brandBox = (await brand.boundingBox())!
    const navBox = (await tabs(page).boundingBox())!
    expect(navBox.y - box!.y).toBeCloseTo(20, 0)
    expect(box!.y + box!.height - (brandBox.y + brandBox.height)).toBeCloseTo(22, 0)
    expect(brandBox.x + brandBox.width / 2).toBeCloseTo(box!.x + box!.width / 2, 0)
  }
  const vp = page.viewportSize()!
  observe('tab bar', [{ wide, box, viewport: vp, labelsVisible: await labels.first().isVisible() }])
  if (wide) expect(box!.x).toBeLessThan(vp.width / 2)
  else expect(box!.y + box!.height).toBeGreaterThan(vp.height - 120)
  await shot('tab bar')

  const metas = await page.locator('meta[name="theme-color"]').evaluateAll((els) => els.map((e) => ({ content: e.getAttribute('content'), media: e.getAttribute('media') })))
  observe('theme-color meta', metas)
  expect(metas).toEqual(expect.arrayContaining([
    expect.objectContaining({ media: '(prefers-color-scheme: light)' }),
    expect.objectContaining({ media: '(prefers-color-scheme: dark)' }),
  ]))
})

test('no page is wider than the screen, so the bottom bar sits at the bottom on every tab', async ({ page, openApp, shot }, info) => {
  test.skip(info.project.name.startsWith('desktop'), 'the bar is a left rail on desktop')
  await openApp()
  const vp = page.viewportSize()!
  for (const [name, title] of [['Lister', /.+/], ['Opskrifter', 'Opskrifter'], ['Madplan', /.+/], ['Indstillinger', 'Indstillinger']] as const) {
    await go(page, name)
    await expect(heading(page, title).first()).toBeVisible()
    const fit = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, innerWidth, barBottom: document.querySelector('.bar')!.getBoundingClientRect().bottom, innerHeight }))
    observe(`fit ${name}`, [fit])
    expect(fit.width, name).toBe(vp.width)
    expect(fit.innerWidth, name).toBe(vp.width)
    expect(fit.barBottom, name).toBeCloseTo(fit.innerHeight, 0)
  }
  await shot('bar on Indstillinger')
})

test('each tab reopens its last page and tapping the open tab goes to its overview',async ({ page, openApp, shot }) => {
  await openApp()
  await openList(page, 'Indkøb')
  await shot('list open')

  const listHash = new URL(page.url()).hash

  await tab(page, 'Opskrifter').click()
  await expect(heading(page, 'Opskrifter')).toBeVisible()
  await expect(tab(page, 'Lister')).toHaveAttribute('href', listHash)
  await tab(page, 'Lister').click()
  await expect(heading(page, 'Indkøb')).toBeVisible()
  expect(new URL(page.url()).hash).toBe(listHash)
  await shot('list reopened')

  await expect(tab(page, 'Lister')).toHaveAttribute('href', '#lister/alle')
  await tab(page, 'Lister').click()
  await expect.poll(() => new URL(page.url()).hash).toBe('#lister/alle')
  await expect(heading(page, 'Lister')).toBeVisible()
  await shot('lists overview')
})

test('a remembered list or plan that is gone opens the tab start, a link to it says it is gone', async ({ page, openApp, shot }) => {
  await openApp()
  const gone = { lister: `#lister/${crypto.randomUUID()}`, madplan: `#madplan/${crypto.randomUUID()}` }
  await page.evaluate((g) => {
    localStorage.setItem('madplan-last-page:lister', g.lister)
    localStorage.setItem('madplan-last-page:madplan', g.madplan)
  }, gone)
  await tab(page, 'Opskrifter').click()
  await expect(heading(page, 'Opskrifter')).toBeVisible()

  await expect(tab(page, 'Lister')).toHaveAttribute('href', gone.lister)
  await tab(page, 'Lister').click()
  await expect.poll(() => new URL(page.url()).hash).toBe('#lister')
  await expect(page.locator('.lists-head')).toBeVisible()
  await expect(page.getByText('Listen findes ikke længere.')).toHaveCount(0)
  await shot('remembered list gone')

  await expect(tab(page, 'Madplan')).toHaveAttribute('href', gone.madplan)
  await tab(page, 'Madplan').click()
  await expect.poll(() => new URL(page.url()).hash, { timeout: 15_000 }).not.toBe(gone.madplan)
  await expect(page.locator('.madplan-head')).toBeVisible()
  await expect(page.getByText('Madplanen findes ikke længere.')).toHaveCount(0)
  await shot('remembered plan gone')

  await page.evaluate((h) => { location.hash = h }, gone.lister)
  await expect(page.getByText('Listen findes ikke længere.')).toBeVisible()
  await page.evaluate((h) => { location.hash = h }, gone.madplan)
  await expect(page.getByText('Madplanen findes ikke længere.')).toBeVisible({ timeout: 15_000 })
  await shot('linked plan gone')
})

test('tapping the open tab on a plan or a settings page goes to the overview', async ({ page, openApp, shot }, info) => {
  await openApp()
  await tab(page, 'Madplan').click()
  const back = toOverview(page)
  const create = page.getByRole('button', { name: /^Ny madplan/ }).first()
  await expect(back.or(create).first()).toBeVisible({ timeout: 15_000 })
  if (!(await back.isVisible())) {
    await create.click()
    const sheet = createSheet(page)
    await sheet.getByRole('button', { name: 'Lav madplan' }).click()
    await expect(sheet).toBeHidden()
  }
  await expect(back).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.making')).toHaveCount(0, { timeout: 60_000 })
  await expect(heading(page, PLAN_HEADING)).not.toHaveText(/^Madplan/)
  await shot('plan')
  await tab(page, 'Madplan').click()
  await expect(heading(page, 'Madplaner')).toBeVisible()
  expect(new URL(page.url()).hash).toBe('#madplan/planer')
  await shot('plan overview by tab')

  if (info.project.name.startsWith('desktop')) return
  await openSettings(page)
  await page.getByRole('navigation', { name: 'Afsnit' }).getByRole('link', { name: /^Familie/ }).click()
  await page.getByRole('button', { name: 'Tilbage til Indstillinger', exact: true }).click()
  await expect(heading(page, 'Indstillinger')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Afsnit' })).toBeVisible()
  await page.getByRole('button', { name: 'Tilbage til Madplan', exact: true }).click()
  await expect(heading(page, 'Madplaner')).toBeVisible()
  await shot('settings back to Madplan')
})

test('reload on a plan keeps the plan header while the plans load', async ({ page, openApp, shot }) => {
  await openApp()
  await tab(page, 'Madplan').click()
  const back = toOverview(page)
  const create = page.getByRole('button', { name: /^Ny madplan/ }).first()
  await expect(back.or(create).first()).toBeVisible({ timeout: 15_000 })
  if (!(await back.isVisible())) {
    await create.click()
    const sheet = createSheet(page)
    await sheet.getByRole('button', { name: 'Lav madplan' }).click()
    await expect(sheet).toBeHidden()
  }
  await expect(back).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.making')).toHaveCount(0, { timeout: 60_000 })
  const title = page.locator('.madplan-head .page-title')
  await expect(title).toHaveText(/^\d+\./)
  const range = await title.textContent()
  const hash = new URL(page.url()).hash
  expect(hash).toMatch(/^#madplan\/[\w-]+$/)
  expect(hash).not.toBe('#madplan/planer')

  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { __titles: seen })
    new MutationObserver(() => {
      const t = document.querySelector('.madplan-head .page-title')?.textContent
      if (t != null && seen[seen.length - 1] !== t) seen.push(t)
    }).observe(document, { childList: true, subtree: true, characterData: true })
  })
  let release = () => {}
  const held = new Promise<void>((done) => { release = done })
  await page.route('**/rest/v1/plan_slots*', async (route) => {
    await held
    await route.continue()
  })
  await page.reload()
  await expect(back).toBeVisible()
  await expect(title).not.toHaveText(range!)
  await shot('plan reloading')
  release()
  await expect(title).toHaveText(range!, { timeout: 30_000 })
  const titles = await page.evaluate(() => (window as unknown as { __titles: string[] }).__titles)
  expect(titles).not.toContain('Madplaner')
  expect(new URL(page.url()).hash).toBe(hash)
})

test('reload keeps the open page', async ({ page, openApp, shot }) => {
  await openApp()
  await openList(page, 'Indkøb')
  const hash = new URL(page.url()).hash
  await page.reload()
  await expect(heading(page, 'Indkøb')).toBeVisible()
  expect(new URL(page.url()).hash).toBe(hash)
  await expect(tab(page, 'Lister')).toHaveAttribute('aria-current', 'page')
  await shot('after reload')
})

test('browser back closes a sheet or Sous before leaving the page', async ({ page, openApp, shot }) => {
  await openApp()
  await tab(page, 'Opskrifter').click()
  await expect(heading(page, 'Opskrifter')).toBeVisible()
  await page.locator('.recipe-card').first().click()
  const sheet = page.locator('.recipe-sheet[role="dialog"]')
  await expect(sheet).toBeVisible()
  await shot('recipe sheet')
  await page.goBack()
  await expect(sheet).toBeHidden()
  await expect(heading(page, 'Opskrifter')).toBeVisible()
  await shot('sheet closed by back')

  const sousButton = page.getByRole('button', { name: 'Spørg Sous', exact: true })
  await sousButton.click()
  const sous = page.getByRole('dialog', { name: 'Sous' })
  await expect(sous).toBeVisible()
  if ((page.viewportSize()?.width ?? 0) >= 1024) await sousButton.click()
  else await page.goBack()
  await expect(sous).toBeHidden()
  await expect(heading(page, 'Opskrifter')).toBeVisible()

  await page.goBack()
  await expect(heading(page, PLAN_HEADING)).toBeVisible()
  await expect(tab(page, 'Madplan')).toHaveAttribute('aria-current', 'page')
  await shot('back to previous tab')
})

test('☰ lists Indstillinger, Sæsonvarer and Sådan virker Madkabalen, opens them and closes with Escape', async ({ page, openApp, shot }) => {
  await openApp()
  await tab(page, 'Lister').click()
  await burger(page).click()
  await expect(burgerMenu(page)).toBeVisible()
  await expect(burger(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(burgerMenu(page).locator('.nav-row')).toHaveText(['Indstillinger', 'Sæsonvarer', 'Sådan virker Madkabalen'])
  await shot('menu')
  await page.keyboard.press('Escape')
  await expect(burgerMenu(page)).toBeHidden()
  await expect(burger(page)).toBeFocused()

  await burger(page).click()
  await burgerMenu(page).getByRole('button', { name: 'Sæsonvarer' }).click()
  await expect(burgerMenu(page)).toBeHidden()
  await expect(page.locator('.season-sheet')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.season-sheet')).toBeHidden()

  await burger(page).click()
  await burgerMenu(page).getByRole('button', { name: 'Sådan virker Madkabalen' }).click()
  const explainer = page.getByRole('dialog', { name: 'Sådan virker Madkabalen' })
  await expect(explainer).toBeVisible()
  await explainer.getByRole('button', { name: 'Tilbage til Lister' }).click()
  await expect(explainer).toBeHidden()
  await expect(tab(page, 'Lister')).toHaveAttribute('aria-current', 'page')
})

test('a deep link to Indstillinger goes back to Madplan', async ({ page, openApp }) => {
  await openApp()
  await page.goto('./#indstillinger')
  await expect(heading(page, 'Indstillinger')).toBeVisible()
  await page.getByRole('button', { name: 'Tilbage til Madplan', exact: true }).click()
  await expect(heading(page, PLAN_HEADING)).toBeVisible()
})

test('back from Sådan virker Madkabalen returns to Indstillinger, Appen', async ({ page, openApp, shot }) => {
  await openApp()
  await settingsSection(page, 'Appen')
  const hash = new URL(page.url()).hash
  const row = page.getByRole('button', { name: /^Sådan virker Madkabalen/ })
  const explainer = page.getByRole('dialog', { name: 'Sådan virker Madkabalen' })
  const title = page.frameLocator('iframe[title="Sådan virker Madkabalen"]').locator('h1')

  await row.click()
  await expect(title).toBeVisible()
  await shot('explainer')
  await page.goBack()
  await expect(explainer).toBeHidden()
  await expect(row).toBeVisible()
  expect(new URL(page.url()).hash).toBe(hash)

  await row.click()
  await expect(title).toBeVisible()
  await explainer.getByRole('button', { name: 'Tilbage til Indstillinger' }).click()
  await expect(explainer).toBeHidden()
  await expect(row).toBeVisible()
  expect(new URL(page.url()).hash).toBe(hash)
  await shot('back on Appen')
})

test('on phone and tablet the Sous tab opens and closes the chat, and another tab closes it', async ({ page, openApp, shot }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 1024, 'from 1024px Sous is the round button, covered by the desktop specs')
  await openApp()
  await tab(page, 'Opskrifter').click()
  await expect(heading(page, 'Opskrifter')).toBeVisible()
  const sousTab = page.locator('nav.tabs').getByRole('button', { name: 'Spørg Sous', exact: true })
  const sous = page.getByRole('dialog', { name: 'Sous' })

  await sousTab.click()
  await expect(sous).toBeVisible()
  await expect(sousTab).toHaveAttribute('aria-expanded', 'true')
  await expect(sousTab).toContainText('Luk')
  await expect(tabs(page)).toBeVisible()
  await shot('Sous window open over the tab bar')
  await sousTab.click()
  await expect(sous).toBeHidden()
  await expect(sousTab).toHaveAttribute('aria-expanded', 'false')
  await expect(sousTab).toContainText('Sous')
  await expect(sousTab).toBeFocused()

  await sousTab.click()
  await expect(sous).toBeVisible()
  await tab(page, 'Lister').click()
  await expect(sous).toBeHidden()
  await expect(tab(page, 'Lister')).toHaveAttribute('aria-current', 'page')
  await shot('another tab closed Sous')
  await page.goBack()
  await expect(heading(page, 'Opskrifter')).toBeVisible()
  await expect(sous).toBeHidden()
})

test('keyboard alone moves between tabs and closes sheets with Escape', async ({ page, openApp, shot }) => {
  await openApp()
  await page.locator('body').click({ position: { x: 1, y: 1 } })

  await tabUntilFocused(page, tab(page, 'Lister'))
  const outline = await tab(page, 'Lister').evaluate((el) => getComputedStyle(el).outlineStyle)
  observe('focus outline on tab link', [{ outline }])
  expect(outline).not.toBe('none')
  await shot('focus on Lister')
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Indkøb')).toBeVisible()
  await tabUntilFocused(page, page.getByRole('button', { name: 'Tilbage til alle lister', exact: true }))
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Lister')).toBeVisible()
  await tabUntilFocused(page, page.locator('.list-card-open', { hasText: 'Indkøb' }).first())
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Indkøb')).toBeVisible()
  await shot('list by keyboard')

  await tabUntilFocused(page, tab(page, 'Madplan'))
  await page.keyboard.press('Enter')
  await expect(heading(page, PLAN_HEADING)).toBeVisible()
  const overview = toOverview(page)
  if (await overview.isVisible()) {
    await tabUntilFocused(page, overview)
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Madplaner')).toBeVisible()
  }
  const create = page.getByRole('button', { name: /^Ny madplan/ }).first()
  await tabUntilFocused(page, create)
  await page.keyboard.press('Enter')
  const createSheet = page.getByRole('dialog', { name: 'Ny madplan' })
  await expect(createSheet).toBeVisible()
  await shot('create sheet by keyboard')
  await page.keyboard.press('Escape')
  await expect(createSheet).toBeHidden()

  const sousButton = page.getByRole('button', { name: 'Spørg Sous' })
  await tabUntilFocused(page, sousButton)
  await page.keyboard.press('Enter')
  const sous = page.getByRole('dialog', { name: 'Sous' })
  await expect(sous).toBeVisible()
  await shot('Sous by keyboard')
  await page.keyboard.press('Escape')
  await expect(sous).toBeHidden()

  await tabUntilFocused(page, tab(page, 'Opskrifter'))
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Opskrifter')).toBeVisible()
  await tabUntilFocused(page, page.locator('.recipe-card').first(), 120)
  await page.keyboard.press('Enter')
  const sheet = page.locator('.recipe-sheet[role="dialog"]')
  await expect(sheet).toBeVisible()
  await shot('recipe by keyboard')
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
})

test('Lister shows Offline while the network is gone and clears it after', async ({ page, context, openApp, shot }) => {
  await openApp()
  await openList(page, 'Indkøb')
  const status = page.getByRole('status').filter({ hasText: /Offline|Gemmer|Forbinder/ })
  await expect(status).toHaveCount(0)

  await context.setOffline(true)
  await expect(page.getByRole('button', { name: /^Offline/ })).toBeVisible()
  await shot('offline')
  observe('offline status', [await page.locator('.sync-status').innerText()])

  await context.setOffline(false)
  await expect(page.getByRole('button', { name: /^Offline/ })).toBeHidden({ timeout: 20_000 })
  await shot('back online')
})

async function reloadOffline(page: Page, context: BrowserContext) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect(tabs(page)).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#root')).not.toBeEmpty()
}

test('the service worker serves the app offline', async ({ page, context, openApp, shot }) => {
  await openApp()
  await reloadOffline(page, context)
  const shown = await page.locator('main').first().innerText()
  observe('offline reload', [{ shown: shown.slice(0, 400) }])
  await shot('offline reload')
  await context.setOffline(false)
})

test('the app is usable after an offline reload', async ({ page, context, openApp, shot }) => {
  await openApp()
  await openList(page, 'Indkøb')
  await tab(page, 'Madplan').click()
  await expect(page.getByText('Henter madplanerne…')).toHaveCount(0)
  await reloadOffline(page, context)
  await expect(tabs(page)).toBeVisible()
  await expect(page.getByText('Kunne ikke hente familien')).toHaveCount(0)
  await expect(page.getByText('Henter madplanerne…')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('main p.error')).toHaveCount(0)
  await shot('usable offline')
  await openList(page, 'Indkøb')
  await expect(page.getByRole('button', { name: /^Offline/ })).toBeVisible()
  await shot('lists offline')
  await context.setOffline(false)
  await expect(page.getByRole('button', { name: /^Offline/ })).toBeHidden({ timeout: 20_000 })
})

test('the app renders nothing inside a frame', async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, storageState: info.project.use.storageState as string })
  const page = await context.newPage()
  await page.setContent(`<iframe src="${info.project.use.baseURL}" style="width:400px;height:600px"></iframe>`)
  const frame = page.frameLocator('iframe')
  await page.waitForTimeout(3000)
  const tabsInFrame = await frame.locator('nav.tabs').count().catch(() => 0)
  const rootChildren = await frame.locator('#root > *').count().catch(() => 0)
  observe('framed', [{ tabsInFrame, rootChildren }])
  expect(tabsInFrame).toBe(0)
  expect(rootChildren).toBe(0)
  await context.close()
})

test('a walk through every tab, sheet and Sous logs no console errors', async ({ page, openApp, shot }) => {
  const errors = consoleErrors(page)
  await openApp()
  for (const name of ['Lister', 'Opskrifter', 'Indstillinger', 'Madplan']) {
    await go(page, name)
    if (name !== 'Indstillinger') await expect(tab(page, name)).toHaveAttribute('aria-current', 'page')
  }
  await page.getByRole('button', { name: 'Spørg Sous' }).click()
  await expect(page.getByText('Hej, jeg er Sous, din souschef.')).toBeVisible()
  await page.getByRole('dialog', { name: 'Sous' }).getByRole('button', { name: 'Luk' }).click()
  await tab(page, 'Opskrifter').click()
  await page.locator('.recipe-card').first().click()
  await expect(page.locator('.recipe-sheet[role="dialog"]')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await shot('walk done')
  observe('console errors', errors)
  expect(errors).toEqual([])
})

test('Sous stays open when Madplan opens its plan after Sous was asked', async ({ page, openApp, shot }) => {
  await openApp()
  const back = toOverview(page)
  const create = page.getByRole('button', { name: /^Ny madplan/ }).first()
  await expect(back.or(create).first()).toBeVisible({ timeout: 15_000 })
  if (!(await back.isVisible())) {
    await create.click()
    const sheet = createSheet(page)
    await sheet.getByRole('button', { name: 'Lav madplan' }).click()
    await expect(sheet).toBeHidden()
    await expect(back).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.making')).toHaveCount(0, { timeout: 60_000 })
  }
  await page.route('**/rest/v1/plan_slots*', async (route) => {
    await new Promise((r) => setTimeout(r, 1500))
    await route.continue()
  })
  await openApp()
  const ask = page.getByRole('button', { name: 'Spørg Sous', exact: true })
  await ask.click()
  const sous = page.getByRole('dialog', { name: 'Sous' })
  await expect(sous).toBeVisible()
  await expect(back).toBeVisible({ timeout: 20_000 })
  await expect(sous).toBeVisible()
  await expect(ask).toHaveAttribute('aria-expanded', 'true')
  await shot('sous aaben efter madplanen')
  await page.unroute('**/rest/v1/plan_slots*')
  if ((page.viewportSize()?.width ?? 0) >= 1024) return
  await page.goBack()
  await expect(sous).toBeHidden()
  await expect(back).toBeVisible()
})
